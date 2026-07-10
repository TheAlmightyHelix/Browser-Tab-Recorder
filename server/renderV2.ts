import { ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp, { OverlayOptions } from "sharp";
import { normalizeCaptionFontSize } from "../src/lib/projectOps";
import { activeZoomTransformAtTime } from "../src/lib/zoomInterpolation";
import { Project, Segment } from "../src/types/project";
import type { RenderJob } from "./render";

interface SourceProbe {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface RenderFramePlanItem {
  outputFrame: number;
  outputTime: number;
  sourceTime: number;
  sourceFrame: number;
}

interface TimelineSegment extends Segment {
  outputStart: number;
  outputEnd: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finiteNumber = (value: number | undefined | null, fallback: number) => (Number.isFinite(value) ? Number(value) : fallback);

const ffTime = (seconds: number) => {
  const value = finiteNumber(seconds, 0);
  return Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
};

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

const probeSource = (inputPath: string): SourceProbe => {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_entries",
      "format=duration:stream=codec_type,width,height",
      inputPath
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) {
    throw new Error("Unable to probe the source recording with ffprobe.");
  }

  const data = JSON.parse(result.stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };
  const video = data.streams?.find((stream) => stream.codec_type === "video");
  if (!video) throw new Error("The selected source file does not contain a video stream.");
  const duration = Number(data.format?.duration);
  return {
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    width: finiteNumber(video.width, 1920),
    height: finiteNumber(video.height, 1080),
    hasAudio: Boolean(data.streams?.some((stream) => stream.codec_type === "audio"))
  };
};

const sanitizeSegments = (project: Project, sourceDuration: number): TimelineSegment[] => {
  const raw =
    project.segments.length > 0
      ? project.segments
      : [{ id: "full", start: 0, end: sourceDuration || 0.1, speed: 1 }];
  let outputCursor = 0;
  return raw
    .map((segment) => {
      const start = clamp(finiteNumber(segment.start, 0), 0, sourceDuration);
      const end = clamp(finiteNumber(segment.end, start + 0.1), start + 0.1, sourceDuration || start + 0.1);
      const speed = clamp(finiteNumber(segment.speed, 1), 0.25, 4);
      return { ...segment, start, end, speed };
    })
    .filter((segment) => segment.end - segment.start >= 0.05)
    .sort((a, b) => a.start - b.start)
    .map((segment) => {
      const outputDuration = (segment.end - segment.start) / segment.speed;
      const mapped = { ...segment, outputStart: outputCursor, outputEnd: outputCursor + outputDuration };
      outputCursor += outputDuration;
      return mapped;
    });
};

export const outputDurationForSegments = (segments: TimelineSegment[]) =>
  segments.reduce((duration, segment) => Math.max(duration, segment.outputEnd), 0);

export const sourceTimeAtOutputTime = (segments: TimelineSegment[], outputTime: number) => {
  const segment =
    segments.find((item) => outputTime >= item.outputStart && outputTime < item.outputEnd) ?? segments[segments.length - 1];
  if (!segment) return 0;
  const localOutputTime = clamp(outputTime - segment.outputStart, 0, segment.outputEnd - segment.outputStart);
  return clamp(segment.start + localOutputTime * segment.speed, segment.start, segment.end);
};

export const buildFramePlan = (project: Project, sourceDuration: number, sourceFrameCount: number): RenderFramePlanItem[] => {
  const fps = project.exportSettings.fps;
  const segments = sanitizeSegments(project, sourceDuration);
  const outputDuration = outputDurationForSegments(segments);
  if (segments.length === 0 || outputDuration <= 0) return [];
  const frameCount = Math.max(1, Math.ceil(outputDuration * fps));

  return Array.from({ length: frameCount }, (_value, index) => {
    const outputTime = index / fps;
    const sourceTime = sourceTimeAtOutputTime(segments, outputTime);
    const sourceFrame = clamp(Math.floor(sourceTime * fps) + 1, 1, sourceFrameCount);
    return { outputFrame: index + 1, outputTime, sourceTime, sourceFrame };
  });
};

const hexToRgba = (hex: string) => {
  const clean = hex.replace("#", "").trim();
  const normalized = clean.length === 3 ? clean.split("").map((char) => `${char}${char}`).join("") : clean;
  const value = Number.parseInt(normalized, 16);
  if (!Number.isFinite(value)) return { r: 16, g: 18, b: 20, alpha: 1 };
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
    alpha: 1
  };
};

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const wrapCaption = (text: string, canvasWidth: number, fontSize: number) => {
  const maxChars = Math.max(18, Math.floor(canvasWidth / (fontSize * 0.6)));
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  });
  if (line) lines.push(line);
  return lines.slice(0, 2);
};

