import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDefaultProject } from "../src/lib/defaultProject";
import { Project } from "../src/types/project";
import { app, jobs } from "./index";

const hasFfmpeg = () => spawnSync("ffmpeg", ["-version"], { encoding: "utf8" }).status === 0;
let server: Server;

beforeAll(
  () =>
    new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    })
);

afterAll(
  () =>
    new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    })
);

const run = (command: string, args: string[], options: { maxBuffer?: number } = {}) => {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: options.maxBuffer ?? 1024 * 1024 * 8 });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
};

const makeStaticGridRecording = (dir: string) => {
  const inputPath = path.join(dir, "static-grid.webm");
  run("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x101214:size=1280x720:rate=30:duration=5",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=5",
    "-vf",
    "drawgrid=w=80:h=80:t=4:c=white@0.8,format=yuv420p",
    "-shortest",
    "-c:v",
    "libvpx",
    "-b:v",
    "1M",
    "-c:a",
    "libopus",
    inputPath
  ]);
  return inputPath;
};

const makeQualityProject = (): Project => ({
  ...createDefaultProject(),
  name: "Quality fixture",
  media: {
    ...createDefaultProject().media,
    fileName: "static-grid.webm",
    mimeType: "video/webm",
    duration: 5,
    width: 1280,
    height: 720,
    hasAudio: true
  },
  segments: [{ id: "clip", start: 0, end: 5, speed: 1 }],
  zoomKeyframes: [{ id: "zoom", time: 1, duration: 2.5, x: 30, y: 45, scale: 2.2, easing: "ease" }],
  captions: [{ id: "caption", start: 1.2, end: 2.2, text: "Quality caption" }],
  exportSettings: {
    ...createDefaultProject().exportSettings,
    format: "mp4",
    resolution: "720p",
    fps: 30,
    quality: "balanced"
  }
});

const waitForRender = async (jobId: string) => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await request(server).get(`/api/render/${jobId}`).expect(200);
    if (response.body.status === "complete") return response.body;
    if (response.body.status === "failed") throw new Error(response.body.error ?? "Render failed without an error message.");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for render completion.");
};

const renderProject = async (inputPath: string, project: Project) => {
  const response = await request(server)
    .post("/api/render")
    .attach("media", inputPath, { filename: project.media.fileName ?? "recording.webm", contentType: project.media.mimeType ?? "video/webm" })
    .field("project", JSON.stringify(project))
    .expect(202);

  await waitForRender(response.body.jobId);
  const job = jobs.get(response.body.jobId);
  expect(job?.outputPath).toBeTruthy();
  expect(fs.existsSync(job!.outputPath)).toBe(true);
  return job!.outputPath;
};

const frameTimes = (outputPath: string) => {
  const output = run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_frames",
    "-show_entries",
    "frame=best_effort_timestamp_time",
    "-of",
    "json",
    outputPath
  ]);
  const parsed = JSON.parse(output) as { frames?: Array<{ best_effort_timestamp_time?: string }> };
  return (parsed.frames ?? [])
    .map((frame) => Number(frame.best_effort_timestamp_time))
    .filter((time) => Number.isFinite(time));
};

const frameMd5 = (outputPath: string, start?: number, duration?: number) => {
  const args = ["-v", "error"];
  if (start !== undefined) args.push("-ss", String(start));
  if (duration !== undefined) args.push("-t", String(duration));
  args.push("-i", outputPath, "-map", "0:v:0", "-f", "framemd5", "-");
  return run("ffmpeg", args, { maxBuffer: 1024 * 1024 * 16 });
};

const frameHashes = (framemd5: string) =>
  framemd5
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(",").at(-1)?.trim())
    .filter((hash): hash is string => Boolean(hash));

describe("render export quality", () => {
  it("renders deterministic frames with steady cadence and visible zoom ramp motion", async () => {
    if (!hasFfmpeg()) return;

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-quality-test-"));
    const inputPath = makeStaticGridRecording(dir);
    const project = makeQualityProject();

    const firstOutput = await renderProject(inputPath, project);
    const secondOutput = await renderProject(inputPath, project);

    expect(frameMd5(firstOutput)).toBe(frameMd5(secondOutput));

    const times = frameTimes(firstOutput);
    expect(times.length).toBeGreaterThan(140);

    const targetDelta = 1 / project.exportSettings.fps;
    const deltas = times.slice(1).map((time, index) => time - times[index]);
    const maxError = Math.max(...deltas.map((delta) => Math.abs(delta - targetDelta)));
    const largeGaps = deltas.filter((delta) => Math.abs(delta - targetDelta) > 0.002);

    expect(maxError).toBeLessThan(0.002);
    expect(largeGaps).toHaveLength(0);

    const rampHashes = frameHashes(frameMd5(firstOutput, 1, 0.85));
    expect(rampHashes.length).toBeGreaterThan(20);
    expect(new Set(rampHashes).size).toBeGreaterThan(10);
  }, 90000);
});
