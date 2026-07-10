import { describe, expect, it } from "vitest";
import { createDefaultProject } from "../src/lib/defaultProject";
import { buildFramePlan, sourceTimeAtOutputTime } from "./renderV2";

describe("Render V2 frame planning", () => {
  it("maps output frames through clip speed changes deterministically", () => {
    const project = createDefaultProject();
    project.media.duration = 10;
    project.exportSettings.fps = 30;
    project.segments = [
      { id: "a", start: 1, end: 3, speed: 1 },
      { id: "b", start: 6, end: 8, speed: 2 }
    ];

    const plan = buildFramePlan(project, 10, 300);

    expect(plan).toHaveLength(90);
    expect(plan[0]).toMatchObject({ outputFrame: 1, outputTime: 0, sourceTime: 1, sourceFrame: 31 });
    expect(plan[59].sourceTime).toBeCloseTo(2.966, 2);
    expect(plan[60].sourceTime).toBeCloseTo(6, 5);
    expect(plan.at(-1)?.sourceTime).toBeCloseTo(7.933, 2);
  });

  it("maps timeline gaps out of the export", () => {
    const project = createDefaultProject();
    project.media.duration = 6;
    project.exportSettings.fps = 24;
    project.segments = [{ id: "kept", start: 2, end: 4, speed: 1 }];

    const plan = buildFramePlan(project, 6, 144);

    expect(plan).toHaveLength(48);
    expect(plan[0].sourceTime).toBe(2);
    expect(plan.at(-1)?.sourceTime).toBeCloseTo(3.958, 2);
  });

  it("computes source time from accumulated segment output time", () => {
    const sourceTime = sourceTimeAtOutputTime(
      [
        { id: "a", start: 0, end: 4, speed: 1, outputStart: 0, outputEnd: 4 },
        { id: "b", start: 5, end: 9, speed: 2, outputStart: 4, outputEnd: 6 }
      ],
      5
    );

    expect(sourceTime).toBe(7);
  });
});
