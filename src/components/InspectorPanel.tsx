import { ChevronDown, Download, Scissors, Square, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { MAX_CAPTION_FONT_SIZE, MIN_CAPTION_FONT_SIZE, normalizeCaptionFontSize } from "../lib/projectOps";
import { useEditorStore } from "../store/editorStore";
import { Field, Input, Select } from "./Field";
import { IconButton } from "./IconButton";

interface RenderJob {
  jobId: string;
  status: "preparing" | "queued" | "rendering" | "complete" | "failed";
  progress: number;
  renderVersion?: "v1-ffmpeg" | "v2-compositor";
  stage?: string;
  detail?: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
}

type SectionId = "project" | "frame" | "webcam" | "clip" | "zoom" | "captions" | "export";
type OpenSections = Record<SectionId, boolean>;

const compactGrid = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3";
const formatNumber = (value: number, precision = 2) => {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(precision));
};

const contextSections = (section: SectionId): OpenSections => ({
  project: section === "project",
  frame: section === "frame",
  webcam: section === "webcam",
  clip: section === "clip",
  zoom: section === "zoom",
  captions: section === "captions",
  export: section === "export"
});

const CollapsibleSection = ({
  id,
  title,
  summary,
  open,
  onToggle,
  actions,
  children
}: {
  id: SectionId;
  title: string;
  summary?: string;
  open: boolean;
  onToggle: (id: SectionId) => void;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section className="border-b border-line">
    <div className="flex items-center gap-2 p-4">
      <button
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
      >
        <ChevronDown size={15} className={`shrink-0 text-mist/45 transition ${open ? "" : "-rotate-90"}`} />
        <span className="min-w-0 text-sm font-semibold text-mist">{title}</span>
        {!open && summary && <span className="min-w-0 truncate text-xs text-mist/40">{summary}</span>}
      </button>
      {actions}
    </div>
    {open && <div className="grid gap-3 px-4 pb-4">{children}</div>}
  </section>
);

const RenderStatusPanel = ({ job, onCancel }: { job: RenderJob; onCancel: () => void }) => (
  <div className="border-t border-line bg-panel p-4 shadow-[0_-16px_30px_rgba(0,0,0,0.22)]" role="status" aria-live="polite">
    <div className="rounded-md border border-line bg-ink p-3 text-xs text-mist/65">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span>{job.stage ?? job.status}</span>
        <span>{Math.round(job.progress)}%</span>
      </div>
      {job.detail && <p className="mb-2 text-mist/45">{job.detail}</p>}
      <div className="h-1.5 overflow-hidden rounded bg-rail">
        <div className="h-full bg-accent" style={{ width: `${job.progress}%` }} />
      </div>
      {(job.status === "queued" || job.status === "rendering") && (
        <button className="mt-3 flex items-center gap-2 text-red-200" type="button" onClick={onCancel}>
          <Square size={12} />
          Cancel render
        </button>
      )}
      {job.status === "complete" && (
        <a className="mt-3 block text-accent" href={`/api/render/${job.jobId}/download`}>
          Download file
        </a>
      )}
      {job.error && <p className="mt-2 text-red-300">{job.error}</p>}
    </div>
  </div>
);

export const InspectorPanel = () => {
  const {
    project,
    mediaBlob,
    cameraBlob,
    currentTime,
    selectedSegmentId,
    selectedZoomId,
    selectedCaptionId,
    setProjectName,
    updateStyle,
    updateExportSettings,
    updateSegment,
    deleteSegment,
    splitSegment,
    updateZoom,
    deleteZoom,
    updateCaption,
    deleteCaption,
  } = useEditorStore();
  const [job, setJob] = useState<RenderJob | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const captionTextRef = useRef<HTMLTextAreaElement | null>(null);
  const [openSections, setOpenSections] = useState<OpenSections>(() => ({
    project: true,
    frame: true,
    webcam: false,
    clip: false,
    zoom: false,
    captions: false,
    export: false
  }));
  const selectedSegment = project.segments.find((segment) => segment.id === selectedSegmentId);
  const selectedZoom = project.zoomKeyframes.find((zoom) => zoom.id === selectedZoomId);
  const selectedCaption = project.captions.find((caption) => caption.id === selectedCaptionId);

  useEffect(() => {
    if (selectedSegmentId) {
      setOpenSections(contextSections("clip"));
      return;
    }
    if (selectedZoomId) {
      setOpenSections(contextSections("zoom"));
      return;
    }
    if (selectedCaptionId) {
      setOpenSections(contextSections("captions"));
      return;
    }
    setOpenSections({
      project: true,
      frame: true,
      webcam: Boolean(cameraBlob),
      clip: false,
      zoom: false,
      captions: false,
      export: Boolean(mediaBlob)
    });
  }, [cameraBlob, mediaBlob, selectedCaptionId, selectedSegmentId, selectedZoomId]);

  useEffect(() => {
    if (!selectedCaptionId || !openSections.captions) return undefined;
    const focusCaptionText = () => {
      captionTextRef.current?.focus();
      captionTextRef.current?.select();
    };
    const firstFrame = window.requestAnimationFrame(() => {
      focusCaptionText();
      window.setTimeout(focusCaptionText, 0);
    });
    return () => window.cancelAnimationFrame(firstFrame);
  }, [openSections.captions, selectedCaptionId]);

  const toggleSection = (id: SectionId) => {
    setOpenSections((current) => ({ ...current, [id]: !current[id] }));
  };

  const startRender = async () => {
    if (!mediaBlob) {
      setExportError("Record or load media before rendering an export.");
      return;
    }
    setExportError(null);
    setJob({ jobId: "pending", status: "preparing", progress: 0 });
    const formData = new FormData();
    formData.append("media", mediaBlob, project.media.fileName ?? "recording.webm");
    if (cameraBlob) {
      formData.append("cameraVideo", cameraBlob, project.assets.cameraVideo?.fileName ?? "camera.webm");
    }
    formData.append("project", JSON.stringify(project));

    try {
      const response = await fetch("/api/render", { method: "POST", body: formData });
      if (!response.ok) throw new Error(await response.text());
      const data = (await response.json()) as RenderJob;
      setJob(data);
      const poll = window.setInterval(async () => {
        try {
          const statusResponse = await fetch(`/api/render/${data.jobId}`);
          if (!statusResponse.ok) throw new Error(await statusResponse.text());
          const status = (await statusResponse.json()) as RenderJob;
          setJob(status);
          if (status.status === "complete" || status.status === "failed") window.clearInterval(poll);
        } catch (error) {
          window.clearInterval(poll);
          setJob({
            jobId: data.jobId,
            status: "failed",
            progress: 0,
            error: error instanceof Error ? error.message : "Unable to check render status."
          });
        }
      }, 1000);
    } catch (error) {
      const message =
        error instanceof TypeError
          ? "Render server is not reachable. Start the app with `npm run dev` so the local API server is running."
          : error instanceof Error
            ? error.message
            : "Export failed.";
      setJob({ jobId: "failed", status: "failed", progress: 0, error: message });
      setExportError(message);
    }
  };

  const cancelRender = async () => {
    if (!job || (job.status !== "queued" && job.status !== "rendering")) return;
    const response = await fetch(`/api/render/${job.jobId}/cancel`, { method: "POST" });
    if (response.ok) setJob((await response.json()) as RenderJob);
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-line bg-panel">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CollapsibleSection
          id="project"
          title="Project"
          summary={project.name}
          open={openSections.project}
          onToggle={toggleSection}
        >
          <Field label="Name">
            <Input value={project.name} onChange={(event) => setProjectName(event.target.value)} />
          </Field>
        </CollapsibleSection>

        <CollapsibleSection
          id="frame"
          title="Frame"
          summary={`${project.style.aspectRatio}, ${project.style.padding}px padding`}
          open={openSections.frame}
          onToggle={toggleSection}
        >
          <div className={compactGrid}>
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
          </div>
        </CollapsibleSection>

      {cameraBlob && (
        <CollapsibleSection
          id="webcam"
          title="Camera"
          summary={`${project.style.cameraOverlay.corner}, ${project.style.cameraOverlay.size}%`}
          open={openSections.webcam}
          onToggle={toggleSection}
        >
        <div className={compactGrid}>
          <Field label="Corner">
            <Select
              value={project.style.cameraOverlay.corner}
              onChange={(event) => updateStyle({ cameraOverlay: { corner: event.target.value as typeof project.style.cameraOverlay.corner } })}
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
              value={project.style.cameraOverlay.size}
              onChange={(event) => updateStyle({ cameraOverlay: { size: Number(event.target.value) } })}
            />
          </Field>
        </div>
      </CollapsibleSection>
      )}

      <CollapsibleSection
        id="clip"
        title="Video Clip"
        summary={
          selectedSegment
            ? `${formatNumber(selectedSegment.start)}-${formatNumber(selectedSegment.end)}s, ${formatNumber(selectedSegment.speed, 2)}x`
            : "No clip selected"
        }
        open={openSections.clip}
        onToggle={toggleSection}
        actions={
          <div className="flex items-center gap-2">
            <IconButton
              label="Split clip at playhead"
              disabled={!selectedSegment}
              onClick={() => selectedSegment && splitSegment(selectedSegment.id, currentTime)}
            >
              <Scissors size={15} />
            </IconButton>
            <IconButton
              label="Delete clip"
              disabled={!selectedSegment}
              onClick={() => selectedSegment && deleteSegment(selectedSegment.id)}
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
        }
      >
        {selectedSegment ? (
          <>
            <div className={compactGrid}>
              <Field label="Start">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedSegment.start)}
                  onChange={(event) => updateSegment(selectedSegment.id, { start: Number(event.target.value) })}
                />
              </Field>
              <Field label="End">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedSegment.end)}
                  onChange={(event) => updateSegment(selectedSegment.id, { end: Number(event.target.value) })}
                />
              </Field>
              <Field label="Speed">
                <Input
                  type="number"
                  step={0.25}
                  value={formatNumber(selectedSegment.speed, 2)}
                  onChange={(event) => updateSegment(selectedSegment.id, { speed: Number(event.target.value) })}
                />
              </Field>
            </div>
            <p className="text-xs text-mist/45">Clip edits are clamped to avoid overlap. Use split at the playhead to cut the selected clip.</p>
          </>
        ) : (
          <p className="text-xs text-mist/45">Select a clip in the Video row to edit timing and playback speed.</p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id="zoom"
        title="Zoom"
        summary={selectedZoom ? `${selectedZoom.scale}x for ${formatNumber(selectedZoom.duration)}s` : "No zoom selected"}
        open={openSections.zoom}
        onToggle={toggleSection}
        actions={
          <IconButton label="Delete zoom" disabled={!selectedZoom} onClick={() => selectedZoom && deleteZoom(selectedZoom.id)}>
            <Trash2 size={15} />
          </IconButton>
        }
      >
        {selectedZoom ? (
          <>
            <label className="flex items-center justify-between rounded-md border border-line bg-rail px-3 py-2 text-sm text-mist/80">
              Enabled
              <input
                type="checkbox"
                checked={!selectedZoom.disabled}
                onChange={(event) => updateZoom(selectedZoom.id, { disabled: !event.target.checked })}
              />
            </label>
            <div className={compactGrid}>
              <Field label="Time">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedZoom.time)}
                  onChange={(event) => updateZoom(selectedZoom.id, { time: Number(event.target.value) })}
                />
              </Field>
              <Field label="Duration">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedZoom.duration)}
                  onChange={(event) => updateZoom(selectedZoom.id, { duration: Number(event.target.value) })}
                />
              </Field>
              <Field label="Scale">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedZoom.scale, 1)}
                  onChange={(event) => updateZoom(selectedZoom.id, { scale: Number(event.target.value) })}
                />
              </Field>
              <Field label="Focus X">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedZoom.x, 1)}
                  onChange={(event) => updateZoom(selectedZoom.id, { x: Number(event.target.value) })}
                />
              </Field>
              <Field label="Focus Y">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedZoom.y, 1)}
                  onChange={(event) => updateZoom(selectedZoom.id, { y: Number(event.target.value) })}
                />
              </Field>
            </div>
            <p className="text-xs text-mist/45">Click in the preview to set the target. Drag zoom block edges in the timeline to change duration.</p>
          </>
        ) : (
          <p className="text-xs text-mist/45">Click a zoom block in the timeline to edit scale and target.</p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id="captions"
        title="Captions"
        summary={selectedCaption ? `${formatNumber(selectedCaption.start)}-${formatNumber(selectedCaption.end)}s` : "No caption selected"}
        open={openSections.captions}
        onToggle={toggleSection}
        actions={
          <IconButton label="Delete caption" disabled={!selectedCaption} onClick={() => selectedCaption && deleteCaption(selectedCaption.id)}>
            <Trash2 size={15} />
          </IconButton>
        }
      >
        {selectedCaption ? (
          <>
            <div className={compactGrid}>
              <Field label="Start">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedCaption.start)}
                  onChange={(event) => updateCaption(selectedCaption.id, { start: Number(event.target.value) })}
                />
              </Field>
              <Field label="End">
                <Input
                  type="number"
                  step={0.1}
                  value={formatNumber(selectedCaption.end)}
                  onChange={(event) => updateCaption(selectedCaption.id, { end: Number(event.target.value) })}
                />
              </Field>
              <Field label="Size">
                <Input
                  type="number"
                  min={MIN_CAPTION_FONT_SIZE}
                  max={MAX_CAPTION_FONT_SIZE}
                  step={2}
                  value={formatNumber(normalizeCaptionFontSize(selectedCaption.fontSize), 0)}
                  onChange={(event) => updateCaption(selectedCaption.id, { fontSize: Number(event.target.value) })}
                />
              </Field>
            </div>
            <textarea
              ref={captionTextRef}
              className="min-h-20 w-full min-w-0 rounded-md border border-line bg-ink p-3 text-sm text-mist outline-none focus:border-accent"
              value={selectedCaption.text}
              onChange={(event) => updateCaption(selectedCaption.id, { text: event.target.value })}
            />
          </>
        ) : (
          <p className="text-xs text-mist/45">Select a caption range or add one from the preview toolbar.</p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id="export"
        title="Export"
        summary={`${project.exportSettings.format.toUpperCase()}, ${project.exportSettings.resolution}, ${project.exportSettings.fps} FPS`}
        open={openSections.export}
        onToggle={toggleSection}
      >
        <div className={compactGrid}>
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
          disabled={!mediaBlob || job?.status === "preparing" || job?.status === "queued" || job?.status === "rendering"}
          onClick={() => void startRender()}
        >
          <Download size={16} />
          {job?.status === "preparing"
            ? "Preparing render"
            : job?.status === "queued" || job?.status === "rendering"
              ? "Rendering"
              : "Render export"}
        </button>
        {!mediaBlob && <p className="text-xs text-mist/45">Record or load media before rendering an export.</p>}
        {exportError && <p className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">{exportError}</p>}
      </CollapsibleSection>
      </div>
      {job && <RenderStatusPanel job={job} onCancel={cancelRender} />}
    </aside>
  );
};
