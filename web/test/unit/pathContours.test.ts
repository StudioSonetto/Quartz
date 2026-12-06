import { describe, expect, it } from "vitest";
import path from "~/modules/core/components/path/data";

const pts = [
  { x: 0, y: 0, mode: "corner" },
  { x: 9, y: 0, mode: "corner" },
];

describe("core.path migrate", () => {
  it("migrates one outline to contours, keeping non-zero", () => {
    expect(path.migrate({ points: pts, closed: true })).toEqual({
      contours: [{ points: pts, closed: true }],
      fillRule: "nonzero",
    });
  });

  it("migrates an empty path to no contours", () => {
    expect(path.migrate({ points: [], closed: false })).toEqual({
      contours: [],
      fillRule: "nonzero",
    });
  });

  it("leaves contour data alone, dropping stray points", () => {
    const data = { contours: [], fillRule: "evenodd", points: [], closed: false };

    expect(path.migrate(data)).toEqual({ contours: [], fillRule: "evenodd" });
  });

  it("defaults new paths to even-odd", () => {
    expect(path.defaultData()).toEqual({ contours: [], fillRule: "evenodd" });
  });
});
