import { Download, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { useEditorStore } from "../store/editorStore";
import { Field, Input, Select } from "./Field";
import { IconButton } from "./IconButton";

interface RenderJob {
  jobId: string;
  status: "queued" | "rendering" | "complete" | "failed";
  progress: number;
  error?: string;
}

export const InspectorPanel = () => {
  const {
    project,
    mediaBlob,
    selectedZoomId,
    selectedCaptionId,
    setProjectName,
    updateStyle,
    updateExportSettings,
    updateZoom,
    deleteZoom,
    updateCaption,
    deleteCaption,
    save
  } = useEditorStore();
  const [job, setJob] = useState<RenderJob | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const selectedZoom = project.zoomKeyframes.find((zoom) => zoom.id === selectedZoomId);
  const selectedCaption = project.captions.find((caption) => caption.id === selectedCaptionId);

  const startRender = async () => {
    if (!mediaBlob) return;
    setExportError(null);
    const formData = new FormData();
    formData.append("media", mediaBlob, project.media.fileName ?? "recording.webm");
    formData.append("project", JSON.stringify(project));

    try {
      const response = await fetch("/api/render", { method: "POST", body: formData });
      if (!response.ok) throw new Error(await response.text());
      const data = (await response.json()) as RenderJob;
      setJob(data);
      const poll = window.setInterval(async () => {
        const statusResponse = await fetch(`/api/render/${data.jobId}`);
        const status = (await statusResponse.json()) as RenderJob;
        setJob(status);
        if (status.status === "complete" || status.status === "failed") window.clearInterval(poll);
      }, 1000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Export failed.");
    }
  };

  return (
    <aside className="w-80 shrink-0 overflow-y-auto border-l border-line bg-panel">
      <section className="border-b border-line p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-mist">Project</h2>
          <IconButton label="Save project" onClick={() => void save()}>
            <Save size={15} />
          </IconButton>
        </div>
        <Field label="Name">
          <Input value={project.name} onChange={(event) => setProjectName(event.target.value)} />
        </Field>
      </section>

      <section className="grid gap-3 border-b border-line p-4">
        <h2 className="text-sm font-semibold text-mist">Frame</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Aspect">
            <Select
              value={project.style.aspectRatio}
              onChange={(event) => updateStyle({ aspectRatio: event.target.value as typeof project.style.aspectRatio })}
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
              <option value="4:3">4:3</option>
            </Select>
          </Field>
          <Field label="Background">
            <Input type="color" value={project.style.background} onChange={(event) => updateStyle({ background: event.target.value })} />
          </Field>
          <Field label="Padding">
            <Input type="number" value={project.style.padding} onChange={(event) => updateStyle({ padding: Number(event.target.value) })} />
          </Field>
          <Field label="Radius">
            <Input
              type="number"
              value={project.style.borderRadius}
              onChange={(event) => updateStyle({ borderRadius: Number(event.target.value) })}
            />
          </Field>
          <Field label="Shadow">
            <Input type="number" value={project.style.shadow} onChange={(event) => updateStyle({ shadow: Number(event.target.value) })} />
          </Field>
          <Field label="Cursor">
            <Input
              type="number"
              step={0.1}
              value={project.style.cursorSize}
              onChange={(event) => updateStyle({ cursorSize: Number(event.target.value) })}
            />
          </Field>
        </div>
      </section>

      <section className="grid gap-3 border-b border-line p-4">
        <h2 className="text-sm font-semibold text-mist">Webcam</h2>
        <label className="flex items-center justify-between rounded-md border border-line bg-rail px-3 py-2 text-sm text-mist/80">
          Show overlay
          <input
            type="checkbox"
            checked={project.style.webcam.enabled}
            onChange={(event) => updateStyle({ webcam: { enabled: event.target.checked } })}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Corner">
            <Select
              value={project.style.webcam.corner}
              onChange={(event) => updateStyle({ webcam: { corner: event.target.value as typeof project.style.webcam.corner } })}
            >
              <option value="top-left">Top left</option>
              <option value="top-right">Top right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-right">Bottom right</option>
            </Select>
          </Field>
          <Field label="Size %">
            <Input
              type="number"
              value={project.style.webcam.size}
              onChange={(event) => updateStyle({ webcam: { size: Number(event.target.value) } })}
            />
          </Field>
        </div>
      </section>

      <section className="grid gap-3 border-b border-line p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-mist">Zoom</h2>
          <IconButton label="Delete zoom" disabled={!selectedZoom} onClick={() => selectedZoom && deleteZoom(selectedZoom.id)}>
            <Trash2 size={15} />
          </IconButton>
        </div>
        {selectedZoom ? (
          <div className="grid gap-3">
            <label className="flex items-center justify-between rounded-md border border-line bg-rail px-3 py-2 text-sm text-mist/80">
              Enabled
              <input
                type="checkbox"
                checked={!selectedZoom.disabled}
                onChange={(event) => updateZoom(selectedZoom.id, { disabled: !event.target.checked })}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
            <Field label="Time">
              <Input type="number" step={0.1} value={selectedZoom.time} onChange={(event) => updateZoom(selectedZoom.id, { time: Number(event.target.value) })} />
            </Field>
            <Field label="Duration">
              <Input
                type="number"
                step={0.1}
                value={selectedZoom.duration}
                onChange={(event) => updateZoom(selectedZoom.id, { duration: Number(event.target.value) })}
              />
            </Field>
            <Field label="Scale">
              <Input type="number" step={0.1} value={selectedZoom.scale} onChange={(event) => updateZoom(selectedZoom.id, { scale: Number(event.target.value) })} />
            </Field>
            <Field label="Focus X">
              <Input type="number" value={selectedZoom.x} onChange={(event) => updateZoom(selectedZoom.id, { x: Number(event.target.value) })} />
            </Field>
            <Field label="Focus Y">
              <Input type="number" value={selectedZoom.y} onChange={(event) => updateZoom(selectedZoom.id, { y: Number(event.target.value) })} />
            </Field>
            </div>
            <p className="text-xs text-mist/45">Click in the preview to set the manual zoom target. Drag the zoom block edges in the timeline to change duration.</p>
          </div>
        ) : (
          <p className="text-xs text-mist/45">Click the Zooms row in the timeline to add a zoom block, then select it to edit scale and target.</p>
        )}
      </section>

      <section className="grid gap-3 border-b border-line p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-mist">Captions</h2>
          <IconButton label="Delete caption" disabled={!selectedCaption} onClick={() => selectedCaption && deleteCaption(selectedCaption.id)}>
            <Trash2 size={15} />
          </IconButton>
        </div>
        {selectedCaption ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start">
                <Input
                  type="number"
                  step={0.1}
                  value={selectedCaption.start}
                  onChange={(event) => updateCaption(selectedCaption.id, { start: Number(event.target.value) })}
                />
              </Field>
              <Field label="End">
                <Input
                  type="number"
                  step={0.1}
                  value={selectedCaption.end}
                  onChange={(event) => updateCaption(selectedCaption.id, { end: Number(event.target.value) })}
                />
              </Field>
            </div>
            <textarea
              className="min-h-20 rounded-md border border-line bg-ink p-3 text-sm text-mist outline-none focus:border-accent"
              value={selectedCaption.text}
              onChange={(event) => updateCaption(selectedCaption.id, { text: event.target.value })}
            />
          </div>
        ) : (
          <p className="text-xs text-mist/45">Select a caption range or add one from the preview toolbar.</p>
        )}
      </section>

      <section id="export-panel" className="grid gap-3 p-4">
        <h2 className="text-sm font-semibold text-mist">Export</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Format">
            <Select
              value={project.exportSettings.format}
              onChange={(event) => updateExportSettings({ format: event.target.value as typeof project.exportSettings.format })}
            >
              <option value="mp4">MP4</option>
              <option value="webm">WebM</option>
            </Select>
          </Field>
          <Field label="Resolution">
            <Select
              value={project.exportSettings.resolution}
              onChange={(event) => updateExportSettings({ resolution: event.target.value as typeof project.exportSettings.resolution })}
            >
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
              <option value="1440p">1440p</option>
            </Select>
          </Field>
          <Field label="FPS">
            <Select
              value={project.exportSettings.fps}
              onChange={(event) => updateExportSettings({ fps: Number(event.target.value) as typeof project.exportSettings.fps })}
            >
              <option value={24}>24</option>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </Select>
          </Field>
          <Field label="Quality">
            <Select
              value={project.exportSettings.quality}
              onChange={(event) => updateExportSettings({ quality: event.target.value as typeof project.exportSettings.quality })}
            >
              <option value="draft">Draft</option>
              <option value="balanced">Balanced</option>
              <option value="high">High</option>
            </Select>
          </Field>
        </div>
        <button
          className="flex h-10 items-center justify-center gap-2 rounded-md bg-accent px-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-45"
          disabled={!mediaBlob || job?.status === "queued" || job?.status === "rendering"}
          onClick={() => void startRender()}
        >
          <Download size={16} />
          Render export
        </button>
        {job && (
          <div className="rounded-md border border-line bg-ink p-3 text-xs text-mist/65">
            <div className="mb-2 flex justify-between">
              <span>{job.status}</span>
              <span>{Math.round(job.progress)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded bg-rail">
              <div className="h-full bg-accent" style={{ width: `${job.progress}%` }} />
            </div>
            {job.status === "complete" && (
              <a className="mt-3 block text-accent" href={`/api/render/${job.jobId}/download`}>
                Download file
              </a>
            )}
            {job.error && <p className="mt-2 text-red-300">{job.error}</p>}
          </div>
        )}
        {exportError && <p className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">{exportError}</p>}
      </section>
    </aside>
  );
};
