import { Circle, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEditorStore } from "../store/editorStore";

const aspectClass: Record<string, string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16] max-h-[70vh]",
  "1:1": "aspect-square max-h-[70vh]",
  "4:3": "aspect-[4/3]"
};

export const PreviewStage = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaFrameRef = useRef<HTMLDivElement | null>(null);
  const [mediaSize, setMediaSize] = useState({ width: 0, height: 0 });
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
    selectZoom,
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
  const activeTransform = activeZoom && mediaSize.width && mediaSize.height
    ? {
        scale: activeZoom.scale,
        x: mediaSize.width * (0.5 - (activeZoom.scale * activeZoom.x) / 100),
        y: mediaSize.height * (0.5 - (activeZoom.scale * activeZoom.y) / 100)
      }
    : { scale: 1, x: 0, y: 0 };

  const videoStyle = {
    borderRadius: `${project.style.borderRadius}px`,
    boxShadow: `0 ${Math.round(project.style.shadow / 2)}px ${project.style.shadow}px rgba(0,0,0,.38)`,
    transform: `matrix(${activeTransform.scale}, 0, 0, ${activeTransform.scale}, ${activeTransform.x}, ${activeTransform.y})`,
    transformOrigin: "0 0"
  };
  const selectedMarker = selectedZoom
    ? {
        left:
          activeZoom?.id === selectedZoom.id && mediaSize.width
            ? `${((selectedZoom.x / 100) * mediaSize.width * activeTransform.scale + activeTransform.x) / mediaSize.width * 100}%`
            : `${selectedZoom.x}%`,
        top:
          activeZoom?.id === selectedZoom.id && mediaSize.height
            ? `${((selectedZoom.y / 100) * mediaSize.height * activeTransform.scale + activeTransform.y) / mediaSize.height * 100}%`
            : `${selectedZoom.y}%`
      }
    : null;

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

  useEffect(() => {
    const frame = mediaFrameRef.current;
    if (!frame) return undefined;
    const updateSize = () => {
      const rect = frame.getBoundingClientRect();
      setMediaSize({ width: rect.width, height: rect.height });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [mediaUrl]);

  const setZoomTargetFromClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!selectedZoom || !mediaFrameRef.current || !mediaSize.width || !mediaSize.height) return;
    const rect = mediaFrameRef.current.getBoundingClientRect();
    const visualX = event.clientX - rect.left;
    const visualY = event.clientY - rect.top;
    const sourceX = (visualX - activeTransform.x) / activeTransform.scale;
    const sourceY = (visualY - activeTransform.y) / activeTransform.scale;
    updateZoom(selectedZoom.id, {
      x: Math.min(100, Math.max(0, (sourceX / mediaSize.width) * 100)),
      y: Math.min(100, Math.max(0, (sourceY / mediaSize.height) * 100))
    });
  };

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
              {selectedZoom && (
                <div className="absolute left-4 top-4 z-20 rounded-md border border-yellow-300/40 bg-black/70 px-3 py-2 text-xs text-mist shadow-frame backdrop-blur">
                  <div className="flex items-start gap-3">
                    <div>
                      <p className="font-medium text-yellow-200">Set zoom target</p>
                      <p className="text-mist/60">Click the point you want centered during this zoom.</p>
                    </div>
                    <button
                      className="rounded border border-mist/20 px-2 py-1 text-[11px] text-mist/70 transition hover:border-mist/45 hover:text-mist"
                      type="button"
                      onClick={() => selectZoom(null)}
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
              <div
                ref={mediaFrameRef}
                className={selectedZoom ? "relative max-h-full max-w-full cursor-crosshair" : "relative max-h-full max-w-full"}
                onClick={setZoomTargetFromClick}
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
                {selectedZoom && selectedMarker && (
                  <>
                    <div
                      className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-yellow-300 bg-black/20 shadow-frame"
                      style={selectedMarker}
                    />
                    <div
                      className="pointer-events-none absolute -translate-x-1/2 translate-y-3 rounded bg-yellow-300 px-2 py-1 text-[11px] font-semibold text-ink"
                      style={selectedMarker}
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
