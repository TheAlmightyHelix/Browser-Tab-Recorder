import { CaptionCue, ExportSettings, Project, ProjectStylePatch, Segment, ZoomKeyframe } from "../types/project";
import { createId } from "./defaultProject";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const finiteOr = (value: unknown, fallback: number) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export const touch = (project: Project): Project => ({
  ...project,
  updatedAt: new Date().toISOString()
});

export const normalizeSegment = (segment: Segment, duration: number): Segment => {
  const start = clamp(Number(segment.start) || 0, 0, duration);
  const end = clamp(Number(segment.end) || 0, start + 0.1, duration || start + 0.1);
  return {
    ...segment,
    start,
    end,
    speed: clamp(Number(segment.speed) || 1, 0.25, 4)
  };
};

export const normalizeZoomKeyframe = (zoom: ZoomKeyframe, duration: number): ZoomKeyframe => {
  const time = clamp(finiteOr(zoom.time, 0), 0, duration);
  const fallbackDuration = Math.min(2.5, Math.max(0.5, duration - time || 2.5));
  const maxDuration = Math.max(0.5, duration - time || fallbackDuration);
  return {
    ...zoom,
    time,
    duration: clamp(finiteOr(zoom.duration, fallbackDuration), 0.5, maxDuration),
    x: clamp(finiteOr(zoom.x, 50), 0, 100),
    y: clamp(finiteOr(zoom.y, 50), 0, 100),
    scale: clamp(finiteOr(zoom.scale, 1.8), 1, 3)
  };
};

export const setMediaDuration = (project: Project, duration: number): Project => {
  const normalizedDuration = Number.isFinite(duration) ? Math.max(0, duration) : project.media.duration;
  return touch({
    ...project,
    media: { ...project.media, duration: normalizedDuration },
    segments:
      project.segments.length > 0
        ? project.segments.map((segment) => normalizeSegment(segment, normalizedDuration))
        : normalizedDuration > 0
        ? [{ id: createId("segment"), start: 0, end: normalizedDuration, speed: 1 }]
        : [],
    zoomKeyframes: project.zoomKeyframes.map((zoom) => normalizeZoomKeyframe(zoom, normalizedDuration))
  });
};

export const addSegment = (project: Project, start: number, end: number): Project =>
  touch({
    ...project,
    segments: [
      ...project.segments,
      normalizeSegment({ id: createId("segment"), start, end, speed: 1 }, project.media.duration)
    ].sort((a, b) => a.start - b.start)
  });

export const updateSegment = (project: Project, id: string, patch: Partial<Segment>): Project =>
  touch({
    ...project,
    segments: project.segments
      .map((segment) =>
        segment.id === id ? normalizeSegment({ ...segment, ...patch }, project.media.duration) : segment
      )
      .sort((a, b) => a.start - b.start)
  });

export const deleteSegment = (project: Project, id: string): Project =>
  touch({
    ...project,
    segments: project.segments.filter((segment) => segment.id !== id)
  });

export const splitSegment = (project: Project, id: string, time: number): Project => {
  const segment = project.segments.find((item) => item.id === id);
  if (!segment || time <= segment.start + 0.1 || time >= segment.end - 0.1) return project;

  return touch({
    ...project,
    segments: project.segments
      .flatMap((item) =>
        item.id === id
          ? [
              { ...item, end: time },
              { ...item, id: createId("segment"), start: time }
            ]
          : [item]
      )
      .sort((a, b) => a.start - b.start)
  });
};

export const addZoomKeyframe = (project: Project, time: number): Project =>
  touch({
    ...project,
    zoomKeyframes: [
      ...project.zoomKeyframes,
      {
        id: createId("zoom"),
        time: clamp(time, 0, project.media.duration || time),
        duration: Math.min(2.5, Math.max(0.5, (project.media.duration || time + 2.5) - time)),
        x: 50,
        y: 50,
        scale: 1.8,
        easing: "ease" as const
      }
    ].sort((a, b) => a.time - b.time)
  });

export const updateZoomKeyframe = (project: Project, id: string, patch: Partial<ZoomKeyframe>): Project =>
  touch({
    ...project,
    zoomKeyframes: project.zoomKeyframes
      .map((zoom) =>
        zoom.id === id
          ? normalizeZoomKeyframe({ ...zoom, ...patch }, project.media.duration)
          : zoom
      )
      .sort((a, b) => a.time - b.time)
  });

export const deleteZoomKeyframe = (project: Project, id: string): Project =>
  touch({
    ...project,
    zoomKeyframes: project.zoomKeyframes.filter((zoom) => zoom.id !== id)
  });

export const addCaption = (project: Project, at = 0): Project =>
  touch({
    ...project,
    captions: [
      ...project.captions,
      {
        id: createId("caption"),
        start: clamp(at, 0, project.media.duration || at),
        end: clamp(at + 2.5, 0.1, project.media.duration || at + 2.5),
        text: "New caption"
      }
    ].sort((a, b) => a.start - b.start)
  });

export const updateCaption = (project: Project, id: string, patch: Partial<CaptionCue>): Project =>
  touch({
    ...project,
    captions: project.captions
      .map((caption) =>
        caption.id === id
          ? {
              ...caption,
              ...patch,
              start: clamp(patch.start ?? caption.start, 0, project.media.duration || caption.start),
              end: clamp(
                patch.end ?? caption.end,
                (patch.start ?? caption.start) + 0.1,
                project.media.duration || patch.end || caption.end
              )
            }
          : caption
      )
      .sort((a, b) => a.start - b.start)
  });

export const deleteCaption = (project: Project, id: string): Project =>
  touch({
    ...project,
    captions: project.captions.filter((caption) => caption.id !== id)
  });

export const updateStyle = (project: Project, patch: ProjectStylePatch): Project =>
  touch({
    ...project,
    style: {
      ...project.style,
      ...patch,
      webcam: {
        ...project.style.webcam,
        ...patch.webcam
      }
    }
  });

export const updateExportSettings = (project: Project, patch: Partial<ExportSettings>): Project =>
  touch({
    ...project,
    exportSettings: {
      ...project.exportSettings,
      ...patch
    }
  });

export const clearProjectRecording = (project: Project): Project =>
  touch({
    ...project,
    media: {
      blobId: null,
      fileName: null,
      mimeType: null,
      duration: 0,
      width: project.media.width,
      height: project.media.height,
      hasAudio: false
    },
    segments: [],
    zoomKeyframes: [],
    captions: []
  });
