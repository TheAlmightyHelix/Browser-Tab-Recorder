import { ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Project } from "../src/types/project";
import { normalizeCaptionFontSize } from "../src/lib/projectOps";
import { ZoomTransform, zoomTransformAtTime, zoomTransitionDuration } from "../src/lib/zoomInterpolation";
import { renderWithCompositorV2 } from "./renderV2";

export type RenderStatus = "queued" | "rendering" | "complete" | "failed";

export interface RenderJob {
  jobId: string;
  status: RenderStatus;
  progress: number;
  inputPath: string;
  cameraInputPath?: string;
  outputPath: string;
  downloadName: string;
  renderVersion?: "v1-ffmpeg" | "v2-compositor";
  stage?: string;
  detail?: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  process?: ChildProcessWithoutNullStreams;
}

const sizeFor = (resolution: Project["exportSettings"]["resolution"], aspectRatio: Project["style"]["aspectRatio"]) => {
  const longSide = resolution === "720p" ? 1280 : resolution === "1440p" ? 2560 : 1920;
  if (aspectRatio === "9:16") return { width: Math.round((longSide * 9) / 16), height: longSide };
  if (aspectRatio === "1:1") return { width: Math.min(longSide, 1440), height: Math.min(longSide, 1440) };
  if (aspectRatio === "4:3") return { width: longSide, height: Math.round((longSide * 3) / 4) };
  return { width: longSide, height: Math.round((longSide * 9) / 16) };
};

const crfFor = (quality: Project["exportSettings"]["quality"]) => {
  if (quality === "high") return "17";
  if (quality === "draft") return "28";
  return "22";
};

const aspectValueFor = (aspectRatio: Project["style"]["aspectRatio"]) => {
  if (aspectRatio === "9:16") return 9 / 16;
  if (aspectRatio === "1:1") return 1;
  if (aspectRatio === "4:3") return 4 / 3;
  return 16 / 9;
};

const finiteNumber = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

const ffTime = (seconds: number) => {
  const value = finiteNumber(seconds, 0);
  return Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
};

const atempoChain = (speed: number) => {
  const filters: string[] = [];
  let remaining = speed;
  while (remaining > 2) {
    filters.push("atempo=2");
    remaining /= 2;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(3)}`);
  return filters.join(",");
};

const toAssTime = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${cs
    .toString()
    .padStart(2, "0")}`;
};

const escapeAssText = (text: string) => text.replace(/[{}]/g, "").replace(/\n/g, "\\N");
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const ffExprNumber = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback).toFixed(6);
const filterAvailability = new Map<string, boolean>();

export const ffmpegHasFilter = (filterName: string) => {
  const cached = filterAvailability.get(filterName);
  if (cached !== undefined) return cached;
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  const available =
    result.status === 0 &&
    result.stdout
      .split("\n")
      .some((line) => line.trim().split(/\s+/).some((part) => part === filterName));
  filterAvailability.set(filterName, available);
  return available;
};

const escapeFilterPath = (filePath: string) => filePath.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/:/g, "\\:");

export const buildSubtitleFilter = (subtitlePath: string) => `subtitles=filename='${escapeFilterPath(subtitlePath)}'`;

type TimelineSegment = Project["segments"][number];
type TimelineZoom = Project["zoomKeyframes"][number];

interface RenderSlice {
  start: number;
  end: number;
  speed: number;
  zoom: TimelineZoom | null;
  zoomSampleTime: number | null;
}

interface InputMediaProbe {
  duration: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
}

export const probeInputMedia = (inputPath: string): InputMediaProbe | null => {
  if (!fs.existsSync(inputPath)) return null;

  const result = spawnSync(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_entries", "format=duration:stream=codec_type", inputPath],
    { encoding: "utf8" }
  );
  if (result.status !== 0) return null;

  try {
    const data = JSON.parse(result.stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string }>;
    };
    const duration = Number(data.format?.duration);
    const streams = data.streams ?? [];
    return {
      duration: Number.isFinite(duration) && duration > 0 ? duration : null,
      hasAudio: streams.some((stream) => stream.codec_type === "audio"),
      hasVideo: streams.some((stream) => stream.codec_type === "video")
    };
  } catch {
    return null;
  }
};

