import { Project } from "../types/project";

export const createId = (prefix = "id") =>
  `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;

export const createDefaultProject = (): Project => ({
  id: createId("project"),
  name: "Untitled recording",
  updatedAt: new Date().toISOString(),
  media: {
    blobId: null,
    fileName: null,
    mimeType: null,
    duration: 0,
    width: 1920,
    height: 1080,
    hasAudio: false
  },
  assets: {},
  segments: [],
  zoomKeyframes: [],
  captions: [],
  style: {
    aspectRatio: "16:9",
    background: "#101214",
    padding: 72,
    borderRadius: 24,
    shadow: 36,
    cursorSize: 1.25,
    cameraOverlay: {
      corner: "bottom-right",
      size: 22,
      borderRadius: 999,
      shadow: 22
    },
    webcam: {
      enabled: false,
      corner: "bottom-right",
      size: 22
    }
  },
  exportSettings: {
    format: "mp4",
    resolution: "1080p",
    fps: 30,
    quality: "balanced"
  }
});
