import { create } from "zustand";
import { createDefaultProject } from "../lib/defaultProject";
import {
  addCaption,
  addSegment,
  addZoomKeyframe,
  clearProjectRecording,
  deleteCaption,
  deleteSegment,
  deleteZoomKeyframe,
  setMediaDuration,
  splitSegment,
  touch,
  updateCaption,
  updateExportSettings,
  updateSegment,
  updateStyle,
  updateZoomKeyframe
} from "../lib/projectOps";
import { deleteBlob, loadBlob, loadProjects, saveBlob, saveProject } from "../lib/storage";
import { CaptionCue, ExportSettings, Project, ProjectStylePatch, Segment, ZoomKeyframe } from "../types/project";

interface EditorState {
  project: Project;
  mediaBlob: Blob | null;
  mediaUrl: string | null;
  currentTime: number;
  isPlaying: boolean;
  recordingSavedAt: number | null;
  projectSavedAt: number | null;
  selectedSegmentId: string | null;
  selectedZoomId: string | null;
  selectedCaptionId: string | null;
  hydrate: () => Promise<void>;
  setProjectName: (name: string) => void;
  setRecording: (blob: Blob, metadata: Partial<Project["media"]>) => Promise<void>;
  deleteRecording: () => Promise<void>;
  setCurrentTime: (time: number) => void;
  setPlaying: (isPlaying: boolean) => void;
  setMediaDuration: (duration: number) => void;
  addSegment: (start: number, end: number) => void;
  updateSegment: (id: string, patch: Partial<Segment>) => void;
  deleteSegment: (id: string) => void;
  splitSegment: (id: string, time: number) => void;
  selectSegment: (id: string | null) => void;
  addZoom: (time: number) => void;
  updateZoom: (id: string, patch: Partial<ZoomKeyframe>) => void;
  deleteZoom: (id: string) => void;
  selectZoom: (id: string | null) => void;
  addCaption: (time: number) => void;
  updateCaption: (id: string, patch: Partial<CaptionCue>) => void;
  deleteCaption: (id: string) => void;
  selectCaption: (id: string | null) => void;
  updateStyle: (patch: ProjectStylePatch) => void;
  updateExportSettings: (patch: Partial<ExportSettings>) => void;
  save: () => Promise<void>;
}

const replaceMediaUrl = (url: string | null) => {
  if (!url) return null;
  return url;
};

export const useEditorStore = create<EditorState>((set, get) => ({
  project: createDefaultProject(),
  mediaBlob: null,
  mediaUrl: null,
  currentTime: 0,
  isPlaying: false,
  recordingSavedAt: null,
  projectSavedAt: null,
  selectedSegmentId: null,
  selectedZoomId: null,
  selectedCaptionId: null,

  hydrate: async () => {
    const projects = await loadProjects();
    const storedProject = projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? createDefaultProject();
    const project = setMediaDuration(storedProject, storedProject.media.duration);
    const blob = project.media.blobId ? await loadBlob(project.media.blobId) : null;
    const mediaUrl = blob ? URL.createObjectURL(blob) : null;
    set({ project, mediaBlob: blob ?? null, mediaUrl });
  },

  setProjectName: (name) => set(({ project }) => ({ project: touch({ ...project, name }) })),

  setRecording: async (blob, metadata) => {
    const blobId = `blob_${crypto.randomUUID()}`;
    await saveBlob(blobId, blob);
    set(({ project, mediaUrl }) => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      const next = setMediaDuration(
        touch({
          ...project,
          media: {
            ...project.media,
            ...metadata,
            blobId,
            fileName: metadata.fileName ?? "recording.webm",
            mimeType: blob.type,
            hasAudio: metadata.hasAudio ?? project.media.hasAudio
          }
        }),
        metadata.duration ?? project.media.duration
      );
      const nextUrl = replaceMediaUrl(URL.createObjectURL(blob));
      void saveProject(next);
      return { project: next, mediaBlob: blob, mediaUrl: nextUrl, recordingSavedAt: Date.now() };
    });
  },

  deleteRecording: async () => {
    const { project, mediaUrl } = get();
    const next = clearProjectRecording(project);
    if (project.media.blobId) await deleteBlob(project.media.blobId);
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    await saveProject(next);
    set({
      project: next,
      mediaBlob: null,
      mediaUrl: null,
      currentTime: 0,
      isPlaying: false,
      selectedSegmentId: null,
      selectedZoomId: null,
      selectedCaptionId: null
    });
  },

  setCurrentTime: (currentTime) => set({ currentTime }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setMediaDuration: (duration) => set(({ project }) => ({ project: setMediaDuration(project, duration) })),
  addSegment: (start, end) =>
    set(({ project }) => {
      const next = addSegment(project, start, end);
      const newSegment = next.segments.find((segment) => !project.segments.some((existing) => existing.id === segment.id));
      return {
        project: next,
        selectedSegmentId: newSegment?.id ?? null,
        selectedZoomId: null,
        selectedCaptionId: null
      };
    }),
  updateSegment: (id, patch) => set(({ project }) => ({ project: updateSegment(project, id, patch) })),
  deleteSegment: (id) =>
    set(({ project, selectedSegmentId }) => ({
      project: deleteSegment(project, id),
      selectedSegmentId: selectedSegmentId === id ? null : selectedSegmentId
    })),
  splitSegment: (id, time) => set(({ project }) => ({ project: splitSegment(project, id, time) })),
  selectSegment: (selectedSegmentId) => set({ selectedSegmentId, selectedZoomId: null, selectedCaptionId: null }),
  addZoom: (time) =>
    set(({ project }) => {
      const next = addZoomKeyframe(project, time);
      const newZoom = next.zoomKeyframes.find((zoom) => !project.zoomKeyframes.some((existing) => existing.id === zoom.id));
      return {
        project: next,
        selectedZoomId: newZoom?.id ?? null,
        selectedSegmentId: null,
        selectedCaptionId: null
      };
    }),
  updateZoom: (id, patch) => set(({ project }) => ({ project: updateZoomKeyframe(project, id, patch) })),
  deleteZoom: (id) => set(({ project }) => ({ project: deleteZoomKeyframe(project, id), selectedZoomId: null })),
  selectZoom: (selectedZoomId) => set({ selectedZoomId, selectedSegmentId: null, selectedCaptionId: null }),
  addCaption: (time) =>
    set(({ project }) => {
      const next = addCaption(project, time);
      return {
        project: next,
        selectedCaptionId: next.captions.at(-1)?.id ?? null,
        selectedSegmentId: null,
        selectedZoomId: null
      };
    }),
  updateCaption: (id, patch) => set(({ project }) => ({ project: updateCaption(project, id, patch) })),
  deleteCaption: (id) => set(({ project }) => ({ project: deleteCaption(project, id), selectedCaptionId: null })),
  selectCaption: (selectedCaptionId) => set({ selectedCaptionId, selectedSegmentId: null, selectedZoomId: null }),
  updateStyle: (patch) => set(({ project }) => ({ project: updateStyle(project, patch) })),
  updateExportSettings: (patch) => set(({ project }) => ({ project: updateExportSettings(project, patch) })),
  save: async () => {
    await saveProject(get().project);
    set({ projectSavedAt: Date.now() });
  }
}));