export const buildZoomCropFilter = (
  zoom: Pick<ZoomTransform, "scale" | "x" | "y"> & { disabled?: boolean; duration?: number },
  targetAspectRatio: Project["style"]["aspectRatio"] = "16:9"
) => {
  if (zoom.disabled || zoom.scale <= 1.001 || zoom.duration === 0) return null;

  const scale = ffExprNumber(clamp(zoom.scale, 1, 3), 1);
  const targetAspect = ffExprNumber(aspectValueFor(targetAspectRatio), 16 / 9);
  const centerX = ffExprNumber(clamp(zoom.x, 0, 100) / 100, 0.5);
  const centerY = ffExprNumber(clamp(zoom.y, 0, 100) / 100, 0.5);
  const maxCropWidth = `if(gte(iw/ih\\,${targetAspect})\\,ih*${targetAspect}\\,iw)`;
  const maxCropHeight = `if(gte(iw/ih\\,${targetAspect})\\,ih\\,iw/${targetAspect})`;
  const cropWidth = `(${maxCropWidth})/${scale}`;
  const cropHeight = `(${maxCropHeight})/${scale}`;
  const cropX = `min(max(iw*${centerX}-(${cropWidth})/2\\,0)\\,iw-(${cropWidth}))`;
  const cropY = `min(max(ih*${centerY}-(${cropHeight})/2\\,0)\\,ih-(${cropHeight}))`;

  return `crop=w='${cropWidth}':h='${cropHeight}':x='${cropX}':y='${cropY}'`;
};

const sanitizeSegment = (segment: TimelineSegment, duration: number): TimelineSegment => {
  const maxEnd = duration > 0 ? duration : Math.max(0.1, segment.end || 0.1);
  const start = clamp(finiteNumber(segment.start, 0), 0, maxEnd);
  const end = clamp(finiteNumber(segment.end, start + 0.1), start + 0.1, maxEnd || start + 0.1);
  return {
    ...segment,
    start,
    end,
    speed: clamp(finiteNumber(segment.speed, 1), 0.25, 4)
  };
};

const activeZoomsForSegment = (zooms: TimelineZoom[], segment: TimelineSegment) =>
  zooms
    .filter((zoom) => !zoom.disabled && zoom.duration > 0 && zoom.scale > 1)
    .filter((zoom) => zoom.time < segment.end && zoom.time + zoom.duration > segment.start)
    .sort((a, b) => a.time - b.time);

const selectedZoomForSlice = (zooms: TimelineZoom[], start: number, end: number) => {
  const midpoint = start + (end - start) / 2;
  return (
    zooms.find((zoom) => midpoint >= zoom.time && midpoint < zoom.time + zoom.duration) ??
    zooms.find((zoom) => start >= zoom.time && start < zoom.time + zoom.duration) ??
    null
  );
};

const normalizedBoundary = (time: number) => Number(time.toFixed(6));

const addZoomInterpolationBoundaries = (
  boundaries: Set<number>,
  zoom: TimelineZoom,
  segment: TimelineSegment,
  interpolationFps: number
) => {
  if (interpolationFps <= 0) return;
  const transition = zoomTransitionDuration(zoom);
  if (transition <= 0) return;

  const frameStep = 1 / clamp(interpolationFps, 1, 60);
  const zoomStart = zoom.time;
  const zoomEnd = zoom.time + zoom.duration;
  const ranges = [
    [zoomStart, Math.min(zoomStart + transition, zoomEnd)] as const,
    [Math.max(zoomEnd - transition, zoomStart), zoomEnd] as const
  ];

  ranges.forEach(([rangeStart, rangeEnd]) => {
    const start = clamp(rangeStart, segment.start, segment.end);
    const end = clamp(rangeEnd, segment.start, segment.end);
    if (end - start <= 0.001) return;
    boundaries.add(normalizedBoundary(start));
    boundaries.add(normalizedBoundary(end));

    let cursor = start + frameStep;
    while (cursor < end - 0.001) {
      boundaries.add(normalizedBoundary(cursor));
      cursor += frameStep;
    }
  });
};

export const buildRenderSlices = (project: Project, durationOverride?: number | null, interpolationFps = 0): RenderSlice[] => {
  const duration = Math.max(0, finiteNumber(durationOverride ?? project.media.duration, 0));
  const segments =
    project.segments.length > 0
      ? project.segments
      : [{ id: "full", start: 0, end: duration || 0.1, speed: 1 }];

  return segments
    .map((segment) => sanitizeSegment(segment, duration))
    .sort((a, b) => a.start - b.start)
    .flatMap((segment) => {
      const zooms = activeZoomsForSegment(project.zoomKeyframes, segment);
      const boundaries = new Set([segment.start, segment.end]);

      zooms.forEach((zoom) => {
        const zoomStart = clamp(zoom.time, segment.start, segment.end);
        const zoomEnd = clamp(zoom.time + zoom.duration, segment.start, segment.end);
        if (zoomStart > segment.start && zoomStart < segment.end) boundaries.add(zoomStart);
        if (zoomEnd > segment.start && zoomEnd < segment.end) boundaries.add(zoomEnd);
        addZoomInterpolationBoundaries(boundaries, zoom, segment, interpolationFps);
      });

      const sortedBoundaries = [...boundaries].map(normalizedBoundary).sort((a, b) => a - b);
      return sortedBoundaries.slice(0, -1).flatMap((start, index) => {
        const end = sortedBoundaries[index + 1];
        if (end - start < 0.001) return [];
        const zoom = selectedZoomForSlice(zooms, start, end);
        return [
          {
            start,
            end,
            speed: segment.speed,
            zoom,
            zoomSampleTime: zoom ? start + (end - start) / 2 : null
          }
        ];
      });
    });
};

