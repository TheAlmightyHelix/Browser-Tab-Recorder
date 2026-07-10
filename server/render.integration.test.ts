import fs from "node:fs";
import { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDefaultProject } from "../src/lib/defaultProject";
import { app, filenameForProject, jobs } from "./index";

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

const makeBrowserLikeRecording = (dir: string) => {
  const inputPath = path.join(dir, "recording.webm");
  const result = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=30:duration=5",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=5",
      "-shortest",
      "-c:v",
      "libvpx",
      "-b:v",
      "1M",
      "-c:a",
      "libopus",
      inputPath
    ],
    { encoding: "utf8" }
  );

  expect(result.status, result.stderr).toBe(0);
  return inputPath;
};

const probeOutput = (outputPath: string) => {
  const result = spawnSync(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_entries", "format=duration:stream=codec_type,width,height", outputPath],
    { encoding: "utf8" }
  );
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };
};

const waitForRender = async (jobId: string) => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await request(server).get(`/api/render/${jobId}`).expect(200);
    if (response.body.status === "complete") return response.body;
    if (response.body.status === "failed") throw new Error(response.body.error ?? "Render failed without an error message.");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error("Timed out waiting for render completion.");
};

describe("render API integration", () => {
  it("builds safe download filenames from project names", () => {
    expect(
      filenameForProject({
        ...createDefaultProject(),
        name: ' Demo: launch / cut? ',
        exportSettings: { ...createDefaultProject().exportSettings, format: "webm" }
      })
    ).toBe("Demo launch cut.webm");

    expect(filenameForProject({ ...createDefaultProject(), name: "   " })).toBe("Untitled recording.mp4");
  });

  it("exports a realistic recorded project with clips, speed, zooms, captions, and audio", async () => {
    if (!hasFfmpeg()) return;

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-api-test-"));
    const inputPath = makeBrowserLikeRecording(dir);
    const project = {
      ...createDefaultProject(),
      name: "Integration export",
      media: {
        ...createDefaultProject().media,
        fileName: "recording.webm",
        mimeType: "video/webm",
        duration: 5,
        width: 1280,
        height: 720,
        hasAudio: true
      },
      segments: [
        { id: "clip-1", start: 0.25, end: 2.25, speed: 1 },
        { id: "clip-2", start: 2.25, end: 4.75, speed: 1.5 }
      ],
      zoomKeyframes: [
        { id: "zoom-1", time: 0.75, duration: 1, x: 30, y: 45, scale: 1.8, easing: "ease" as const },
        { id: "zoom-2", time: 2.75, duration: 1.25, x: 70, y: 55, scale: 2.2, easing: "ease" as const }
      ],
      captions: [
        { id: "caption-1", start: 0.5, end: 1.5, text: "First caption" },
        { id: "caption-2", start: 3, end: 4, text: "Second caption" }
      ],
      exportSettings: {
        ...createDefaultProject().exportSettings,
        format: "mp4" as const,
        resolution: "720p" as const,
        fps: 30 as const,
        quality: "balanced" as const
      }
    };

    const createResponse = await request(server)
      .post("/api/render")
      .attach("media", inputPath, { filename: "recording.webm", contentType: "video/webm" })
      .field("project", JSON.stringify(project))
      .expect(202);

    const complete = await waitForRender(createResponse.body.jobId);
    expect(complete.progress).toBe(100);

    const downloadResponse = await request(server).get(`/api/render/${createResponse.body.jobId}/download`).expect(200);
    expect(downloadResponse.headers["content-disposition"]).toContain('filename="Integration export.mp4"');

    const job = jobs.get(createResponse.body.jobId);
    expect(job?.outputPath).toBeTruthy();
    expect(fs.existsSync(job!.outputPath)).toBe(true);

    const probe = probeOutput(job!.outputPath);
    const duration = Number(probe.format?.duration);
    const video = probe.streams?.find((stream) => stream.codec_type === "video");
    const audio = probe.streams?.find((stream) => stream.codec_type === "audio");

    expect(duration).toBeGreaterThan(3.5);
    expect(video).toMatchObject({ width: 1280, height: 720 });
    expect(audio).toBeTruthy();
  }, 90000);
});
