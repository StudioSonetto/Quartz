import { describe, expect, it } from "vitest";
import path from "~/modules/core/components/path/data";
import {
  contoursBounds,
  contoursToPath,
  dropStrays,
  nearestSegment,
  refitContours,
  removePoints,
  scaleContours,
  setLastClosed,
  type Contour,
} from "~/utils/pathGeometry";

const sq = (x: number, y: number, s: number, closed: boolean): Contour => ({
  points: [
    { x, y, mode: "corner" },
    { x: x + s, y, mode: "corner" },
    { x: x + s, y: y + s, mode: "corner" },
    { x, y: y + s, mode: "corner" },
  ],
  closed,
});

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
    const data = {
      contours: [],
      fillRule: "evenodd",
      points: [],
      closed: false,
    };

    expect(path.migrate(data)).toEqual({ contours: [], fillRule: "evenodd" });
  });

  it("defaults new paths to even-odd", () => {
    expect(path.defaultData()).toEqual({ contours: [], fillRule: "evenodd" });
  });
});

describe("contour geometry", () => {
  it("joins outlines into one d", () => {
    const d = contoursToPath([sq(0, 0, 10, true), sq(2, 2, 4, true)]);

    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
  });

  it("bounds and refit cover every outline", () => {
    const r = refitContours([sq(5, 5, 10, true), sq(20, 20, 5, true)]);

    expect([r.dx, r.dy]).toEqual([5, 5]);
    expect(contoursBounds(r.contours)).toEqual({
      left: 0,
      top: 0,
      width: 20,
      height: 20,
    });
  });

  it("scales every outline", () => {
    const out = scaleContours([sq(0, 0, 10, true), sq(2, 2, 4, true)], 2, 3);

    expect(out[1]!.points[2]).toMatchObject({ x: 12, y: 18 });
  });

  it("removes points across outlines without joining them", () => {
    const out = removePoints(
      [sq(0, 0, 10, true), sq(2, 2, 4, true)],
      new Set(["0:0", "1:1"]),
    );

    expect(out.map((c) => c.points.length)).toEqual([3, 3]);
    expect(out[1]!.points[0]).toMatchObject({ x: 2, y: 2 });
  });

  it("drops an outline left too small", () => {
    const out = removePoints(
      [sq(0, 0, 10, true), sq(2, 2, 4, true)],
      new Set(["1:0", "1:1"]),
    );

    expect(out).toHaveLength(1);
  });

  it("keeps an untouched two-point closed outline", () => {
    const lens = {
      ...sq(0, 0, 10, true),
      points: sq(0, 0, 10, true).points.slice(0, 2),
    };
    const out = removePoints([lens, sq(20, 0, 10, true)], new Set(["1:0"]));

    expect(out).toHaveLength(2);
  });

  it("drops only the pen's lone point when editing ends", () => {
    const lens = {
      ...sq(0, 0, 10, true),
      points: sq(0, 0, 10, true).points.slice(0, 2),
    };
    const stray = {
      points: [{ x: 1, y: 1, mode: "corner" as const }],
      closed: false,
    };

    expect(dropStrays([lens, stray])).toEqual([lens]);
  });

  it("finds the closing segment of a closed outline", () => {
    const hit = nearestSegment([sq(0, 0, 10, true), sq(20, 0, 10, true)], {
      x: 20,
      y: 5,
    });

    expect([hit!.contour, hit!.insertAt]).toEqual([1, 4]);
  });

  it("switches to even-odd when a second outline closes", () => {
    const data = {
      contours: [sq(0, 0, 10, true), sq(2, 2, 4, false)],
      fillRule: "nonzero" as const,
    };

    const out = setLastClosed(data, true);

    expect(out.fillRule).toBe("evenodd");
    expect(out.contours[1]!.closed).toBe(true);
  });

  it("keeps the rule when the first outline closes", () => {
    const out = setLastClosed(
      { contours: [sq(0, 0, 10, false)], fillRule: "nonzero" },
      true,
    );

    expect(out.fillRule).toBe("nonzero");
  });
});