export const writeSubtitleFile = (project: Project, renderDir: string) => {
  if (project.captions.length === 0) return null;
  const subtitlePath = path.join(renderDir, "captions.ass");
  const body = project.captions
    .map((caption) => {
      const fontSize = Math.round(normalizeCaptionFontSize(caption.fontSize));
      return `Dialogue: 0,${toAssTime(caption.start)},${toAssTime(caption.end)},Default,,0,0,0,,{\\fs${fontSize}}${escapeAssText(caption.text)}`;
    })
    .join("\n");
  fs.writeFileSync(
    subtitlePath,
    `[Script Info]
ScriptType: v4.00+
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Inter,46,&H00FFFFFF,&H00FFFFFF,&H99000000,&H99000000,0,0,0,0,100,100,0,0,3,2,0,2,80,80,58,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${body}
`
  );
  return subtitlePath;
};

export const buildFfmpegArgs = (inputPath: string, outputPath: string, project: Project, renderDir: string) => {
  const inputMedia = probeInputMedia(inputPath);
  if (inputMedia && !inputMedia.hasVideo) {
    throw new Error("The selected source file does not contain a video stream.");
  }

  const effectiveDuration =
    inputMedia?.duration && project.media.duration > 0
      ? Math.min(project.media.duration, inputMedia.duration)
      : inputMedia?.duration ?? project.media.duration;
  const hasAudio = inputMedia ? inputMedia.hasAudio : project.media.hasAudio;
  const renderProject = {
    ...project,
    media: {
      ...project.media,
      duration: effectiveDuration,
      hasAudio
    }
  };

  const { width, height } = sizeFor(renderProject.exportSettings.resolution, renderProject.style.aspectRatio);
  const subtitlePath = writeSubtitleFile(renderProject, renderDir);
  const canBurnSubtitles = Boolean(subtitlePath && ffmpegHasFilter("subtitles"));
  const shouldMuxSoftSubtitles = Boolean(subtitlePath && !canBurnSubtitles);
  const bg = renderProject.style.background.replace("#", "0x");
  const padding = Math.max(0, Math.round(renderProject.style.padding));
  const scaleWidth = Math.max(32, width - padding * 2);
  const scaleHeight = Math.max(32, height - padding * 2);
  const slices = buildRenderSlices(renderProject, effectiveDuration, renderProject.exportSettings.fps);
  if (slices.length === 0) {
    throw new Error("No exportable video range exists. Check the clip ranges against the source recording duration.");
  }
  const sliceOutputFilters = [
    `scale=${scaleWidth}:${scaleHeight}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:${bg}`,
    "setsar=1",
    `fps=${renderProject.exportSettings.fps}`
  ];

  const finalVideoFilters = [
    "settb=AVTB",
    `setpts=N/(${renderProject.exportSettings.fps}*TB)`,
    ...(subtitlePath && canBurnSubtitles ? [buildSubtitleFilter(subtitlePath)] : [])
  ];

  const filterParts: string[] = [];

  slices.forEach((slice, index) => {
    const speed = Math.max(0.25, Math.min(4, slice.speed || 1));
    const zoomTransform = slice.zoom && slice.zoomSampleTime !== null ? zoomTransformAtTime(slice.zoom, slice.zoomSampleTime) : null;
    const zoomCropFilter = zoomTransform ? buildZoomCropFilter(zoomTransform, renderProject.style.aspectRatio) : null;
    const sourceVideoFilters = [
      `trim=start=${ffTime(slice.start)}:end=${ffTime(slice.end)}`,
      `setpts=(PTS-STARTPTS)/${speed.toFixed(3)}`,
      ...(zoomCropFilter ? [zoomCropFilter] : []),
      ...sliceOutputFilters
    ];
    filterParts.push(`[0:v]${sourceVideoFilters.join(",")}[v${index}]`);

    if (renderProject.media.hasAudio) {
      filterParts.push(
        `[0:a]atrim=start=${ffTime(slice.start)}:end=${ffTime(slice.end)},asetpts=PTS-STARTPTS,${atempoChain(speed)}[a${index}]`
      );
    }
  });

  if (slices.length > 1) {
    const concatInputs = slices
      .map((_slice, index) => (renderProject.media.hasAudio ? `[v${index}][a${index}]` : `[v${index}]`))
      .join("");
    filterParts.push(
      `${concatInputs}concat=n=${slices.length}:v=1:a=${
        renderProject.media.hasAudio ? 1 : 0
      }${renderProject.media.hasAudio ? "[vbase][abase]" : "[vbase]"}`
    );
  } else {
    filterParts.push(`[v0]null[vbase]`);
    if (renderProject.media.hasAudio) filterParts.push(`[a0]anull[abase]`);
  }

  filterParts.push(`[vbase]${finalVideoFilters.join(",")}[vout]`);

  const args = ["-y", "-i", inputPath];

  if (subtitlePath && shouldMuxSoftSubtitles) args.push("-i", subtitlePath);

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    "-c:v",
    renderProject.exportSettings.format === "webm" ? "libvpx-vp9" : "libx264",
    "-crf",
    crfFor(renderProject.exportSettings.quality),
    "-preset",
    "veryfast",
    "-r",
    String(renderProject.exportSettings.fps)
  );

  if (renderProject.media.hasAudio) args.push("-map", "[abase]");
  if (subtitlePath && shouldMuxSoftSubtitles) args.push("-map", "1:0");

  if (renderProject.exportSettings.format === "webm") {
    args.push("-b:v", "0");
    if (renderProject.media.hasAudio) args.push("-c:a", "libopus");
    if (subtitlePath && shouldMuxSoftSubtitles) args.push("-c:s", "webvtt");
  } else {
    args.push("-pix_fmt", "yuv420p");
    if (renderProject.media.hasAudio) args.push("-c:a", "aac");
    args.push("-movflags", "+faststart");
    if (subtitlePath && shouldMuxSoftSubtitles) args.push("-c:s", "mov_text");
  }

  args.push(outputPath);
  return args;
};

