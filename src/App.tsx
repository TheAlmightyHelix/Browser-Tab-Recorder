import { useEffect, useRef, useState } from "react";
import { InspectorPanel } from "./components/InspectorPanel";
import { NextStepsPanel } from "./components/NextStepsPanel";
import { PreviewStage } from "./components/PreviewStage";
import { RecorderPanel } from "./components/RecorderPanel";
import { Timeline } from "./components/Timeline";
import { useEditorStore } from "./store/editorStore";

export const App = () => {
  const hydrate = useEditorStore((state) => state.hydrate);
  const recordingSavedAt = useEditorStore((state) => state.recordingSavedAt);
  const projectSavedAt = useEditorStore((state) => state.projectSavedAt);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [showProjectSavedToast, setShowProjectSavedToast] = useState(false);
  const lastToastRef = useRef<number | null>(null);
  const lastProjectToastRef = useRef<number | null>(null);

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
    if (!projectSavedAt || lastProjectToastRef.current === projectSavedAt) return undefined;
    lastProjectToastRef.current = projectSavedAt;
    setShowProjectSavedToast(true);
    const timer = window.setTimeout(() => setShowProjectSavedToast(false), 2800);
    return () => window.clearTimeout(timer);
  }, [projectSavedAt]);

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-ink text-mist">
      {(showSavedToast || showProjectSavedToast) && (
        <div
          className="absolute left-1/2 top-4 z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 rounded-md border border-mist/15 bg-black/80 px-4 py-3 text-sm text-mist shadow-frame backdrop-blur"
          role="status"
          aria-live="polite"
        >
          {showProjectSavedToast ? (
            <>
              <p className="font-semibold">Project saved locally</p>
              <p className="mt-1 text-xs text-mist/60">Project state was saved to this browser.</p>
            </>
          ) : (
            <>
              <p className="font-semibold">Recording saved</p>
              <p className="mt-1 text-xs text-mist/60">Use the timeline to review, then add zooms, captions, or export.</p>
            </>
          )}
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
