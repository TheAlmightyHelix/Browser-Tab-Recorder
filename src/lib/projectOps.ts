import { CaptionCue, ExportSettings, Project, ProjectStylePatch, Segment, ZoomKeyframe } from "../types/project";
import { createId } from "./defaultProject";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const MIN_SEGMENT_DURATION = 0.1;
const MIN_ZOOM_DURATION = 0.5;
export const DEFAULT_CAPTION_FONT_SIZE = 46;
export const MIN_CAPTION_FONT_SIZE = 24;
export const MAX_CAPTION_FONT_SIZE = 96;
const finiteOr = (value: unknown, fallback: number) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export const normalizeCaptionFontSize = (value: unknown) =>
  clamp(finiteOr(value, DEFAULT_CAPTION_FONT_SIZE), MIN_CAPTION_FONT_SIZE, MAX_CAPTION_FONT_SIZE);

interface TimelineRange {
  id: string;
  start: number;
  end: number;
}

const findAvailableRange = (
  ranges: TimelineRange[],
  requestedStart: number,
  requestedEnd: number,
  duration: number,
  minDuration: number
) => {
  if (duration < minDuration) return null;
  const sorted = ranges
    .map((range) => ({
      ...range,
      start: clamp(range.start, 0, duration),
      end: clamp(range.end, 0, duration)
    }))
    .filter((range) => range.end - range.start >= minDuration)
    .sort((a, b) => a.start - b.start);

  const gaps: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  sorted.forEach((range) => {
    if (range.start - cursor >= minDuration) gaps.push({ start: cursor, end: range.start });
    cursor = Math.max(cursor, range.end);
  });
  if (duration - cursor >= minDuration) gaps.push({ start: cursor, end: duration });

  const start = clamp(finiteOr(requestedStart, 0), 0, duration);
  const end = clamp(finiteOr(requestedEnd, start + minDuration), start + minDuration, duration);
  const intersectingGap =
    gaps.find((gap) => start >= gap.start && start <= gap.end - minDuration) ??
    gaps.find((gap) => end > gap.start && start < gap.end);

  if (!intersectingGap) return null;
  const nextStart = clamp(start, intersectingGap.start, intersectingGap.end - minDuration);
  const nextEnd = clamp(end, nextStart + minDuration, intersectingGap.end);
  return { start: nextStart, end: nextEnd };
};

const withoutOverlaps = <T extends TimelineRange>(ranges: T[], duration: number, minDuration: number) => {
  let cursor = 0;
  return [...ranges]
    .sort((a, b) => a.start - b.start)
    .flatMap((range) => {
      const start = clamp(Math.max(range.start, cursor), 0, duration);
      const end = clamp(Math.max(range.end, start + minDuration), start + minDuration, duration);
      if (end - start < minDuration) return [];
      cursor = end;
      return [{ ...range, start, end }];
    });
};

const closestPreviousByStart = <T extends { start: number }>(items: T[], start: number) => {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  const previous = sorted.filter((item) => item.start <= start);
  return previous[previous.length - 1] ?? sorted[sorted.length - 1];
};

const closestPreviousZoom = (zooms: ZoomKeyframe[], start: number) =>
  closestPreviousByStart(
    zooms.map((zoom) => ({ ...zoom, start: zoom.time })),
    start
  );

export const touch = (project: Project): Project => ({
  ...project,
  updatedAt: new Date().toISOString()
});

export const migrateProjectAssets = (project: Project): Project => {
  const assets = project.assets ?? {};
  const style = {
    ...project.style,
    cameraOverlay: project.style.cameraOverlay ?? {
      corner: project.style.webcam?.corner ?? "bottom-right",
      size: project.style.webcam?.size ?? 22,
      borderRadius: 999,
      shadow: 22
    }
  };
  if (assets.screenVideo || !project.media.blobId) return { ...project, assets, style };

  return {
    ...project,
    style,
    assets: {
      ...assets,
      screenVideo: {
        role: "screenVideo",
        blobId: project.media.blobId,
        fileName: project.media.fileName,
        mimeType: project.media.mimeType,
        duration: project.media.duration,
        width: project.media.width,
        height: project.media.height,
        startOffset: 0,
        hasAudio: project.media.hasAudio
      }
    }
  };
};

