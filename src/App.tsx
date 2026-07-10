import { useEffect, useRef, useState } from "react";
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
      <aside className="w-72 shrink-0 border-r border-line bg-panel">
        <RecorderPanel />
        <NextStepsPanel />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <PreviewStage />
        <Timeline />
      </div>
      <InspectorPanel />
    </div>
  );
};
