import { ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Project } from "../src/types/project";

export type RenderStatus = "queued" | "rendering" | "complete" | "failed";

export interface RenderJob {
  jobId: string;
  status: RenderStatus;
  progress: number;
  inputPath: string;
  outputPath: string;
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

const nestedZoomExpression = (
  project: Project,
  fallback: string,
  valueForZoom: (zoom: Project["zoomKeyframes"][number]) => string
) =>
  [...project.zoomKeyframes]
    .filter((zoom) => !zoom.disabled && zoom.duration > 0 && zoom.scale > 1)
    .sort((a, b) => b.time - a.time)
    .reduce(
      (expression, zoom) =>
        `if(between(t\\,${ffExprNumber(zoom.time, 0)}\\,${ffExprNumber(zoom.time + zoom.duration, zoom.time)})\\,${valueForZoom(
          zoom
        )}\\,${expression})`,
      fallback
    );

export const buildZoomCropFilter = (project: Project) => {
  const activeZooms = project.zoomKeyframes.filter((zoom) => !zoom.disabled && zoom.duration > 0 && zoom.scale > 1);
  if (activeZooms.length === 0) return null;

  const scale = nestedZoomExpression(project, "1", (zoom) => ffExprNumber(Math.max(1, Math.min(3, zoom.scale)), 1));
  const centerX = nestedZoomExpression(project, "0.5", (zoom) => ffExprNumber(Math.max(0, Math.min(100, zoom.x)) / 100, 0.5));
  const centerY = nestedZoomExpression(project, "0.5", (zoom) => ffExprNumber(Math.max(0, Math.min(100, zoom.y)) / 100, 0.5));
  const cropWidth = `iw/(${scale})`;
  const cropHeight = `ih/(${scale})`;
  const cropX = `min(max(iw*(${centerX})-(${cropWidth})/2\\,0)\\,iw-(${cropWidth}))`;
  const cropY = `min(max(ih*(${centerY})-(${cropHeight})/2\\,0)\\,ih-(${cropHeight}))`;

  return `crop=w='${cropWidth}':h='${cropHeight}':x='${cropX}':y='${cropY}'`;
};

export const writeSubtitleFile = (project: Project, renderDir: string) => {
  if (project.captions.length === 0) return null;
  const subtitlePath = path.join(renderDir, "captions.ass");
  const body = project.captions
    .map((caption) => `Dialogue: 0,${toAssTime(caption.start)},${toAssTime(caption.end)},Default,,0,0,0,,${caption.text.replace(/\n/g, "\\N")}`)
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
  const { width, height } = sizeFor(project.exportSettings.resolution, project.style.aspectRatio);
  const subtitlePath = writeSubtitleFile(project, renderDir);
  const canBurnSubtitles = Boolean(subtitlePath && ffmpegHasFilter("subtitles"));
  const shouldMuxSoftSubtitles = Boolean(subtitlePath && !canBurnSubtitles);
  const bg = project.style.background.replace("#", "0x");
  const padding = Math.max(0, Math.round(project.style.padding));
  const scaleWidth = Math.max(32, width - padding * 2);
  const scaleHeight = Math.max(32, height - padding * 2);
  const segments = project.segments.length
    ? project.segments
    : [{ id: "full", start: 0, end: project.media.duration || 0, speed: 1 }];
  const postVideoFilters = [
    `scale=${scaleWidth}:${scaleHeight}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:${bg}`,
    `fps=${project.exportSettings.fps}`
  ];

  if (subtitlePath && canBurnSubtitles) postVideoFilters.push(buildSubtitleFilter(subtitlePath));

  const filterParts: string[] = [];
  const zoomCropFilter = buildZoomCropFilter(project);

  segments.forEach((segment, index) => {
    const speed = Math.max(0.25, Math.min(4, segment.speed || 1));
    const end = Math.max(segment.start + 0.1, segment.end || project.media.duration || segment.start + 0.1);
    const sourceVideoFilters = [
      ...(zoomCropFilter ? [zoomCropFilter] : []),
      `trim=start=${segment.start}:end=${end}`,
      `setpts=(PTS-STARTPTS)/${speed.toFixed(3)}`
    ];
    filterParts.push(`[0:v]${sourceVideoFilters.join(",")}[v${index}]`);

    if (project.media.hasAudio) {
      filterParts.push(
        `[0:a]atrim=start=${segment.start}:end=${end},asetpts=PTS-STARTPTS,${atempoChain(speed)}[a${index}]`
      );
    }
  });

  if (segments.length > 1) {
    const concatInputs = segments
      .map((_segment, index) => (project.media.hasAudio ? `[v${index}][a${index}]` : `[v${index}]`))
      .join("");
    filterParts.push(
      `${concatInputs}concat=n=${segments.length}:v=1:a=${
        project.media.hasAudio ? 1 : 0
      }${project.media.hasAudio ? "[vbase][abase]" : "[vbase]"}`
    );
  } else {
    filterParts.push(`[v0]null[vbase]`);
    if (project.media.hasAudio) filterParts.push(`[a0]anull[abase]`);
  }

  filterParts.push(`[vbase]${postVideoFilters.join(",")}[vout]`);

  const args = ["-y", "-i", inputPath];

  if (subtitlePath && shouldMuxSoftSubtitles) args.push("-i", subtitlePath);

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    "-c:v",
    project.exportSettings.format === "webm" ? "libvpx-vp9" : "libx264",
    "-crf",
    crfFor(project.exportSettings.quality),
    "-preset",
    "veryfast",
    "-r",
    String(project.exportSettings.fps)
  );

  if (project.media.hasAudio) args.push("-map", "[abase]");
  if (subtitlePath && shouldMuxSoftSubtitles) args.push("-map", "1:0");

  if (project.exportSettings.format === "webm") {
    args.push("-b:v", "0", "-c:a", "libopus");
    if (subtitlePath && shouldMuxSoftSubtitles) args.push("-c:s", "webvtt");
  } else {
    args.push("-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart");
    if (subtitlePath && shouldMuxSoftSubtitles) args.push("-c:s", "mov_text");
  }

  args.push(outputPath);
  return args;
};

export const startRender = (job: RenderJob, project: Project, renderDir: string) => {
  const args = buildFfmpegArgs(job.inputPath, job.outputPath, project, renderDir);
  job.status = "rendering";
  job.progress = 5;
  const child = spawn("ffmpeg", args);
  job.process = child;
  let stderrTail = "";

  child.stderr.on("data", (chunk) => {
    const text = chunk.toString();
    stderrTail = `${stderrTail}${text}`.slice(-1800);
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
    } else {
      job.status = "failed";
      const detail = stderrTail
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(-5)
        .join(" ");
      job.error ??= `FFmpeg exited with code ${code}.${detail ? ` ${detail}` : " Confirm ffmpeg is installed and the source video is readable."}`;
    }
  });
};
