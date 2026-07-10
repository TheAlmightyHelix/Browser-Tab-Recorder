import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { createDefaultProject } from "../src/lib/defaultProject";
import { buildFfmpegArgs, buildRenderSlices, buildZoomCropFilter, ffmpegHasFilter, writeSubtitleFile } from "./render";

describe("render helpers", () => {
  it("builds mp4 ffmpeg args with sizing and captions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      captions: [{ id: "cap", start: 0, end: 2, text: "Hello" }]
    };

    const args = buildFfmpegArgs("/tmp/in.webm", "/tmp/out.mp4", project, dir);
    const joined = args.join(" ");

    expect(args).toContain("-filter_complex");
    if (ffmpegHasFilter("subtitles")) {
      expect(joined).toContain("subtitles=filename=");
    } else {
      expect(args).toContain("-map");
      expect(args).toContain("1:0");
      expect(args).toContain("mov_text");
    }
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

  it("splits export slices around zoom ranges", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      media: { ...createDefaultProject().media, duration: 10 },
      zoomKeyframes: [{ id: "zoom", time: 2, duration: 3, x: 25, y: 60, scale: 2, easing: "ease" as const }]
    };

    const filter = buildZoomCropFilter(project.zoomKeyframes[0]);
    const portraitFilter = buildZoomCropFilter(project.zoomKeyframes[0], "9:16");
    const slices = buildRenderSlices(project);
    const interpolatedSlices = buildRenderSlices(project, null, 30);
    const args = buildFfmpegArgs("/tmp/in.webm", "/tmp/out.mp4", project, dir).join(" ");

    expect(slices).toMatchObject([
      { start: 0, end: 2, zoom: null },
      { start: 2, end: 5, zoom: project.zoomKeyframes[0] },
      { start: 5, end: 10, zoom: null }
    ]);
    expect(interpolatedSlices.length).toBeGreaterThan(slices.length);
    expect(filter).toContain("crop=");
    expect(filter).toContain("1.777778");
    expect(portraitFilter).toContain("0.562500");
    expect(filter).toContain("0.250000");
    expect(filter).toContain("0.600000");
    expect(args).toContain("trim=start=0:end=2");
    expect(args).toContain("trim=start=2:end=2.033333");
    expect(args).toContain("trim=start=5:end=10");
    expect(args).toContain("crop=w='(if(gte(iw/ih\\,1.777778)\\,ih*1.777778\\,iw))/1.");
    expect(args).toContain("crop=w='(if(gte(iw/ih\\,1.777778)\\,ih*1.777778\\,iw))/2.000000'");
    expect(args).toContain("setsar=1");
    expect(args.match(/fps=30/g)!.length).toBeGreaterThan(1);
    expect(args.indexOf("setpts=N/(30*TB)")).toBeGreaterThan(args.indexOf("concat=n="));
    expect(args.indexOf("crop=")).toBeGreaterThan(-1);
    expect(args.indexOf("crop=")).toBeGreaterThan(args.indexOf("trim=start=2:end=2.033333"));
    expect(args).toMatch(/concat=n=\d+:v=1:a=0/);
  });

  it("writes subtitle files when captions exist", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const project = {
      ...createDefaultProject(),
      captions: [{ id: "cap", start: 1, end: 2, text: "Line one\nLine two", fontSize: 62 }]
    };

    const subtitlePath = writeSubtitleFile(project, dir);

    expect(subtitlePath).toBeTruthy();
    const subtitleText = fs.readFileSync(subtitlePath!, "utf8");
    expect(subtitleText).toContain("{\\fs62}Line one\\NLine two");
  });

  it("uses actual input streams instead of stale project audio metadata", () => {
    const ffmpeg = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
    if (ffmpeg.status !== 0) return;

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-test-"));
    const inputPath = path.join(dir, "video-only.mp4");
    const outputPath = path.join(dir, "out.mp4");
    const fixture = spawnSync(
      "ffmpeg",
      ["-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=1", "-pix_fmt", "yuv420p", inputPath],
      { encoding: "utf8" }
    );
    expect(fixture.status, fixture.stderr).toBe(0);

    const project = {
      ...createDefaultProject(),
      media: { ...createDefaultProject().media, duration: 4, hasAudio: true },
      zoomKeyframes: [{ id: "zoom", time: 0.2, duration: 0.5, x: 50, y: 50, scale: 2, easing: "ease" as const }]
    };

    const args = buildFfmpegArgs(inputPath, outputPath, project, dir).join(" ");

    expect(args).not.toContain("[0:a]");
    expect(args).not.toContain("[abase]");
    expect(args).not.toContain("-c:a");
    expect(args).toMatch(/concat=n=\d+:v=1:a=0/);
    expect(args).toContain("trim=start=0.7:end=1");
  });
});