const captionSvg = (project: Project, frame: RenderFramePlanItem, width: number, height: number) => {
  const caption = project.captions.find((item) => frame.sourceTime >= item.start && frame.sourceTime <= item.end);
  if (!caption?.text.trim()) return null;
  const fontSize = Math.round(normalizeCaptionFontSize(caption.fontSize));
  const lines = wrapCaption(caption.text, width, fontSize);
  const lineHeight = Math.round(fontSize * 1.25);
  const blockHeight = lineHeight * lines.length + 26;
  const y = height - Math.max(48, Math.round(height * 0.07)) - blockHeight / 2;
  const tspans = lines
    .map((line, index) => `<tspan x="${width / 2}" dy="${index === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
    .join("");

  return Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${Math.round(width * 0.15)}" y="${Math.round(y - fontSize)}" width="${Math.round(
        width * 0.7
      )}" height="${blockHeight}" rx="10" fill="rgba(0,0,0,0.72)"/>
      <text x="${width / 2}" y="${Math.round(y)}" text-anchor="middle" font-family="Inter, Arial, sans-serif"
        font-size="${fontSize}" font-weight="650" fill="white">${tspans}</text>
    </svg>
  `);
};

const roundedMask = (width: number, height: number, radius: number) =>
  Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="white"/></svg>`
  );

const shadowSvg = (width: number, height: number, x: number, y: number, layerWidth: number, layerHeight: number, radius: number, shadow: number) => {
  if (shadow <= 0) return null;
  return Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="170%">
          <feGaussianBlur stdDeviation="${Math.max(1, shadow / 4)}"/>
        </filter>
      </defs>
      <rect x="${x}" y="${y + Math.max(2, shadow / 5)}" width="${layerWidth}" height="${layerHeight}" rx="${radius}" ry="${radius}"
        fill="rgba(0,0,0,0.42)" filter="url(#shadow)"/>
    </svg>
  `);
};