export const normalizeSegment = (segment: Segment, duration: number): Segment => {
  const start = clamp(Number(segment.start) || 0, 0, duration);
  const end = clamp(Number(segment.end) || 0, start + MIN_SEGMENT_DURATION, duration || start + MIN_SEGMENT_DURATION);
  return {
    ...segment,
    start,
    end,
    speed: clamp(Number(segment.speed) || 1, 0.25, 4)
  };
};

export const normalizeZoomKeyframe = (zoom: ZoomKeyframe, duration: number): ZoomKeyframe => {
  const time = clamp(finiteOr(zoom.time, 0), 0, duration);
  const fallbackDuration = Math.min(2.5, Math.max(MIN_ZOOM_DURATION, duration - time || 2.5));
  const maxDuration = Math.max(MIN_ZOOM_DURATION, duration - time || fallbackDuration);
  return {
    ...zoom,
    time,
    duration: clamp(finiteOr(zoom.duration, fallbackDuration), MIN_ZOOM_DURATION, maxDuration),
    x: clamp(finiteOr(zoom.x, 50), 0, 100),
    y: clamp(finiteOr(zoom.y, 50), 0, 100),
    scale: clamp(finiteOr(zoom.scale, 1.8), 1, 3)
  };
};

export const setMediaDuration = (project: Project, duration: number): Project => {
  const normalizedDuration = Number.isFinite(duration) ? Math.max(0, duration) : project.media.duration;
  const normalizedSegments =
    project.segments.length > 0
      ? withoutOverlaps(
          project.segments.map((segment) => normalizeSegment(segment, normalizedDuration)),
          normalizedDuration,
          MIN_SEGMENT_DURATION
        )
      : normalizedDuration > 0
        ? [{ id: createId("segment"), start: 0, end: normalizedDuration, speed: 1 }]
        : [];
  const normalizedZooms = withoutOverlaps(
    project.zoomKeyframes
      .map((zoom) => normalizeZoomKeyframe(zoom, normalizedDuration))
      .map((zoom) => ({ ...zoom, start: zoom.time, end: zoom.time + zoom.duration })),
    normalizedDuration,
    MIN_ZOOM_DURATION
  ).map(({ start, end, ...zoom }) => ({ ...zoom, time: start, duration: end - start }));

  return touch({
    ...project,
    media: { ...project.media, duration: normalizedDuration },
    assets: {
      ...(project.assets ?? {}),
      ...(project.assets?.screenVideo
        ? {
            screenVideo: {
              ...project.assets.screenVideo,
              duration: normalizedDuration
            }
          }
        : {})
    },
    segments: normalizedSegments,
    zoomKeyframes: normalizedZooms
  });
};

export const addSegment = (project: Project, start: number, end: number): Project => {
  const available = findAvailableRange(project.segments, start, end, project.media.duration, MIN_SEGMENT_DURATION);
  if (!available) return project;
  return touch({
    ...project,
    segments: [
      ...project.segments,
      normalizeSegment({ id: createId("segment"), start: available.start, end: available.end, speed: 1 }, project.media.duration)
    ].sort((a, b) => a.start - b.start)
  });
};

export const updateSegment = (project: Project, id: string, patch: Partial<Segment>): Project => {
  const segment = project.segments.find((item) => item.id === id);
  if (!segment) return project;
  const desired = normalizeSegment({ ...segment, ...patch }, project.media.duration);
  const available = findAvailableRange(
    project.segments.filter((item) => item.id !== id),
    desired.start,
    desired.end,
    project.media.duration,
    MIN_SEGMENT_DURATION
  );
  if (!available) return project;
  return touch({
    ...project,
    segments: project.segments
      .map((item) => (item.id === id ? { ...desired, start: available.start, end: available.end } : item))
      .sort((a, b) => a.start - b.start)
  });
};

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

