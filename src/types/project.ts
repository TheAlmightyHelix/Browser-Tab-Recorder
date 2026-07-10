export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:3";
export type ExportFormat = "mp4" | "webm";
export type QualityPreset = "draft" | "balanced" | "high";
export type WebcamCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface MediaAsset {
  blobId: string | null;
  fileName: string | null;
  mimeType: string | null;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export type SourceAssetRole = "screenVideo" | "systemAudio" | "microphoneAudio" | "cameraVideo";

export interface SourceAsset {
  role: SourceAssetRole;
  blobId: string | null;
  fileName: string | null;
  mimeType: string | null;
  duration: number;
  width?: number;
  height?: number;
  sampleRate?: number;
  startOffset: number;
  hasAudio?: boolean;
}

export type ProjectAssets = Partial<Record<SourceAssetRole, SourceAsset>>;

export interface Segment {
  id: string;
  start: number;
  end: number;
  speed: number;
  muted?: boolean;
}

export interface ZoomKeyframe {
  id: string;
  time: number;
  duration: number;
  x: number;
  y: number;
  scale: number;
  easing: "linear" | "ease";
  disabled?: boolean;
}

export interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  fontSize?: number;
}

export interface ProjectStyle {
  aspectRatio: AspectRatio;
  background: string;
  padding: number;
  borderRadius: number;
  shadow: number;
  cursorSize: number;
  cameraOverlay: {
    corner: WebcamCorner;
    size: number;
    borderRadius: number;
    shadow: number;
  };
  webcam: {
    enabled: boolean;
    corner: WebcamCorner;
    size: number;
  };
}

export type ProjectStylePatch = Omit<Partial<ProjectStyle>, "webcam" | "cameraOverlay"> & {
  webcam?: Partial<ProjectStyle["webcam"]>;
  cameraOverlay?: Partial<ProjectStyle["cameraOverlay"]>;
};

export interface ExportSettings {
  format: ExportFormat;
  resolution: "720p" | "1080p" | "1440p";
  fps: 24 | 30 | 60;
  quality: QualityPreset;
}

export interface Project {
  id: string;
  name: string;
  updatedAt: string;
  media: MediaAsset;
  assets: ProjectAssets;
  segments: Segment[];
  zoomKeyframes: ZoomKeyframe[];
  captions: CaptionCue[];
  style: ProjectStyle;
  exportSettings: ExportSettings;
}