const composeFrame = async ({
  project,
  frame,
  sourceFramePath,
  outputFramePath,
  sourceWidth,
  sourceHeight,
  cameraFramePath,
  cameraWidth,
  cameraHeight
}: {
  project: Project;
  frame: RenderFramePlanItem;
  sourceFramePath: string;
  outputFramePath: string;
  sourceWidth: number;
  sourceHeight: number;
  cameraFramePath?: string;
  cameraWidth?: number;
  cameraHeight?: number;
}) => {
  const { width, height } = sizeFor(project.exportSettings.resolution, project.style.aspectRatio);
  const padding = Math.max(0, Math.round(project.style.padding));
  const layerWidth = Math.max(32, width - padding * 2);
  const layerHeight = Math.max(32, height - padding * 2);
  const layerX = Math.round((width - layerWidth) / 2);
  const layerY = Math.round((height - layerHeight) / 2);
  const zoom = activeZoomTransformAtTime(project.zoomKeyframes, frame.sourceTime);
  const scale = clamp(zoom.scale, 1, 3);
  const cropWidth = Math.max(2, Math.min(sourceWidth, Math.round(sourceWidth / scale)));
  const cropHeight = Math.max(2, Math.min(sourceHeight, Math.round(sourceHeight / scale)));
  const left = clamp(Math.round((sourceWidth * zoom.x) / 100 - cropWidth / 2), 0, Math.max(0, sourceWidth - cropWidth));
  const top = clamp(Math.round((sourceHeight * zoom.y) / 100 - cropHeight / 2), 0, Math.max(0, sourceHeight - cropHeight));

  const screenLayer = await sharp(sourceFramePath)
    .extract({ left, top, width: cropWidth, height: cropHeight })
    .resize({
      width: layerWidth,
      height: layerHeight,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png()
    .toBuffer();

  const roundedScreen = await sharp(screenLayer)
    .composite([{ input: roundedMask(layerWidth, layerHeight, Math.max(0, project.style.borderRadius)), blend: "dest-in" }])
    .png()
    .toBuffer();

  const composites: OverlayOptions[] = [];
  const shadow = shadowSvg(
    width,
    height,
    layerX,
    layerY,
    layerWidth,
    layerHeight,
    Math.max(0, project.style.borderRadius),
    Math.max(0, project.style.shadow)
  );
  if (shadow) composites.push({ input: shadow, left: 0, top: 0 });
  composites.push({ input: roundedScreen, left: layerX, top: layerY });

  if (cameraFramePath && cameraWidth && cameraHeight) {
    const overlay = project.style.cameraOverlay ?? {
      corner: project.style.webcam?.corner ?? "bottom-right",
      size: project.style.webcam?.size ?? 22,
      borderRadius: 999,
      shadow: 22
    };
    const cameraLayerWidth = clamp(Math.round((width * overlay.size) / 100), 96, Math.round(width * 0.38));
    const cameraLayerHeight = Math.max(64, Math.round((cameraLayerWidth * cameraHeight) / cameraWidth));
    const margin = Math.max(18, Math.round(width * 0.025));
    const cameraX = overlay.corner.includes("left") ? margin : width - cameraLayerWidth - margin;
    const cameraY = overlay.corner.includes("top") ? margin : height - cameraLayerHeight - margin;
    const cameraRadius = Math.max(0, overlay.borderRadius);
    const cameraShadow = shadowSvg(
      width,
      height,
      cameraX,
      cameraY,
      cameraLayerWidth,
      cameraLayerHeight,
      cameraRadius,
      Math.max(0, overlay.shadow)
    );
    if (cameraShadow) composites.push({ input: cameraShadow, left: 0, top: 0 });

    const cameraLayer = await sharp(cameraFramePath)
      .resize({
        width: cameraLayerWidth,
        height: cameraLayerHeight,
        fit: "cover"
      })
      .png()
      .toBuffer();
    const roundedCamera = await sharp(cameraLayer)
      .composite([{ input: roundedMask(cameraLayerWidth, cameraLayerHeight, cameraRadius), blend: "dest-in" }])
      .png()
      .toBuffer();
    composites.push({ input: roundedCamera, left: cameraX, top: cameraY });
  }

  const caption = captionSvg(project, frame, width, height);
  if (caption) composites.push({ input: caption, left: 0, top: 0 });

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: hexToRgba(project.style.background)
    }
  })
    .composite(composites)
    .png()
    .toFile(outputFramePath);
};

const runProcess = (
  job: RenderJob,
  stage: string,
  detail: string,
  command: string,
  args: string[],
  onStderr?: (text: string) => void
) =>
  new Promise<void>((resolve, reject) => {
    job.stage = stage;
    job.detail = detail;
    const child: ChildProcessWithoutNullStreams = spawn(command, args);
    job.process = child;
    let stderrTail = "";

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderrTail = `${stderrTail}${text}`.slice(-12000);
      onStderr?.(text);
    });

    child.on("error", (error) => {
      reject(
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? new Error("FFmpeg executable was not found on PATH. Install ffmpeg to render exports.")
          : error
      );
    });

    child.on("close", (code) => {
      job.process = undefined;
      if (code === 0) {
        resolve();
        return;
      }
      const detailText = usefulFfmpegError(stderrTail);
      reject(new Error(`FFmpeg exited with code ${code}.${detailText ? ` ${detailText}` : ""}`));
    });
  });

