import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDefaultProject } from "../src/lib/defaultProject";
import { buildFfmpegArgs, writeSubtitleFile } from "./render";

describe("render helpers", () => {
  it("builds mp4 ffmpeg args with sizing and captions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      captions: [{ id: "cap", start: 0, end: 2, text: "Hello" }]
    };

    const args = buildFfmpegArgs("/tmp/in.webm", "/tmp/out.mp4", project, dir);

    expect(args).toContain("-filter_complex");
    expect(args.join(" ")).toContain("subtitles=");
    expect(args).toContain("libx264");
    expect(args.at(-1)).toBe("/tmp/out.mp4");
  });

  it("includes timeline segment filters", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      media: { ...createDefaultProject().media, duration: 10, hasAudio: true },
      segments: [
        { id: "a", start: 0, end: 4, speed: 1 },
        { id: "b", start: 6, end: 10, speed: 2 }
      ]
    };

    const args = buildFfmpegArgs("/tmp/in.webm", "/tmp/out.mp4", project, dir).join(" ");

    expect(args).toContain("trim=start=0:end=4");
    expect(args).toContain("trim=start=6:end=10");
    expect(args).toContain("atempo=2.000");
    expect(args).toContain("concat=n=2:v=1:a=1");
  });

  it("writes subtitle files when captions exist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      captions: [{ id: "cap", start: 1, end: 2, text: "Line one\nLine two" }]
    };

    const subtitlePath = writeSubtitleFile(project, dir);

    expect(subtitlePath).toBeTruthy();
    expect(fs.readFileSync(subtitlePath!, "utf8")).toContain("Line one\\NLine two");
  });
});
