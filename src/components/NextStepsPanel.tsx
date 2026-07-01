import { Captions, Download, MousePointer2, Play, Radio, Trash2 } from "lucide-react";
import { useEditorStore } from "../store/editorStore";

const scrollToExport = () => document.getElementById("export-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
export const NextStepsPanel = () => {
  const { project, mediaUrl, currentTime, addZoom, addCaption, deleteRecording, setPlaying } = useEditorStore();
  const hasRecording = Boolean(mediaUrl);

  if (!hasRecording) {
    return (
      <section className="border-t border-line p-4">
        <div className="mb-3 flex items-center gap-2">
          <Radio size={15} className="text-accent" />
          <h2 className="text-sm font-semibold text-mist">Start</h2>
        </div>
        <div className="grid gap-2 text-xs text-mist/60">
          <div className="rounded-md border border-line bg-rail p-3">
            <p className="font-medium text-mist">Record a source</p>
            <p className="mt-1">Choose screen, mic, and camera inputs, then press Record.</p>
          </div>
          <div className="rounded-md border border-line bg-ink p-3 opacity-70">
            <p className="font-medium text-mist">Editing unlocks after capture</p>
            <p className="mt-1">Timeline, zoom, captions, and export controls become active once a recording is saved.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="border-t border-line p-4">
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-mist">Next Steps</h2>
        <p className="text-xs text-mist/45">{project.media.duration.toFixed(1)}s recording saved</p>
      </div>
      <div className="grid gap-2">
        <button
          className="flex items-center gap-3 rounded-md border border-accent bg-accent/15 p-3 text-left text-sm text-mist transition hover:bg-accent/25"
          onClick={() => setPlaying(true)}
        >
          <Play size={16} className="text-accent" />
          <span>
            <span className="block font-medium">Review playback</span>
            <span className="text-xs text-mist/50">Check the recording before editing.</span>
          </span>
        </button>
        <button
          className="flex items-center gap-3 rounded-md border border-line bg-rail p-3 text-left text-sm text-mist transition hover:border-mist/35"
          onClick={() => addZoom(currentTime)}
        >
          <MousePointer2 size={16} className="text-mint" />
          <span>
            <span className="block font-medium">Add zoom at playhead</span>
            <span className="text-xs text-mist/50">Highlight the current moment.</span>
          </span>
        </button>
        <button
          className="flex items-center gap-3 rounded-md border border-line bg-rail p-3 text-left text-sm text-mist transition hover:border-mist/35"
          onClick={() => addCaption(currentTime)}
        >
          <Captions size={16} className="text-mint" />
          <span>
            <span className="block font-medium">Add caption</span>
            <span className="text-xs text-mist/50">Create a subtitle range at the playhead.</span>
          </span>
        </button>
        <button
          className="flex items-center gap-3 rounded-md border border-line bg-rail p-3 text-left text-sm text-mist transition hover:border-mist/35"
          onClick={scrollToExport}
        >
          <Download size={16} className="text-mint" />
          <span>
            <span className="block font-medium">Export settings</span>
            <span className="text-xs text-mist/50">Choose format, size, FPS, and render.</span>
          </span>
        </button>
        <button
          className="flex items-center gap-3 rounded-md border border-red-500/25 bg-red-500/10 p-3 text-left text-sm text-red-100 transition hover:border-red-400/50 hover:bg-red-500/15"
          onClick={() => void deleteRecording()}
        >
          <Trash2 size={16} className="text-red-300" />
          <span>
            <span className="block font-medium">Delete recording</span>
            <span className="text-xs text-red-100/60">Clear media, timeline edits, zooms, and captions.</span>
          </span>
        </button>
      </div>
    </section>
  );
};