const usefulFfmpegError = (stderr: string) => {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const important = lines.filter((line) =>
    /error|invalid|failed|matches no streams|does not contain|cannot|could not|nothing was written|do not match/i.test(line)
  );
  return (important.length ? important : lines).slice(-10).join(" ");
};

const startRenderV1 = (job: RenderJob, project: Project, renderDir: string) => {
  let args: string[];
  try {
    args = buildFfmpegArgs(job.inputPath, job.outputPath, project, renderDir);
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Failed to prepare the FFmpeg export command.";
    job.completedAt = new Date().toISOString();
    return;
  }

  job.status = "rendering";
  job.progress = 5;
  job.renderVersion = "v1-ffmpeg";
  job.stage = "filtergraph";
  job.detail = "Rendering with the legacy FFmpeg filtergraph.";
  job.startedAt ??= new Date().toISOString();
  const child = spawn("ffmpeg", args);
  job.process = child;
  let stderrTail = "";

  child.stderr.on("data", (chunk) => {
    const text = chunk.toString();
    stderrTail = `${stderrTail}${text}`.slice(-8000);
    const timeMatch = text.match(/time=(\d+):(\d+):(\d+\.\d+)/);
    if (timeMatch && project.media.duration) {
      const seconds = Number(timeMatch[1]) * 3600 + Number(timeMatch[2]) * 60 + Number(timeMatch[3]);
      job.progress = Math.min(95, Math.max(job.progress, (seconds / project.media.duration) * 100));
    }
  });

  child.on("error", (error) => {
    job.status = "failed";
    job.error =
      (error as NodeJS.ErrnoException).code === "ENOENT"
        ? "FFmpeg executable was not found on PATH. Install ffmpeg to render exports."
        : error.message;
  });

  child.on("close", (code) => {
    if (code === 0) {
      job.status = "complete";
      job.progress = 100;
      job.stage = "complete";
      job.detail = "Render complete.";
      job.completedAt = new Date().toISOString();
    } else {
      job.status = "failed";
      const detail = usefulFfmpegError(stderrTail);
      job.error ??= `FFmpeg exited with code ${code}.${detail ? ` ${detail}` : " Confirm ffmpeg is installed and the source video is readable."}`;
      job.stage = "failed";
      job.detail = job.error;
      job.completedAt = new Date().toISOString();
    }
  });
};

export const startRender = (job: RenderJob, project: Project, renderDir: string) => {
  if (process.env.RENDER_VERSION === "v1-ffmpeg") {
    startRenderV1(job, project, renderDir);
    return;
  }

  void renderWithCompositorV2(job, project, renderDir).catch((error) => {
    const message = error instanceof Error ? error.message : "Render V2 failed.";
    if (job.status === "failed") {
      job.error ??= message;
      job.stage = "failed";
      job.detail = job.error;
      job.completedAt = new Date().toISOString();
      return;
    }

    if (process.env.RENDER_DISABLE_V1_FALLBACK === "1") {
      job.status = "failed";
      job.error = message;
      job.stage = "failed";
      job.detail = message;
      job.completedAt = new Date().toISOString();
      return;
    }

    job.detail = `Render V2 failed: ${message} Falling back to the legacy FFmpeg path.`;
    job.progress = 0;
    startRenderV1(job, project, renderDir);
  });
};
