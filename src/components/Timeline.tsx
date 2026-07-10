import { Pause, Play, Scissors, Trash2 } from "lucide-react";
import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { useEditorStore } from "../store/editorStore";
import { CaptionCue, Segment, ZoomKeyframe } from "../types/project";
import { IconButton } from "./IconButton";

const pct = (value: number, duration: number) => `${duration ? (value / duration) * 100 : 0}%`;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const tickSteps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

const tickStepForDuration = (duration: number) => tickSteps.find((step) => duration / step <= 8) ?? tickSteps[tickSteps.length - 1];

const formatTick = (seconds: number) => {
  if (seconds < 60) return `${Number(seconds.toFixed(seconds < 1 ? 2 : seconds < 10 ? 1 : 0))}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
};

const timelineActionButtonClass =
  "h-9 rounded-md border border-line bg-rail px-3 text-xs text-mist transition hover:border-mist/35 hover:bg-line";

export const Timeline = () => {
  const {
    project,
    currentTime,
    isPlaying,
    selectedSegmentId,
    selectedZoomId,
    selectedCaptionId,
    setCurrentTime,
    setPlaying,
    addSegment,
    addZoom,
    addCaption,
    beginTimelineEdit,
    endTimelineEdit,
    updateSegment,
    updateZoom,
    updateCaption,
    deleteSegment,
    deleteZoom,
    deleteCaption,
    splitSegment,
    selectSegment,
    selectZoom,
    selectCaption
  } = useEditorStore();
  const duration = project.media.duration;
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const tickStep = duration ? tickStepForDuration(duration) : 1;
  const majorTicks = useMemo(() => {
    if (!duration) return [];
    const ticks = Array.from({ length: Math.floor(duration / tickStep) + 1 }, (_, index) => Number((index * tickStep).toFixed(3)));
    if (ticks[ticks.length - 1] !== duration) ticks.push(duration);
    return ticks;
  }, [duration, tickStep]);
  const labeledMajorTicks = useMemo(() => {
    if (!duration) return [];
    const minLabelGapSeconds = Math.max(tickStep * 0.65, duration * 0.12);
    return majorTicks.filter((tick) => tick === 0 || Math.abs(tick - duration) < 0.001 || duration - tick >= minLabelGapSeconds);
  }, [duration, majorTicks, tickStep]);
  const minorTicks = useMemo(() => {
    if (!duration) return [];
    const minorStep = tickStep / 4;
    return Array.from({ length: Math.floor(duration / minorStep) + 1 }, (_, index) => Number((index * minorStep).toFixed(3))).filter(
      (tick) => tick > 0 && tick < duration && Math.abs(tick / tickStep - Math.round(tick / tickStep)) > 0.001
    );
  }, [duration, tickStep]);
  const selectedDelete = selectedSegmentId
    ? { label: "Delete selected clip", run: () => deleteSegment(selectedSegmentId) }
    : selectedZoomId
      ? { label: "Delete selected zoom", run: () => deleteZoom(selectedZoomId) }
      : selectedCaptionId
        ? { label: "Delete selected caption", run: () => deleteCaption(selectedCaptionId) }
        : null;

  const timeFromClientX = (clientX: number) => {
    const rect = timelineRef.current?.getBoundingClientRect();
    if (!rect || !duration) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const scrubToClientX = (clientX: number) => {
    if (!duration) return;
    setPlaying(false);
    setCurrentTime(timeFromClientX(clientX));
  };

  const beginScrub = (event: ReactPointerEvent<HTMLElement>) => {
    if (!duration) return;
    event.preventDefault();
    event.stopPropagation();
    selectZoom(null);
    scrubToClientX(event.clientX);
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);

    const handleMove = (moveEvent: PointerEvent) => scrubToClientX(moveEvent.clientX);
    const handleUp = () => {
      target.removeEventListener("pointermove", handleMove);
      target.removeEventListener("pointerup", handleUp);
      target.removeEventListener("pointercancel", handleUp);
    };

    target.addEventListener("pointermove", handleMove);
    target.addEventListener("pointerup", handleUp);
    target.addEventListener("pointercancel", handleUp);
  };

  const addZoomFromTrack = (clientX: number) => {
    if (!duration) return;
    const time = timeFromClientX(clientX);
    setCurrentTime(time);
    addZoom(time);
  };

  const addCaptionFromTrack = (clientX: number) => {
    if (!duration) return;
    const time = timeFromClientX(clientX);
    setCurrentTime(time);
    addCaption(time);
  };

  const captionLabel = (caption: CaptionCue) => caption.text.trim() || "New caption";

  const beginRangeMove = ({
    start,
    end,
    minDuration,
    select,
    update
  }: {
    start: number;
    end: number;
    minDuration: number;
    select: () => void;
    update: (nextStart: number, nextEnd: number) => void;
  }) => (event: ReactPointerEvent<HTMLElement>) => {
    if (!duration) return;
    event.preventDefault();
    event.stopPropagation();
    select();
    beginTimelineEdit();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const startPointerTime = timeFromClientX(event.clientX);
    const rangeDuration = Math.max(minDuration, end - start);

    const updateFromPointer = (clientX: number) => {
      const delta = timeFromClientX(clientX) - startPointerTime;
      const nextStart = clamp(start + delta, 0, Math.max(0, duration - rangeDuration));
      const nextEnd = nextStart + rangeDuration;
      update(nextStart, nextEnd);
      setCurrentTime(nextStart);
    };

    const handleMove = (moveEvent: PointerEvent) => updateFromPointer(moveEvent.clientX);
    const handleUp = () => {
      endTimelineEdit();
      target.removeEventListener("pointermove", handleMove);
      target.removeEventListener("pointerup", handleUp);
      target.removeEventListener("pointercancel", handleUp);
    };

    target.addEventListener("pointermove", handleMove);
    target.addEventListener("pointerup", handleUp);
    target.addEventListener("pointercancel", handleUp);
  };

  const beginRangeResize = ({
    start,
    end,
    edge,
    minDuration,
    select,
    update
  }: {
    start: number;
    end: number;
    edge: "start" | "end";
    minDuration: number;
    select: () => void;
    update: (nextStart: number, nextEnd: number) => void;
  }) => (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    select();
    beginTimelineEdit();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);

    const updateFromPointer = (clientX: number) => {
      const pointerTime = timeFromClientX(clientX);
      if (edge === "start") {
        const nextStart = clamp(pointerTime, 0, end - minDuration);
        update(nextStart, end);
        setCurrentTime(nextStart);
        return;
      }
      const nextEnd = clamp(pointerTime, start + minDuration, duration);
      update(start, nextEnd);
      setCurrentTime(nextEnd);
    };

    const handleMove = (moveEvent: PointerEvent) => updateFromPointer(moveEvent.clientX);
    const handleUp = () => {
      endTimelineEdit();
      target.removeEventListener("pointermove", handleMove);
      target.removeEventListener("pointerup", handleUp);
      target.removeEventListener("pointercancel", handleUp);
    };

    target.addEventListener("pointermove", handleMove);
    target.addEventListener("pointerup", handleUp);
    target.addEventListener("pointercancel", handleUp);
  };

  const moveSegment = (segment: Segment) =>
    beginRangeMove({
      start: segment.start,
      end: segment.end,
      minDuration: 0.1,
      select: () => selectSegment(segment.id),
      update: (start, end) => updateSegment(segment.id, { start, end })
    });

  const resizeSegment = (segment: Segment, edge: "start" | "end") =>
    beginRangeResize({
      start: segment.start,
      end: segment.end,
      edge,
      minDuration: 0.1,
      select: () => selectSegment(segment.id),
      update: (start, end) => updateSegment(segment.id, { start, end })
    });

  const moveZoom = (zoom: ZoomKeyframe) =>
    beginRangeMove({
      start: zoom.time,
      end: zoom.time + zoom.duration,
      minDuration: 0.5,
      select: () => selectZoom(zoom.id),
      update: (start, end) => updateZoom(zoom.id, { time: start, duration: end - start })
    });

  const resizeZoom = (zoom: ZoomKeyframe, edge: "start" | "end") =>
    beginRangeResize({
      start: zoom.time,
      end: zoom.time + zoom.duration,
      edge,
      minDuration: 0.5,
      select: () => selectZoom(zoom.id),
      update: (start, end) => updateZoom(zoom.id, { time: start, duration: end - start })
    });

  const moveCaption = (caption: CaptionCue) =>
    beginRangeMove({
      start: caption.start,
      end: caption.end,
      minDuration: 0.1,
      select: () => selectCaption(caption.id),
      update: (start, end) => updateCaption(caption.id, { start, end })
    });

  const resizeCaption = (caption: CaptionCue, edge: "start" | "end") =>
    beginRangeResize({
      start: caption.start,
      end: caption.end,
      edge,
      minDuration: 0.1,
      select: () => selectCaption(caption.id),
      update: (start, end) => updateCaption(caption.id, { start, end })
    });

  return (
    <section className="h-64 border-t border-line bg-panel p-3">
      <div className="mb-2 flex h-9 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {duration > 0 && (
            <IconButton
              id="timeline-play-toggle"
              label={isPlaying ? "Pause preview" : "Play preview"}
              onClick={() => setPlaying(!isPlaying)}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
            </IconButton>
          )}
          {duration > 0 && (
            <div className="flex items-center gap-2">
              <button
                className={timelineActionButtonClass}
                onClick={() => addSegment(currentTime, Math.min(duration, currentTime + 3))}
                title="Add a non-overlapping video clip from the current playhead."
              >
                + Clip
              </button>
              <button
                id="timeline-add-zoom"
                className={timelineActionButtonClass}
                onClick={() => addZoom(currentTime)}
                title="Add a zoom block at the current playhead."
              >
                + Zoom
              </button>
              <button
                id="timeline-add-caption"
                className={timelineActionButtonClass}
                onClick={() => addCaption(currentTime)}
                title="Add a caption range at the current playhead."
              >
                + Caption
              </button>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {duration > 0 && (
            <span className="rounded-md border border-line bg-ink px-2 py-1 text-right text-xs text-mist/60">
              {currentTime.toFixed(2)}s
            </span>
          )}
          {selectedSegmentId && (
            <IconButton label="Split selected clip" onClick={() => splitSegment(selectedSegmentId, currentTime)}>
              <Scissors size={15} />
            </IconButton>
          )}
          {selectedDelete && (
            <IconButton label={selectedDelete.label} onClick={() => selectedDelete.run()}>
              <Trash2 size={15} />
            </IconButton>
          )}
        </div>
      </div>

      <div className="relative grid h-44 grid-cols-[88px_1fr] gap-3 rounded-md border border-line bg-ink p-3">
        <div className="grid gap-2 text-[11px] font-medium uppercase tracking-[0.08em] text-mist/45">
          <span className="grid h-8 content-center">Time</span>
          <span className="grid h-8 content-center">Video</span>
          <span className="grid h-8 content-center">Zooms</span>
          <span className="grid h-8 content-center">Captions</span>
        </div>
        <div
          ref={timelineRef}
          className="relative grid gap-2"
        >
          <span
            className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-accent"
            style={{ left: pct(currentTime, duration) }}
            title="Playhead"
          />
          <div
            className="relative h-8 cursor-col-resize rounded bg-rail/55"
            title="Drag the time ruler to move the playhead."
            onPointerDown={beginScrub}
          >
            {minorTicks.map((tick) => (
              <span
                key={`minor-${tick}`}
                className="absolute bottom-1 h-2 w-px bg-mist/20"
                style={{ left: pct(tick, duration) }}
              />
            ))}
            {majorTicks.map((tick) => {
              const isLastTick = Math.abs(tick - duration) < 0.001;
              const showLabel = labeledMajorTicks.includes(tick);
              return (
                <span
                  key={`major-${tick}`}
                  className="absolute bottom-1 top-1 w-px bg-mist/45"
                  style={{ left: pct(tick, duration) }}
                >
                  {showLabel && (
                    <span
                      className="absolute top-0 whitespace-nowrap text-[10px] font-medium text-mist/50"
                      style={isLastTick ? { right: 4 } : { left: 4 }}
                    >
                      {formatTick(tick)}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
          <div className="relative h-8 rounded bg-rail" title="Video segments kept in the export">
            {project.segments.map((segment) => (
              <button
                key={segment.id}
                className={`absolute top-1 h-6 rounded px-2 text-left text-[11px] text-white shadow-sm transition ${
                  selectedSegmentId === segment.id ? "bg-accent" : "bg-mint/70 hover:bg-mint"
                }`}
                style={{
                  left: pct(segment.start, duration),
                  width: pct(segment.end - segment.start, duration)
                }}
                onPointerDown={moveSegment(segment)}
                onClick={(event) => {
                  event.stopPropagation();
                  selectSegment(segment.id);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  deleteSegment(segment.id);
                }}
                title={`Clip ${segment.start.toFixed(1)}-${segment.end.toFixed(1)}s. Drag to move, drag edges to trim, right-click to delete.`}
              >
                {segment.speed}x
                <span
                  className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l bg-white/25"
                  aria-label="Trim clip start"
                  onPointerDown={resizeSegment(segment, "start")}
                />
                <span
                  className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r bg-white/25"
                  aria-label="Trim clip end"
                  onPointerDown={resizeSegment(segment, "end")}
                />
              </button>
            ))}
          </div>
          <div
            className="relative h-8 rounded bg-rail/70"
            title="Click to add a zoom. Drag block edges to adjust duration. Right-click a zoom to remove it."
            onClick={(event) => addZoomFromTrack(event.clientX)}
          >
            {project.zoomKeyframes.map((zoom) => (
              <button
                key={zoom.id}
                className={`absolute top-1 h-6 min-w-8 rounded px-2 text-left text-[10px] font-semibold leading-6 text-white shadow-sm transition ${
                  selectedZoomId === zoom.id ? "bg-purple-500 ring-1 ring-white/70" : "bg-purple-500/75 hover:bg-purple-500"
                } ${zoom.disabled ? "opacity-35" : ""}
                `}
                style={{
                  left: pct(zoom.time, duration),
                  width: pct(zoom.duration, duration)
                }}
                onPointerDown={moveZoom(zoom)}
                onClick={(event) => {
                  event.stopPropagation();
                  selectZoom(zoom.id);
                  setCurrentTime(zoom.time);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  deleteZoom(zoom.id);
                }}
                title={`${zoom.disabled ? "Disabled" : "Zoom"} ${zoom.scale}x for ${zoom.duration.toFixed(1)}s. Right-click to remove.`}
              >
                {zoom.scale}x
                <span
                  className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l bg-white/25"
                  aria-label="Resize zoom start"
                  onPointerDown={resizeZoom(zoom, "start")}
                />
                <span
                  className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r bg-white/25"
                  aria-label="Resize zoom end"
                  onPointerDown={resizeZoom(zoom, "end")}
                />
              </button>
            ))}
          </div>
          <div
            className="relative h-8 cursor-pointer rounded bg-rail/70"
            title="Click to add a caption. Drag block edges to adjust duration. Right-click a caption to remove it."
            onClick={(event) => addCaptionFromTrack(event.clientX)}
          >
            {project.captions.map((caption) => (
              <button
                key={caption.id}
                className={`absolute top-1 h-6 min-w-8 rounded px-2 text-left text-[10px] font-semibold leading-6 shadow-sm transition ${
                  selectedCaptionId === caption.id ? "bg-accent text-white ring-1 ring-white/70" : "bg-white/70 text-ink hover:bg-white"
                }`}
                style={{
                  left: pct(caption.start, duration),
                  width: pct(caption.end - caption.start, duration)
                }}
                onPointerDown={moveCaption(caption)}
                onClick={(event) => {
                  event.stopPropagation();
                  selectCaption(caption.id);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  deleteCaption(caption.id);
                }}
                title={`${captionLabel(caption)}. Drag to move, drag edges to resize, right-click to delete.`}
              >
                <span className="block truncate">{captionLabel(caption)}</span>
                <span
                  className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l bg-black/20"
                  aria-label="Resize caption start"
                  onPointerDown={resizeCaption(caption, "start")}
                />
                <span
                  className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r bg-black/20"
                  aria-label="Resize caption end"
                  onPointerDown={resizeCaption(caption, "end")}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

    </section>
  );
};
