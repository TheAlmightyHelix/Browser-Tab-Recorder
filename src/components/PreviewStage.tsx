import { Circle, Plus } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useEditorStore } from "../store/editorStore";

const aspectClass: Record<string, string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16] max-h-[70vh]",
  "1:1": "aspect-square max-h-[70vh]",
  "4:3": "aspect-[4/3]"
};

export const PreviewStage = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const {
    project,
    mediaUrl,
    currentTime,
    isPlaying,
    selectedZoomId,
    setCurrentTime,
    setPlaying,
    setMediaDuration,
    addZoom,
    addCaption,
    updateZoom
  } = useEditorStore();
  const activeCaption = project.captions.find((caption) => currentTime >= caption.start && currentTime <= caption.end);
  const selectedZoom = project.zoomKeyframes.find((zoom) => zoom.id === selectedZoomId);
  const activeZoom = useMemo(
    () =>
      [...project.zoomKeyframes]
        .filter((zoom) => !zoom.disabled && zoom.time <= currentTime && currentTime <= zoom.time + zoom.duration)
        .sort((a, b) => b.time - a.time)[0],
    [currentTime, project.zoomKeyframes]
  );

  const videoStyle = {
    borderRadius: `${project.style.borderRadius}px`,
    boxShadow: `0 ${Math.round(project.style.shadow / 2)}px ${project.style.shadow}px rgba(0,0,0,.38)`,
    transform: activeZoom
      ? `scale(${activeZoom.scale}) translate(${50 - activeZoom.x}%, ${50 - activeZoom.y}%)`
      : "scale(1) translate(0, 0)"
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || Math.abs(video.currentTime - currentTime) < 0.2) return;
    video.currentTime = currentTime;
  }, [currentTime, mediaUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      void video.play().catch(() => setPlaying(false));
    } else {
      video.pause();
    }
  }, [isPlaying, mediaUrl, setPlaying]);

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-ink">
      <div className="flex h-12 items-center justify-between border-b border-line px-4">
        <div>
          <h1 className="text-sm font-semibold text-mist">Product Recording App</h1>
          <p className="text-xs text-mist/45">{project.name}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="flex h-8 items-center gap-2 rounded-md border border-line bg-rail px-3 text-xs text-mist transition hover:border-mist/40"
            disabled={!mediaUrl}
            onClick={() => addZoom(currentTime)}
          >
            <Plus size={14} />
            Zoom
          </button>
          <button
            className="flex h-8 items-center gap-2 rounded-md border border-line bg-rail px-3 text-xs text-mist transition hover:border-mist/40"
            disabled={!mediaUrl}
            onClick={() => addCaption(currentTime)}
          >
            <Circle size={12} />
            Caption
          </button>
        </div>
      </div>

      <div className="grid flex-1 place-items-center overflow-hidden p-6">
        <div
          className={`relative grid w-full max-w-5xl place-items-center overflow-hidden rounded-md ${aspectClass[project.style.aspectRatio]}`}
          style={{ background: project.style.background, padding: `${project.style.padding}px` }}
        >
          {mediaUrl ? (
            <>
              <div
                className={selectedZoom ? "relative max-h-full max-w-full cursor-crosshair" : "relative max-h-full max-w-full"}
                onClick={(event) => {
                  if (!selectedZoom || !videoRef.current) return;
                  const rect = videoRef.current.getBoundingClientRect();
                  const x = ((event.clientX - rect.left) / rect.width) * 100;
                  const y = ((event.clientY - rect.top) / rect.height) * 100;
                  updateZoom(selectedZoom.id, {
                    x: Math.min(100, Math.max(0, x)),
                    y: Math.min(100, Math.max(0, y))
                  });
                }}
              >
                <video
                  ref={videoRef}
                  className="max-h-full max-w-full transition-transform duration-500"
                  src={mediaUrl}
                  style={videoStyle}
                  onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                  onEnded={() => setPlaying(false)}
                  onPause={() => setPlaying(false)}
                  onPlay={() => setPlaying(true)}
                  onLoadedMetadata={(event) => {
                    if (Number.isFinite(event.currentTarget.duration)) {
                      setMediaDuration(event.currentTarget.duration);
                    }
                  }}
                />
                {selectedZoom && (
                  <>
                    <div
                      className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-yellow-300 bg-black/20 shadow-frame"
                      style={{ left: `${selectedZoom.x}%`, top: `${selectedZoom.y}%` }}
                    />
                    <div
                      className="pointer-events-none absolute -translate-x-1/2 translate-y-3 rounded bg-yellow-300 px-2 py-1 text-[11px] font-semibold text-ink"
                      style={{ left: `${selectedZoom.x}%`, top: `${selectedZoom.y}%` }}
                    >
                      Zoom target
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="grid gap-2 text-center">
              <p className="text-lg font-semibold text-mist">No recording loaded</p>
              <p className="text-sm text-mist/50">Start a capture from the recorder panel.</p>
            </div>
          )}
          {project.style.webcam.enabled && (
            <div
              className={`absolute rounded-full border-2 border-mist/80 bg-rail shadow-frame ${
                project.style.webcam.corner.includes("top") ? "top-6" : "bottom-6"
              } ${project.style.webcam.corner.includes("left") ? "left-6" : "right-6"}`}
              style={{ width: `${project.style.webcam.size}%`, aspectRatio: "1" }}
            />
          )}
          {activeCaption && (
            <div className="absolute bottom-8 max-w-[70%] rounded-md bg-black/70 px-4 py-2 text-center text-sm font-medium text-white">
              {activeCaption.text}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
