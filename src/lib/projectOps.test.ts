import { describe, expect, it } from "vitest";
import { createDefaultProject } from "./defaultProject";
import { Project } from "../types/project";
import {
  addCaption,
  addSegment,
  addZoomKeyframe,
  clearProjectRecording,
  setMediaDuration,
  splitSegment,
  updateCaption,
  updateExportSettings,
  updateSegment,
  updateStyle,
  updateZoomKeyframe
} from "./projectOps";

describe("projectOps", () => {
  it("creates and splits timeline segments", () => {
    const project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 10 } };
    const withSegment = addSegment(project, 0, 10);
    const split = splitSegment(withSegment, withSegment.segments[0].id, 4);

    expect(split.segments).toHaveLength(2);
    expect(split.segments[0]).toMatchObject({ start: 0, end: 4 });
    expect(split.segments[1]).toMatchObject({ start: 4, end: 10 });
  });

  it("clamps segment speed and bounds", () => {
    const project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 5 } };
    const withSegment = addSegment(project, -3, 99);
    const updated = updateSegment(withSegment, withSegment.segments[0].id, { speed: 20 });

    expect(updated.segments[0].start).toBe(0);
    expect(updated.segments[0].end).toBe(5);
    expect(updated.segments[0].speed).toBe(4);
  });

  it("prevents video segments from overlapping", () => {
    let project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 10 } };
    project = addSegment(project, 0, 4);
    project = addSegment(project, 4, 8);

    const expanded = updateSegment(project, project.segments[0].id, { end: 6 });
    const overlappedAdd = addSegment(expanded, 2, 5);

    expect(expanded.segments[0].end).toBe(4);
    expect(overlappedAdd.segments).toHaveLength(2);
  });

  it("ignores non-finite media duration metadata", () => {
    const project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 6 } };
    const updated = updateSegment(project, "missing", {});
    const nonFinite = setMediaDuration(updated, Infinity);

    expect(nonFinite.media.duration).toBe(6);
  });

  it("adds zooms, captions, styles, and export settings", () => {
    let project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 10 } };
    project = addZoomKeyframe(project, 2);
    project = addCaption(project, 3);
    project = updateStyle(project, { aspectRatio: "9:16", webcam: { enabled: true } });
    project = updateExportSettings(project, { fps: 60, quality: "high" });

    expect(project.zoomKeyframes[0].scale).toBe(1.8);
    expect(project.zoomKeyframes[0].duration).toBe(2.5);
    expect(project.captions[0].text).toBe("New caption");
    expect(project.captions[0].fontSize).toBe(46);
    expect(project.style.aspectRatio).toBe("9:16");
    expect(project.style.webcam.enabled).toBe(true);
    expect(project.exportSettings).toMatchObject({ fps: 60, quality: "high" });
  });

  it("inherits settings from previous zooms and captions", () => {
    let project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 12 } };
    project = addZoomKeyframe(project, 1);
    project = updateZoomKeyframe(project, project.zoomKeyframes[0].id, { duration: 1.5, scale: 2.4 });
    project = addZoomKeyframe(project, 5);

    expect(project.zoomKeyframes[1]).toMatchObject({ duration: 1.5, scale: 2.4 });

    project = addCaption(project, 0);
    project = updateCaption(project, project.captions[0].id, { fontSize: 64 });
    project = addCaption(project, 4);

    expect(project.captions[1].fontSize).toBe(64);
  });

  it("clamps zoom ranges and keeps valid focus coordinates", () => {
    const project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 10 } };
    const withZoom = addZoomKeyframe(project, 9);
    const zoom = withZoom.zoomKeyframes[0];
    const updated = updateZoomKeyframe(withZoom, zoom.id, { duration: 20, x: 0, y: 100, scale: 9 });

    expect(updated.zoomKeyframes[0]).toMatchObject({
      time: 9,
      duration: 1,
      x: 0,
      y: 100,
      scale: 3
    });
  });

  it("prevents zoom ranges from overlapping", () => {
    let project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 10 } };
    project = addZoomKeyframe(project, 1);
    project = addZoomKeyframe(project, 2);

    expect(project.zoomKeyframes).toHaveLength(2);
    expect(project.zoomKeyframes[1].time).toBeGreaterThanOrEqual(project.zoomKeyframes[0].time + project.zoomKeyframes[0].duration);

    const expanded = updateZoomKeyframe(project, project.zoomKeyframes[0].id, { duration: 8 });

    expect(expanded.zoomKeyframes[0].time + expanded.zoomKeyframes[0].duration).toBeLessThanOrEqual(
      expanded.zoomKeyframes[1].time
    );
  });

  it("prevents caption ranges from overlapping", () => {
    let project = { ...createDefaultProject(), media: { ...createDefaultProject().media, duration: 6 } };
    project = addCaption(project, 0);
    project = addCaption(project, 1);

    expect(project.captions).toHaveLength(2);
    expect(project.captions[1].start).toBeGreaterThanOrEqual(project.captions[0].end);

    const expanded = updateCaption(project, project.captions[0].id, { end: 5 });

    expect(expanded.captions[0].end).toBeLessThanOrEqual(expanded.captions[1].start);
  });

  it("clears recording-specific project data", () => {
    let project: Project = {
      ...createDefaultProject(),
      media: { ...createDefaultProject().media, blobId: "blob_1", duration: 10 },
      assets: {
        screenVideo: {
          role: "screenVideo",
          blobId: "blob_1",
          fileName: "screen.webm",
          mimeType: "video/webm",
          duration: 10,
          width: 1920,
          height: 1080,
          startOffset: 0,
          hasAudio: true
        },
        cameraVideo: {
          role: "cameraVideo",
          blobId: "blob_2",
          fileName: "camera.webm",
          mimeType: "video/webm",
          duration: 10,
          width: 1280,
          height: 720,
          startOffset: 0
        }
      }
    };
    project = addSegment(project, 0, 10);
    project = addZoomKeyframe(project, 2);
    project = addCaption(project, 3);

    const cleared = clearProjectRecording(project);

    expect(cleared.media.blobId).toBeNull();
    expect(cleared.media.duration).toBe(0);
    expect(cleared.assets).toEqual({});
    expect(cleared.segments).toHaveLength(0);
    expect(cleared.zoomKeyframes).toHaveLength(0);
    expect(cleared.captions).toHaveLength(0);
    expect(cleared.style).toEqual(project.style);
  });
});