const buildAudioFilter = (project: Project, sourceDuration: number) => {
  const segments = sanitizeSegments(project, sourceDuration);
  if (segments.length === 0) return null;
  const parts: string[] = [];
  segments.forEach((segment, index) => {
    parts.push(
      `[1:a]atrim=start=${ffTime(segment.start)}:end=${ffTime(segment.end)},asetpts=PTS-STARTPTS,${atempoChain(
        segment.speed
      )}[a${index}]`
    );
  });
  if (segments.length === 1) {
    parts.push("[a0]anull[aout]");
  } else {
    parts.push(`${segments.map((_segment, index) => `[a${index}]`).join("")}concat=n=${segments.length}:v=0:a=1[aout]`);
  }
  return parts.join(";");
};

const listPngFrames = async (directory: string) =>
  (await fs.promises.readdir(directory)).filter((file) => /^frame-\d{6}\.png$/.test(file)).sort();

export const renderWithCompositorV2 = async (job: RenderJob, project: Project, renderDir: string) => {
  job.renderVersion = "v2-compositor";
  job.status = "rendering";
  job.progress = 2;
  job.startedAt = new Date().toISOString();

  const source = probeSource(job.inputPath);
  const fps = project.exportSettings.fps;
  const sourceDuration = Math.min(
    source.duration || project.media.duration || project.assets?.screenVideo?.duration || 0,
    project.media.duration || source.duration || project.assets?.screenVideo?.duration || source.duration
  );
  if (!sourceDuration || sourceDuration <= 0) {
    throw new Error("The source recording duration could not be determined.");
  }

  const sourceFrameDir = path.join(renderDir, "v2-source-frames");
  const cameraFrameDir = path.join(renderDir, "v2-camera-frames");
  const outputFrameDir = path.join(renderDir, "v2-output-frames");
  await fs.promises.mkdir(sourceFrameDir, { recursive: true });
  await fs.promises.mkdir(outputFrameDir, { recursive: true });

  await runProcess(
    job,
    "extract",
    "Normalizing source video to constant-frame-rate frames.",
    "ffmpeg",
    ["-hide_banner", "-y", "-i", job.inputPath, "-map", "0:v:0", "-vf", `fps=${fps},setsar=1`, path.join(sourceFrameDir, "frame-%06d.png")]
  );
  job.progress = 18;

  const sourceFrames = await listPngFrames(sourceFrameDir);
  if (sourceFrames.length === 0) throw new Error("FFmpeg did not extract any source frames.");
  let cameraFrames: string[] = [];
  let cameraWidth = 0;
  let cameraHeight = 0;
  if (job.cameraInputPath && project.assets?.cameraVideo?.blobId) {
    await fs.promises.mkdir(cameraFrameDir, { recursive: true });
    await runProcess(
      job,
      "extract-camera",
      "Normalizing camera video to constant-frame-rate frames.",
      "ffmpeg",
      [
        "-hide_banner",
        "-y",
        "-i",
        job.cameraInputPath,
        "-map",
        "0:v:0",
        "-vf",
        `fps=${fps},setsar=1`,
        path.join(cameraFrameDir, "frame-%06d.png")
      ]
    );
    cameraFrames = await listPngFrames(cameraFrameDir);
    if (cameraFrames.length > 0) {
      const cameraMetadata = await sharp(path.join(cameraFrameDir, cameraFrames[0])).metadata();
      cameraWidth = cameraMetadata.width ?? project.assets.cameraVideo.width ?? 1280;
      cameraHeight = cameraMetadata.height ?? project.assets.cameraVideo.height ?? 720;
    }
  }
  const framePlan = buildFramePlan(project, sourceDuration, sourceFrames.length);
  if (framePlan.length === 0) throw new Error("No exportable video range exists. Check the clip ranges against the source recording duration.");

  const firstFrame = path.join(sourceFrameDir, sourceFrames[0]);
  const metadata = await sharp(firstFrame).metadata();
  const sourceWidth = metadata.width ?? source.width;
  const sourceHeight = metadata.height ?? source.height;

  job.stage = "compose";
  job.detail = "Compositing deterministic output frames.";
  const composeConcurrency = 4;
  let completedFrames = 0;
  for (let index = 0; index < framePlan.length; index += composeConcurrency) {
    if ((job.status as string) === "failed") throw new Error(job.error ?? "Render was cancelled.");
    const batch = framePlan.slice(index, index + composeConcurrency);
    await Promise.all(
      batch.map((frame) =>
        composeFrame({
          project,
          frame,
          sourceFramePath: path.join(sourceFrameDir, `frame-${String(frame.sourceFrame).padStart(6, "0")}.png`),
          outputFramePath: path.join(outputFrameDir, `frame-${String(frame.outputFrame).padStart(6, "0")}.png`),
          sourceWidth,
          sourceHeight,
          cameraFramePath:
            cameraFrames.length > 0
              ? path.join(
                  cameraFrameDir,
                  `frame-${String(clamp(Math.floor(frame.sourceTime * fps) + 1, 1, cameraFrames.length)).padStart(6, "0")}.png`
                )
              : undefined,
          cameraWidth,
          cameraHeight
        })
      )
    );
    completedFrames += batch.length;
    job.progress = 18 + (completedFrames / framePlan.length) * 62;
  }

  const encodeArgs = ["-hide_banner", "-y", "-framerate", String(fps), "-i", path.join(outputFrameDir, "frame-%06d.png")];
  const hasAudio = source.hasAudio || Boolean(project.media.hasAudio || project.assets?.screenVideo?.hasAudio);
  const audioFilter = hasAudio ? buildAudioFilter(project, sourceDuration) : null;
  if (audioFilter) encodeArgs.push("-i", job.inputPath, "-filter_complex", audioFilter, "-map", "0:v:0", "-map", "[aout]");
  else encodeArgs.push("-map", "0:v:0");

  encodeArgs.push(
    "-c:v",
    project.exportSettings.format === "webm" ? "libvpx-vp9" : "libx264",
    "-crf",
    crfFor(project.exportSettings.quality),
    "-preset",
    "veryfast",
    "-r",
    String(fps)
  );

  if (project.exportSettings.format === "webm") {
    encodeArgs.push("-b:v", "0");
    if (audioFilter) encodeArgs.push("-c:a", "libopus");
  } else {
    encodeArgs.push("-pix_fmt", "yuv420p", "-movflags", "+faststart");
    if (audioFilter) encodeArgs.push("-c:a", "aac");
  }
  encodeArgs.push(job.outputPath);

  await runProcess(job, "encode", "Encoding composed frames.", "ffmpeg", encodeArgs, (text) => {
    const frameMatch = text.match(/frame=\s*(\d+)/);
    if (!frameMatch) return;
    const encodedFrames = Number(frameMatch[1]);
    if (Number.isFinite(encodedFrames)) job.progress = Math.min(98, 80 + (encodedFrames / framePlan.length) * 18);
  });

  await fs.promises.rm(sourceFrameDir, { recursive: true, force: true });
  await fs.promises.rm(cameraFrameDir, { recursive: true, force: true });
  await fs.promises.rm(outputFrameDir, { recursive: true, force: true });
  job.status = "complete";
  job.progress = 100;
  job.stage = "complete";
  job.detail = "Render complete.";
  job.completedAt = new Date().toISOString();
};
