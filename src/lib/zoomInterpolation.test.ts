import { describe, expect, it } from "vitest";
import { ZoomKeyframe } from "../types/project";
import { zoomAmountAtTime, zoomTransformAtTime, zoomTransitionDuration } from "./zoomInterpolation";

const zoom: ZoomKeyframe = {
  id: "zoom",
  time: 2,
  duration: 3,
  x: 25,
  y: 75,
  scale: 2,
  easing: "linear"
};

describe("zoom interpolation", () => {
  it("ramps in, holds, and ramps out", () => {
    const transition = zoomTransitionDuration(zoom);

    expect(zoomAmountAtTime(zoom, zoom.time)).toBe(0);
    expect(zoomAmountAtTime(zoom, zoom.time + transition / 2)).toBeCloseTo(0.5);
    expect(zoomAmountAtTime(zoom, zoom.time + transition)).toBe(1);
    expect(zoomAmountAtTime(zoom, zoom.time + zoom.duration / 2)).toBe(1);
    expect(zoomAmountAtTime(zoom, zoom.time + zoom.duration - transition / 2)).toBeCloseTo(0.5);
    expect(zoomAmountAtTime(zoom, zoom.time + zoom.duration)).toBe(0);
  });

  it("interpolates scale and target around the center", () => {
    const transition = zoomTransitionDuration(zoom);
    const transform = zoomTransformAtTime(zoom, zoom.time + transition / 2);

    expect(transform.scale).toBeCloseTo(1.5);
    expect(transform.x).toBeCloseTo(37.5);
    expect(transform.y).toBeCloseTo(62.5);
  });
});
