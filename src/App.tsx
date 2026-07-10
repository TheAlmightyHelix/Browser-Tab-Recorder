import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "./components/IconButton";
import { InspectorPanel } from "./components/InspectorPanel";
import { NextStepsPanel } from "./components/NextStepsPanel";
import { PreviewStage } from "./components/PreviewStage";
import { RecorderPanel } from "./components/RecorderPanel";
import { Timeline } from "./components/Timeline";
import { useEditorStore } from "./store/editorStore";

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
};

const isSpaceInteractiveTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  return isEditableTarget(target) || Boolean(target.closest("button, a"));
};

export const App = () => {
  const hydrate = useEditorStore((state) => state.hydrate);
  const recordingSavedAt = useEditorStore((state) => state.recordingSavedAt);
  const duration = useEditorStore((state) => state.project.media.duration);
  const currentTime = useEditorStore((state) => state.currentTime);
  const isPlaying = useEditorStore((state) => state.isPlaying);
  const setPlaying = useEditorStore((state) => state.setPlaying);
  const canUndo = useEditorStore((state) => state.canUndo);
  const canRedo = useEditorStore((state) => state.canRedo);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const addZoom = useEditorStore((state) => state.addZoom);
  const addCaption = useEditorStore((state) => state.addCaption);
  const selectedSegmentId = useEditorStore((state) => state.selectedSegmentId);
  const selectedZoomId = useEditorStore((state) => state.selectedZoomId);
  const selectedCaptionId = useEditorStore((state) => state.selectedCaptionId);
  const deleteSegment = useEditorStore((state) => state.deleteSegment);
  const deleteZoom = useEditorStore((state) => state.deleteZoom);
  const deleteCaption = useEditorStore((state) => state.deleteCaption);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);
  const lastToastRef = useRef<number | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!recordingSavedAt || lastToastRef.current === recordingSavedAt) return undefined;
    lastToastRef.current = recordingSavedAt;
    setShowSavedToast(true);
    const timer = window.setTimeout(() => setShowSavedToast(false), 3600);
    return () => window.clearTimeout(timer);
  }, [recordingSavedAt]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const hasPlatformModifier = event.metaKey || event.ctrlKey;

      if (hasPlatformModifier && key === "z" && !isEditableTarget(event.target)) {
        if (event.shiftKey) {
          if (canRedo) {
            event.preventDefault();
            redo();
          }
          return;
        }
        if (canUndo) {
          event.preventDefault();
          undo();
        }
        return;
      }

      if (event.key === " " && !event.repeat && duration > 0 && !isSpaceInteractiveTarget(event.target)) {
        event.preventDefault();
        setPlaying(!isPlaying);
        return;
      }

      if (!event.repeat && !hasPlatformModifier && !event.altKey && !event.shiftKey && duration > 0 && !isEditableTarget(event.target)) {
        if (key === "z") {
          event.preventDefault();
          addZoom(currentTime);
          return;
        }
        if (key === "c") {
          event.preventDefault();
          addCaption(currentTime);
          return;
        }
      }

      if ((event.key === "Backspace" || event.key === "Delete") && !isEditableTarget(event.target)) {
        if (selectedSegmentId) {
          event.preventDefault();
          deleteSegment(selectedSegmentId);
          return;
        }
        if (selectedZoomId) {
          event.preventDefault();
          deleteZoom(selectedZoomId);
          return;
        }
        if (selectedCaptionId) {
          event.preventDefault();
          deleteCaption(selectedCaptionId);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    addCaption,
    addZoom,
    canRedo,
    canUndo,
    currentTime,
    deleteCaption,
    deleteSegment,
    deleteZoom,
    duration,
    isPlaying,
    redo,
    selectedCaptionId,
    selectedSegmentId,
    selectedZoomId,
    setPlaying,
    undo
  ]);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-ink text-mist">
      {showSavedToast && (
        <div
          className="absolute left-1/2 top-4 z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 rounded-md border border-mist/15 bg-black/80 px-4 py-3 text-sm text-mist shadow-frame backdrop-blur"
          role="status"
          aria-live="polite"
        >
          <p className="font-semibold">Recording saved</p>
          <p className="mt-1 text-xs text-mist/60">Use the timeline to review, then add zooms, captions, or export.</p>
        </div>
      )}
      <aside
        className={`flex min-h-0 shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 ${
          leftPanelCollapsed ? "w-12" : "w-72"
        }`}
      >
        {leftPanelCollapsed ? (
          <div className="grid gap-2 p-1.5">
            <IconButton
              className="h-9 w-9 border-transparent bg-transparent text-mist/60 hover:border-transparent hover:bg-mist/5 hover:text-mist"
              label="Expand recorder panel"
              onClick={() => setLeftPanelCollapsed(false)}
            >
              <PanelLeftOpen size={16} />
            </IconButton>
          </div>
        ) : (
          <>
            <div className="flex h-10 shrink-0 items-center justify-end border-b border-line px-1.5">
              <IconButton
                className="h-8 w-8 border-transparent bg-transparent text-mist/60 hover:border-transparent hover:bg-mist/5 hover:text-mist"
                label="Collapse recorder panel"
                onClick={() => setLeftPanelCollapsed(true)}
              >
                <PanelLeftClose size={15} />
              </IconButton>
            </div>
            <div className="min-h-0 overflow-y-auto">
              <RecorderPanel />
              <NextStepsPanel />
            </div>
          </>
        )}
      </aside>
      <div className="grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)_auto]">
        <PreviewStage />
        <Timeline />
      </div>
      <InspectorPanel />
    </div>
  );
};
