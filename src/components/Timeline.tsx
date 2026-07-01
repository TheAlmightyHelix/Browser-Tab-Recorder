import { Pause, Play, Scissors, Trash2 } from "lucide-react";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { useEditorStore } from "../store/editorStore";
import { ZoomKeyframe } from "../types/project";
import { IconButton } from "./IconButton";

const pct = (value: number, duration: number) => `${duration ? (value / duration) * 100 : 0}%`;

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
    updateSegment,
    updateZoom,
    deleteSegment,
    deleteZoom,
    splitSegment,
    selectSegment,
    selectZoom,
    selectCaption
  } = useEditorStore();
  const duration = project.media.duration;
  const timelineRef = useRef<HTMLDivElement | null>(null);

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

  const resizeZoom =
    (zoom: ZoomKeyframe, edge: "start" | "end") => (event: ReactPointerEvent<HTMLSpanElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);

      const updateFromPointer = (clientX: number) => {
        const pointerTime = timeFromClientX(clientX);
        const zoomEnd = zoom.time + zoom.duration;
        if (edge === "start") {
          const nextStart = Math.min(pointerTime, zoomEnd - 0.5);
          updateZoom(zoom.id, { time: nextStart, duration: zoomEnd - nextStart });
          setCurrentTime(nextStart);
          return;
        }
        const nextEnd = Math.max(pointerTime, zoom.time + 0.5);
        updateZoom(zoom.id, { duration: nextEnd - zoom.time });
        setCurrentTime(nextEnd);
      };

      const handleMove = (moveEvent: PointerEvent) => updateFromPointer(moveEvent.clientX);
      const handleUp = () => {
        target.removeEventListener("pointermove", handleMove);
        target.removeEventListener("pointerup", handleUp);
        target.removeEventListener("pointercancel", handleUp);
      };

      target.addEventListener("pointermove", handleMove);
      target.addEventListener("pointerup", handleUp);
      target.addEventListener("pointercancel", handleUp);
    };

  return (
    <section className="h-80 border-t border-line bg-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-mist">Timeline</h2>
          <p className="text-xs text-mist/45">{duration ? `${duration.toFixed(1)}s source` : "Record to start editing"}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="flex h-8 items-center gap-2 rounded-md border border-line bg-rail px-3 text-xs text-mist disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!duration}
            onClick={() => addSegment(currentTime, Math.min(duration, currentTime + 3))}
            title="Add a non-overlapping video clip from the current playhead."
          >
            Add clip
          </button>
          <IconButton
            label="Split selected segment"
            disabled={!selectedSegmentId}
            onClick={() => selectedSegmentId && splitSegment(selectedSegmentId, currentTime)}
          >
            <Scissors size={15} />
          </IconButton>
          <IconButton
            label="Delete selected segment"
            disabled={!selectedSegmentId}
            onClick={() => selectedSegmentId && deleteSegment(selectedSegmentId)}
          >
            <Trash2 size={15} />
          </IconButton>
          <IconButton
            label="Delete selected zoom"
            disabled={!selectedZoomId}
            onClick={() => selectedZoomId && deleteZoom(selectedZoomId)}
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
      </div>

      <div className="relative grid h-36 grid-cols-[88px_1fr] gap-3 rounded-md border border-line bg-ink p-3">
        <div className="grid gap-2 text-[11px] font-medium uppercase tracking-[0.08em] text-mist/45">
          <span className="grid h-8 content-center">Video</span>
          <span className="grid h-8 content-center">Zooms</span>
          <span className="grid h-4 content-center">Captions</span>
        </div>
        <div
          ref={timelineRef}
          className="relative grid cursor-col-resize gap-2"
          title="Click or drag to scrub the playhead."
          onPointerDown={beginScrub}
        >
          <button
            className="absolute bottom-0 top-0 z-20 w-px cursor-col-resize bg-accent"
            style={{ left: pct(currentTime, duration) }}
            title="Playhead"
            onPointerDown={beginScrub}
          />
          <div className="relative h-8 rounded bg-rail" title="Video segments kept in the export">
            {project.segments.map((segment) => (
              <button
                key={segment.id}
                className={`absolute top-1 h-6 rounded px-2 text-left text-[11px] text-white transition ${
                  selectedSegmentId === segment.id ? "bg-accent" : "bg-mint/70 hover:bg-mint"
                }`}
                style={{
                  left: pct(segment.start, duration),
                  width: pct(segment.end - segment.start, duration)
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => selectSegment(segment.id)}
              >
                {segment.speed}x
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
                onPointerDown={(event) => event.stopPropagation()}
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
          <div className="relative h-4 rounded bg-rail/70" title="Caption ranges">
            {project.captions.map((caption) => (
              <button
                key={caption.id}
                className={`absolute top-0 h-4 rounded-sm ${selectedCaptionId === caption.id ? "bg-accent" : "bg-white/70"}`}
                style={{
                  left: pct(caption.start, duration),
                  width: pct(caption.end - caption.start, duration)
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => selectCaption(caption.id)}
                title={caption.text}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[1fr_88px] gap-3">
        <div className="flex items-center gap-3">
          <IconButton
            label={isPlaying ? "Pause preview" : "Play preview"}
            disabled={!duration}
            onClick={() => setPlaying(!isPlaying)}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </IconButton>
          <p className="text-xs text-mist/45">Click or drag in the timeline to move the playhead.</p>
        </div>
        <span className="rounded-md border border-line bg-ink px-2 py-1 text-right text-xs text-mist/60">
          {currentTime.toFixed(2)}s
        </span>
      </div>

      {selectedSegmentId && (
        <div className="mt-3 flex items-end gap-3">
          {project.segments
            .filter((segment) => segment.id === selectedSegmentId)
            .map((segment) => (
              <div key={segment.id} className="grid grid-cols-[120px_90px_90px_90px] items-end gap-2">
                <p className="pb-2 text-xs font-medium text-mist">Selected segment</p>
                <label className="grid gap-1 text-[10px] uppercase tracking-[0.08em] text-mist/45">
                  Start
                  <input
                    className="h-8 rounded-md border border-line bg-ink px-2 text-xs text-mist"
                    type="number"
                    step={0.1}
                    value={segment.start}
                    onChange={(event) => updateSegment(segment.id, { start: Number(event.target.value) })}
                  />
                </label>
                <label className="grid gap-1 text-[10px] uppercase tracking-[0.08em] text-mist/45">
                  End
                  <input
                    className="h-8 rounded-md border border-line bg-ink px-2 text-xs text-mist"
                    type="number"
                    step={0.1}
                    value={segment.end}
                    onChange={(event) => updateSegment(segment.id, { end: Number(event.target.value) })}
                  />
                </label>
                <label className="grid gap-1 text-[10px] uppercase tracking-[0.08em] text-mist/45">
                  Speed
                  <input
                    className="h-8 rounded-md border border-line bg-ink px-2 text-xs text-mist"
                    type="number"
                    step={0.25}
                    value={segment.speed}
                    onChange={(event) => updateSegment(segment.id, { speed: Number(event.target.value) })}
                  />
                </label>
              </div>
            ))}
        </div>
      )}
    </section>
  );
};
