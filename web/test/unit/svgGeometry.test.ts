import { describe, expect, it } from "vitest";
import {
  IDENTITY,
  apply,
  ellipseToContours,
  multiply,
  parseTransform,
  pathToContours,
  polyToContours,
  rectToContours,
} from "~/utils/svgGeometry";

const close = (p: { x: number; y: number }) => ({
  x: Math.round(p.x * 1000) / 1000,
  y: Math.round(p.y * 1000) / 1000,
});

describe("svg transforms", () => {
  it("composes parent transforms first", () => {
    const m = multiply(
      parseTransform("translate(10 0)"),
      parseTransform("scale(2)"),
    );

    expect(apply(m, { x: 1, y: 1 })).toEqual({ x: 12, y: 2 });
  });

  it("parses chained and comma transforms", () => {
    const m = parseTransform("translate(5,5) rotate(90)");

    expect(close(apply(m, { x: 1, y: 0 }))).toEqual({ x: 5, y: 6 });
  });

  it("treats a missing transform as identity", () => {
    expect(parseTransform(null)).toEqual(IDENTITY);
  });
});

describe("svg paths", () => {
  it("splits subpaths into contours and closes them", () => {
    const c = pathToContours("M0 0 H10 V10 H0 Z M3 3 h4 v4 h-4 z", IDENTITY);

    expect(c.map((o) => [o.points.length, o.closed])).toEqual([
      [4, true],
      [4, true],
    ]);
  });

  it("merges a repeated closing point", () => {
    const [c] = pathToContours("M0 0 L10 0 L10 10 L0 0 Z", IDENTITY);

    expect(c!.points).toHaveLength(3);
  });

  it("turns curves into handles and arcs into cubics", () => {
    const [c] = pathToContours("M0 0 C 0 5 5 10 10 10", IDENTITY);

    expect(c!.points[0]!.out).toEqual({ x: 0, y: 5 });
    expect(c!.points[1]!.in).toEqual({ x: -5, y: 0 });

    const [arc] = pathToContours("M0 0 A5 5 0 0 1 10 0", IDENTITY);

    expect(arc!.points.length).toBeGreaterThan(1);
  });

  it("applies the matrix to points and handles", () => {
    const [c] = pathToContours(
      "M0 0 C 0 5 5 10 10 10",
      parseTransform("scale(2)"),
    );

    expect(c!.points[1]).toMatchObject({ x: 20, y: 20, in: { x: -10, y: 0 } });
  });

  it("raises quadratics to cubics", () => {
    const [c] = pathToContours("M0 0 Q 5 10 10 0", IDENTITY);

    expect(close(c!.points[0]!.out!)).toEqual({ x: 3.333, y: 6.667 });
  });
});

describe("svg primitives", () => {
  it("builds an ellipse from four curves", () => {
    const [c] = ellipseToContours(5, 5, 5, 5, IDENTITY);

    expect(c!.points).toHaveLength(4);
    expect(c!.closed).toBe(true);
  });

  it("builds polylines and polygons", () => {
    expect(polyToContours("0,0 10,0 10,10", true, IDENTITY)[0]).toMatchObject({
      closed: true,
    });
    expect(polyToContours("0 0 10 0", false, IDENTITY)[0]!.points).toHaveLength(
      2,
    );
  });

  it("builds sharp and rounded rects", () => {
    expect(rectToContours(0, 0, 10, 5, 0, 0, IDENTITY)[0]!.points).toHaveLength(
      4,
    );
    expect(rectToContours(0, 0, 10, 5, 2, 2, IDENTITY)[0]!.points).toHaveLength(
      8,
    );
  });
});
