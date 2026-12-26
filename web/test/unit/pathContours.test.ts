import { describe, expect, it } from "vitest";
import { dropStrays, removePoints, type Contour } from "~/utils/pathGeometry";

const sq = (x: number, y: number, s: number, closed: boolean): Contour => ({
  points: [
    { x, y, mode: "corner" },
    { x: x + s, y, mode: "corner" },
    { x: x + s, y: y + s, mode: "corner" },
    { x, y: y + s, mode: "corner" },
  ],
  closed,
});

describe("contour geometry", () => {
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
});
