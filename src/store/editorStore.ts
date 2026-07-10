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
  migrateProjectAssets,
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
  cameraBlob: Blob | null;
  cameraUrl: string | null;
  currentTime: number;
  isPlaying: boolean;
  recordingSavedAt: number | null;
  projectSavedAt: number | null;
  undoStack: Project[];
  redoStack: Project[];
  canUndo: boolean;
  canRedo: boolean;
  selectedSegmentId: string | null;
  selectedZoomId: string | null;
  selectedCaptionId: string | null;
  hydrate: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  beginTimelineEdit: () => void;
  endTimelineEdit: () => void;
  setProjectName: (name: string) => void;
  setRecording: (
    blob: Blob,
    metadata: Partial<Project["media"]>,
    camera?: { blob: Blob; metadata: Partial<Project["media"]> }
  ) => Promise<void>;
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
}

const HISTORY_LIMIT = 100;

const replaceMediaUrl = (url: string | null) => {
  if (!url) return null;
  return url;
};

export const useEditorStore = create<EditorState>((set, get) => {
  let historyBatchBase: Project | null = null;

  const persistProject = (project: Project) => {
    void saveProject(project)
      .then(() => {
        if (get().project === project) set({ projectSavedAt: Date.now() });
      })
      .catch((error) => {
        console.error("Unable to autosave project.", error);
      });
  };

  const commitProject = (next: Project, patch: Partial<EditorState> = {}) => {
    const { project, undoStack } = get();
    if (next === project) {
      if (Object.keys(patch).length > 0) set(patch);
      return;
    }

    if (historyBatchBase) {
      set({ ...patch, project: next });
      return;
    }

    const nextUndoStack = [...undoStack, project].slice(-HISTORY_LIMIT);
    set({
      ...patch,
      project: next,
      undoStack: nextUndoStack,
      redoStack: [],
      canUndo: nextUndoStack.length > 0,
      canRedo: false
    });
    persistProject(next);
  };

  const replaceProjectWithoutHistory = (next: Project, patch: Partial<EditorState> = {}) => {
    const { project } = get();
    if (next === project) {
      if (Object.keys(patch).length > 0) set(patch);
      return;
    }

    set({ ...patch, project: next });
    persistProject(next);
  };

  return {
    project: createDefaultProject(),
    mediaBlob: null,
    mediaUrl: null,
    cameraBlob: null,
    cameraUrl: null,
    currentTime: 0,
    isPlaying: false,
    recordingSavedAt: null,
    projectSavedAt: null,
    undoStack: [],
    redoStack: [],
    canUndo: false,
    canRedo: false,
    selectedSegmentId: null,
    selectedZoomId: null,
    selectedCaptionId: null,

  hydrate: async () => {
    const projects = await loadProjects();
    const storedProject = projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? createDefaultProject();
    const project = setMediaDuration(migrateProjectAssets(storedProject), storedProject.media.duration);
    const screenAsset = project.assets.screenVideo;
    const blobId = screenAsset?.blobId ?? project.media.blobId;
    const cameraBlobId = project.assets.cameraVideo?.blobId;
    const [blob, cameraBlob] = await Promise.all([blobId ? loadBlob(blobId) : null, cameraBlobId ? loadBlob(cameraBlobId) : null]);
    const mediaUrl = blob ? URL.createObjectURL(blob) : null;
    const cameraUrl = cameraBlob ? URL.createObjectURL(cameraBlob) : null;
    set({
      project,
      mediaBlob: blob ?? null,
      mediaUrl,
      cameraBlob: cameraBlob ?? null,
      cameraUrl,
      undoStack: [],
      redoStack: [],
      canUndo: false,
      canRedo: false
    });
  },

  undo: () => {
    const { project, undoStack, redoStack } = get();
    const previous = undoStack.at(-1);
    if (!previous) return;

    const nextUndoStack = undoStack.slice(0, -1);
    const nextRedoStack = [...redoStack, project].slice(-HISTORY_LIMIT);
    set({
      project: previous,
      undoStack: nextUndoStack,
      redoStack: nextRedoStack,
      canUndo: nextUndoStack.length > 0,
      canRedo: nextRedoStack.length > 0,
      selectedSegmentId: null,
      selectedZoomId: null,
      selectedCaptionId: null
    });
    persistProject(previous);
  },

  redo: () => {
    const { project, undoStack, redoStack } = get();
    const next = redoStack.at(-1);
    if (!next) return;

    const nextUndoStack = [...undoStack, project].slice(-HISTORY_LIMIT);
    const nextRedoStack = redoStack.slice(0, -1);
    set({
      project: next,
      undoStack: nextUndoStack,
      redoStack: nextRedoStack,
      canUndo: nextUndoStack.length > 0,
      canRedo: nextRedoStack.length > 0,
      selectedSegmentId: null,
      selectedZoomId: null,
      selectedCaptionId: null
    });
    persistProject(next);
  },

  beginTimelineEdit: () => {
    historyBatchBase ??= get().project;
  },

  endTimelineEdit: () => {
    if (!historyBatchBase) return;
    const base = historyBatchBase;
    historyBatchBase = null;
    const { project, undoStack } = get();
    if (project === base) return;
    const nextUndoStack = [...undoStack, base].slice(-HISTORY_LIMIT);
    set({
      undoStack: nextUndoStack,
      redoStack: [],
      canUndo: nextUndoStack.length > 0,
      canRedo: false
    });
    persistProject(project);
  },

  setProjectName: (name) => commitProject(touch({ ...get().project, name })),

  setRecording: async (blob, metadata, camera) => {
    const previousProject = get().project;
    const previousBlobIds = new Set(
      [previousProject.media.blobId, ...Object.values(previousProject.assets ?? {}).map((asset) => asset?.blobId)].filter(Boolean) as string[]
    );
    const blobId = `blob_${crypto.randomUUID()}`;
    await saveBlob(blobId, blob);
    const cameraBlobId = camera ? `blob_${crypto.randomUUID()}` : null;
    if (cameraBlobId && camera) await saveBlob(cameraBlobId, camera.blob);
    set(({ project, mediaUrl }) => {
      const cameraUrl = get().cameraUrl;
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      if (cameraUrl) URL.revokeObjectURL(cameraUrl);
      const replacementProject = clearProjectRecording(project);
      const next = setMediaDuration(
        touch({
          ...replacementProject,
          media: {
            ...replacementProject.media,
            ...metadata,
            blobId,
            fileName: metadata.fileName ?? "recording.webm",
            mimeType: blob.type,
            hasAudio: metadata.hasAudio ?? false
          },
          assets: {
            screenVideo: {
              role: "screenVideo",
              blobId,
              fileName: metadata.fileName ?? "recording.webm",
              mimeType: blob.type,
              duration: metadata.duration ?? 0,
              width: metadata.width ?? replacementProject.media.width,
              height: metadata.height ?? replacementProject.media.height,
              startOffset: 0,
              hasAudio: metadata.hasAudio ?? false
            },
            ...(cameraBlobId && camera
              ? {
                  cameraVideo: {
                    role: "cameraVideo" as const,
                    blobId: cameraBlobId,
                    fileName: camera.metadata.fileName ?? "camera.webm",
                    mimeType: camera.blob.type,
                    duration: camera.metadata.duration ?? metadata.duration ?? 0,
                    width: camera.metadata.width ?? 1280,
                    height: camera.metadata.height ?? 720,
                    startOffset: 0
                  }
                }
            : {})
          }
        }),
        metadata.duration ?? 0
      );
      const nextUrl = replaceMediaUrl(URL.createObjectURL(blob));
      const nextCameraUrl = camera ? replaceMediaUrl(URL.createObjectURL(camera.blob)) : null;
      const staleBlobIds = [...previousBlobIds].filter((existingBlobId) => existingBlobId !== blobId && existingBlobId !== cameraBlobId);
      if (staleBlobIds.length > 0) {
        void Promise.all(staleBlobIds.map((existingBlobId) => deleteBlob(existingBlobId))).catch((error) => {
          console.error("Unable to delete replaced recording blobs.", error);
        });
      }
      persistProject(next);
      return {
        project: next,
        mediaBlob: blob,
        mediaUrl: nextUrl,
        cameraBlob: camera?.blob ?? null,
        cameraUrl: nextCameraUrl,
        recordingSavedAt: Date.now(),
        currentTime: 0,
        isPlaying: false,
        undoStack: [],
        redoStack: [],
        canUndo: false,
        canRedo: false,
        selectedSegmentId: null,
        selectedZoomId: null,
        selectedCaptionId: null
      };
    });
  },

  deleteRecording: async () => {
    const { project, mediaUrl, cameraUrl } = get();
    const next = clearProjectRecording(project);
    const blobIds = new Set(
      [project.media.blobId, ...Object.values(project.assets ?? {}).map((asset) => asset?.blobId)].filter(Boolean) as string[]
    );
    await Promise.all([...blobIds].map((blobId) => deleteBlob(blobId)));
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    if (cameraUrl) URL.revokeObjectURL(cameraUrl);
    await saveProject(next);
    set({
      project: next,
      mediaBlob: null,
      mediaUrl: null,
      cameraBlob: null,
      cameraUrl: null,
      currentTime: 0,
      isPlaying: false,
      projectSavedAt: Date.now(),
      undoStack: [],
      redoStack: [],
      canUndo: false,
      canRedo: false,
      selectedSegmentId: null,
      selectedZoomId: null,
      selectedCaptionId: null
    });
  },

  setCurrentTime: (currentTime) => set({ currentTime }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setMediaDuration: (duration) => {
    const project = get().project;
    if (Math.abs(project.media.duration - duration) < 0.01) return;
    replaceProjectWithoutHistory(setMediaDuration(project, duration));
  },
  addSegment: (start, end) =>
    {
      const project = get().project;
      const next = addSegment(project, start, end);
      const newSegment = next.segments.find((segment) => !project.segments.some((existing) => existing.id === segment.id));
      commitProject(next, {
        selectedSegmentId: newSegment?.id ?? null,
        selectedZoomId: null,
        selectedCaptionId: null
      });
    },
  updateSegment: (id, patch) => commitProject(updateSegment(get().project, id, patch)),
  deleteSegment: (id) => {
    const { project, selectedSegmentId } = get();
    commitProject(deleteSegment(project, id), {
      selectedSegmentId: selectedSegmentId === id ? null : selectedSegmentId
    });
  },
  splitSegment: (id, time) => commitProject(splitSegment(get().project, id, time)),
  selectSegment: (selectedSegmentId) => set({ selectedSegmentId, selectedZoomId: null, selectedCaptionId: null }),
  addZoom: (time) =>
    {
      const project = get().project;
      const next = addZoomKeyframe(project, time);
      const newZoom = next.zoomKeyframes.find((zoom) => !project.zoomKeyframes.some((existing) => existing.id === zoom.id));
      commitProject(next, {
        selectedZoomId: newZoom?.id ?? null,
        selectedSegmentId: null,
        selectedCaptionId: null
      });
    },
  updateZoom: (id, patch) => commitProject(updateZoomKeyframe(get().project, id, patch)),
  deleteZoom: (id) => commitProject(deleteZoomKeyframe(get().project, id), { selectedZoomId: null }),
  selectZoom: (selectedZoomId) => set({ selectedZoomId, selectedSegmentId: null, selectedCaptionId: null }),
  addCaption: (time) =>
    {
      const project = get().project;
      const next = addCaption(project, time);
      const newCaption = next.captions.find((caption) => !project.captions.some((existing) => existing.id === caption.id));
      commitProject(next, {
        selectedCaptionId: newCaption?.id ?? null,
        selectedSegmentId: null,
        selectedZoomId: null
      });
    },
  updateCaption: (id, patch) => commitProject(updateCaption(get().project, id, patch)),
  deleteCaption: (id) => commitProject(deleteCaption(get().project, id), { selectedCaptionId: null }),
  selectCaption: (selectedCaptionId) => set({ selectedCaptionId, selectedSegmentId: null, selectedZoomId: null }),
  updateStyle: (patch) => commitProject(updateStyle(get().project, patch)),
  updateExportSettings: (patch) => commitProject(updateExportSettings(get().project, patch))
  };
});
