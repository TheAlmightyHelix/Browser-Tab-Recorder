import { ZoomKeyframe } from "../types/project";

export interface ZoomTransform {
  scale: number;
  x: number;
  y: number;
  amount: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const zoomTransitionDuration = (zoom: Pick<ZoomKeyframe, "duration">) =>
  Math.max(0, Math.min(0.85, zoom.duration * 0.4));

export const easeAmount = (value: number, easing: ZoomKeyframe["easing"]) => {
  const progress = clamp(value, 0, 1);
  if (easing === "linear") return progress;
  return progress * progress * progress * (progress * (progress * 6 - 15) + 10);
};

export const zoomAmountAtTime = (zoom: ZoomKeyframe, time: number) => {
  if (zoom.disabled || zoom.duration <= 0 || zoom.scale <= 1) return 0;
  const start = zoom.time;
  const end = zoom.time + zoom.duration;
  if (time < start || time > end) return 0;

  const transition = zoomTransitionDuration(zoom);
  if (transition <= 0) return 1;
  const local = time - start;
  const remaining = end - time;
  const ramp = Math.min(1, local / transition, remaining / transition);
  return easeAmount(ramp, zoom.easing);
};

export const zoomTransformAtTime = (zoom: ZoomKeyframe, time: number): ZoomTransform => {
  const amount = zoomAmountAtTime(zoom, time);
  return {
    scale: 1 + (zoom.scale - 1) * amount,
    x: 50 + (zoom.x - 50) * amount,
    y: 50 + (zoom.y - 50) * amount,
    amount
  };
};

export const activeZoomTransformAtTime = (zooms: ZoomKeyframe[], time: number): ZoomTransform & { zoom: ZoomKeyframe | null } => {
  const zoom =
    [...zooms]
      .filter((item) => !item.disabled && item.time <= time && time <= item.time + item.duration)
      .sort((a, b) => b.time - a.time)[0] ?? null;

  if (!zoom) return { zoom: null, scale: 1, x: 50, y: 50, amount: 0 };
  return { zoom, ...zoomTransformAtTime(zoom, time) };
};