export const addZoomKeyframe = (project: Project, time: number): Project => {
  const start = clamp(time, 0, project.media.duration || time);
  const previousZoom = closestPreviousZoom(project.zoomKeyframes, start);
  const preferredDuration = clamp(
    finiteOr(previousZoom?.duration, 2.5),
    MIN_ZOOM_DURATION,
    Math.max(MIN_ZOOM_DURATION, project.media.duration || 2.5)
  );
  const preferredScale = clamp(finiteOr(previousZoom?.scale, 1.8), 1, 3);
  const available = findAvailableRange(
    project.zoomKeyframes.map((zoom) => ({ id: zoom.id, start: zoom.time, end: zoom.time + zoom.duration })),
    start,
    start + preferredDuration,
    project.media.duration,
    MIN_ZOOM_DURATION
  );
  if (!available) return project;
  return touch({
    ...project,
    zoomKeyframes: [
      ...project.zoomKeyframes,
      {
        id: createId("zoom"),
        time: available.start,
        duration: available.end - available.start,
        x: 50,
        y: 50,
        scale: preferredScale,
        easing: previousZoom?.easing ?? ("ease" as const)
      }
    ].sort((a, b) => a.time - b.time)
  });
};

export const updateZoomKeyframe = (project: Project, id: string, patch: Partial<ZoomKeyframe>): Project => {
  const zoom = project.zoomKeyframes.find((item) => item.id === id);
  if (!zoom) return project;
  const desired = normalizeZoomKeyframe({ ...zoom, ...patch }, project.media.duration);
  const available = findAvailableRange(
    project.zoomKeyframes
      .filter((item) => item.id !== id)
      .map((item) => ({ id: item.id, start: item.time, end: item.time + item.duration })),
    desired.time,
    desired.time + desired.duration,
    project.media.duration,
    MIN_ZOOM_DURATION
  );
  if (!available) return project;
  return touch({
    ...project,
    zoomKeyframes: project.zoomKeyframes
      .map((item) =>
        item.id === id
          ? { ...desired, time: available.start, duration: available.end - available.start }
          : item
      )
      .sort((a, b) => a.time - b.time)
  });
};

export const deleteZoomKeyframe = (project: Project, id: string): Project =>
  touch({
    ...project,
    zoomKeyframes: project.zoomKeyframes.filter((zoom) => zoom.id !== id)
  });

export const addCaption = (project: Project, at = 0): Project => {
  const start = clamp(at, 0, project.media.duration || at);
  const previousCaption = closestPreviousByStart(project.captions, start);
  const available = findAvailableRange(project.captions, start, start + 2.5, project.media.duration, MIN_SEGMENT_DURATION);
  if (!available) return project;
  return touch({
    ...project,
    captions: [
      ...project.captions,
      {
        id: createId("caption"),
        start: available.start,
        end: available.end,
        text: "New caption",
        fontSize: normalizeCaptionFontSize(previousCaption?.fontSize)
      }
    ].sort((a, b) => a.start - b.start)
  });
};

export const updateCaption = (project: Project, id: string, patch: Partial<CaptionCue>): Project => {
  const caption = project.captions.find((item) => item.id === id);
  if (!caption) return project;
  const requestedStart = patch.start ?? caption.start;
  const requestedEnd = patch.end ?? caption.end;
  const desiredStart = clamp(requestedStart, 0, project.media.duration || caption.start);
  const desired = {
    ...caption,
    ...patch,
    start: desiredStart,
    end: clamp(requestedEnd, desiredStart + MIN_SEGMENT_DURATION, project.media.duration || requestedEnd || caption.end),
    fontSize: patch.fontSize === undefined ? caption.fontSize : normalizeCaptionFontSize(patch.fontSize)
  };
  const available = findAvailableRange(
    project.captions.filter((item) => item.id !== id),
    desired.start,
    desired.end,
    project.media.duration,
    MIN_SEGMENT_DURATION
  );
  if (!available) return project;
  return touch({
    ...project,
    captions: project.captions
      .map((item) => (item.id === id ? { ...desired, start: available.start, end: available.end } : item))
      .sort((a, b) => a.start - b.start)
  });
};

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
      cameraOverlay: {
        ...(project.style.cameraOverlay ?? {
          corner: project.style.webcam.corner,
          size: project.style.webcam.size,
          borderRadius: 999,
          shadow: 22
        }),
        ...patch.cameraOverlay
      },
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
    assets: {},
    segments: [],
    zoomKeyframes: [],
    captions: []
  });
