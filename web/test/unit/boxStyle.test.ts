import { describe, expect, it } from "vitest";
import {
  boxStyle,
  groupLayerStyle,
  positionAt,
  refitPosition,
  visualShift,
  visualCentre,
  visualTransform,
} from "~/utils/boxStyle";

const base = {
  position: { x: 0, y: 0, z: 0 },
  rotation: 0,
  scale: 1,
};

describe("visualTransform", () => {
  it("pivots rotation and scale on the centre after the offset", () => {
    expect(
      visualTransform({ offset: { x: 10, y: -4 }, rotation: 30, scale: 1.5 }),
    ).toBe(
      "translate(10px, -4px) translate(50%, 50%) rotate(30deg) " +
        "scale(1.5) translate(-50%, -50%)",
    );
  });
});

describe("boxStyle", () => {
  it("render scale is applied before the centre pivot", () => {
    expect(boxStyle(base, 0.5).transform).toMatch(/^scale\(0\.5\) translate\(/);
  });

  it("carries opacity, defaulting to 1 when absent", () => {
    expect(boxStyle({ ...base, opacity: 0.3 }, 1).opacity).toBe(0.3);
    expect(boxStyle(base, 1).opacity).toBe(1);
  });
});

describe("visual centre", () => {
  it("round-trips centre and position", () => {
    const offset = { x: 8, y: -6 };
    const size = { width: 200, height: 80 };
    const centre = visualCentre({ x: 100, y: 50 }, offset, size);

    expect(centre).toEqual({ x: 208, y: 84 });
    expect(positionAt(centre, offset, size)).toEqual({ x: 100, y: 50 });
  });
});

describe("groupLayerStyle", () => {
  const position = { x: 0, y: 0 };

  it("adds no stacking context at rest", () => {
    const style = groupLayerStyle(position, { x: 0, y: 0 }, 1, 0.5);

    expect(style).not.toHaveProperty("transform");
    expect(style).not.toHaveProperty("opacity");
  });

  it("translates by the scaled offset and fades", () => {
    expect(groupLayerStyle(position, { x: 10, y: 4 }, 0.5, 0.5)).toMatchObject({
      transform: "translate(5px, 2px)",
      opacity: 0.5,
    });
  });
});

describe("refitPosition", () => {
  it("keeps a scaled shape still when its path grows right", () => {
    const next = refitPosition({
      position: { x: 100, y: 100 },
      offset: { x: 0, y: 0 },
      size: { width: 100, height: 50 },
      next: { width: 140, height: 50 },
      shift: { x: 0, y: 0 },
      scale: 2,
      rotation: 0,
    });

    expect(next).toEqual({ x: 120, y: 100 });
  });

  it("matches the unscaled shift at scale 1", () => {
    const next = refitPosition({
      position: { x: 100, y: 100 },
      offset: { x: 0, y: 0 },
      size: { width: 100, height: 50 },
      next: { width: 90, height: 50 },
      shift: { x: 10, y: 0 },
      scale: 1,
      rotation: 0,
    });

    expect(next).toEqual({ x: 110, y: 100 });
  });
});

describe("visualShift", () => {
  it("adds the offset and the centre-scale growth", () => {
    expect(visualShift({ x: 5, y: 0 }, { width: 100, height: 40 }, 2)).toEqual({
      x: -45,
      y: -20,
    });
  });
});
