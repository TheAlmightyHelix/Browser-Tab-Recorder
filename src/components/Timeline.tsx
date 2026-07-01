import { Pause, Play, Scissors, Trash2 } from "lucide-react";
import { useEditorStore } from "../store/editorStore";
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
    updateSegment,
    deleteSegment,
    splitSegment,
    selectSegment,
    selectZoom,
    selectCaption
  } = useEditorStore();
  const duration = project.media.duration;

  return (
    <section className="h-72 border-t border-line bg-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-mist">Timeline</h2>
          <p className="text-xs text-mist/45">{duration ? `${duration.toFixed(1)}s source` : "Record to start editing"}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="h-8 rounded-md border border-line bg-rail px-3 text-xs text-mist"
            disabled={!duration}
            onClick={() => addSegment(currentTime, Math.min(duration, currentTime + 3))}
          >
            Keep range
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
        </div>
      </div>

      <div className="relative grid h-28 grid-cols-[88px_1fr] gap-3 rounded-md border border-line bg-ink p-3">
        <div className="grid gap-2 text-[11px] font-medium uppercase tracking-[0.08em] text-mist/45">
          <span className="grid h-8 content-center">Video</span>
          <span className="grid h-4 content-center">Zooms</span>
          <span className="grid h-4 content-center">Captions</span>
        </div>
        <div className="relative grid gap-2">
          <button
            className="absolute bottom-0 top-0 z-10 w-px bg-accent"
            style={{ left: pct(currentTime, duration) }}
            title="Playhead"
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
                onClick={() => selectSegment(segment.id)}
              >
                {segment.speed}x
              </button>
            ))}
          </div>
          <div className="relative h-4 rounded bg-rail/70" title="Zoom starts here">
            {project.zoomKeyframes.map((zoom) => (
              <button
                key={zoom.id}
                className={`absolute top-0 h-4 rounded-sm px-1 text-[10px] font-semibold leading-4 ${
                  selectedZoomId === zoom.id ? "bg-accent text-white" : "bg-yellow-300 text-ink"
                }`}
                style={{ left: pct(zoom.time, duration) }}
                onClick={() => selectZoom(zoom.id)}
                title={`Zoom starts here at ${zoom.scale}x`}
              >
                Zoom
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
                onClick={() => selectCaption(caption.id)}
                title={caption.text}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-[1fr_88px] gap-3">
        <div className="grid grid-cols-[36px_1fr] gap-2">
          <IconButton
            label={isPlaying ? "Pause preview" : "Play preview"}
            disabled={!duration}
            onClick={() => setPlaying(!isPlaying)}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </IconButton>
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0)}
            step={0.05}
            value={currentTime}
            disabled={!duration}
            aria-label="Timeline playhead"
            onChange={(event) => {
              setPlaying(false);
              setCurrentTime(Number(event.target.value));
            }}
          />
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
