import { describe, expect, it } from "vitest";
import {
  gapPairs,
  gapSnap,
  relatedIds,
  resolveSpacedSnap,
  type SnapLine,
} from "~/utils/snapping";

// Set logic that stays plausible while wrong: exclude self, descendants and
// ancestors but keep siblings, or dragging breaks only inside nested groups.
describe("relatedIds", () => {
  const nodes = [
    { id: "root", path: "root" },
    { id: "g", path: "root.ng" },
    { id: "a", path: "root.ng.na" },
    { id: "b", path: "root.ng.nb" },
    { id: "c", path: "root.nc" },
  ];

  it("excludes a moving node, its descendants and its ancestors", () => {
    const got = relatedIds(nodes, ["g"]);
    expect([...got].sort()).toEqual(["a", "b", "g", "root"]);
  });

  it("leaves unrelated siblings snappable", () => {
    const got = relatedIds(nodes, ["a"]);
    expect(got.has("a")).toBe(true); // self
    expect(got.has("g")).toBe(true); // ancestor
    expect(got.has("root")).toBe(true); // ancestor
    expect(got.has("b")).toBe(false); // sibling — stays a target
    expect(got.has("c")).toBe(false); // unrelated branch
  });
});

describe("gap snapping", () => {
  const rect = (left: number, width = 100, top = 0): Rect => ({
    left,
    top,
    width,
    height: 50,
  });
  const A = rect(0);
  const B = rect(140);
  const C = rect(280);

  it("pairs only adjacent boxes", () => {
    const gaps = gapPairs([A, B, C], "x").map((p) => p.gap);
    expect(gaps).toEqual([40, 40]);
  });

  it("ignores boxes in another row", () => {
    expect(gapPairs([A, B, C, rect(0, 100, 200)], "x")).toHaveLength(2);
  });

  it("measures from a card, not from what is nested in it", () => {
    const pairs = gapPairs([A, rect(20, 60), B, rect(160, 60)], "x");
    expect(pairs.map((p) => [p.a, p.b])).toEqual([[A, B]]);
  });

  it("extends a row by the same gap", () => {
    expect(gapSnap(rect(285), gapPairs([A, B], "x"), "x", 10, [A, B])).toEqual({
      delta: -5,
      marks: [
        { axis: "x", from: 100, to: 140, at: 25 },
        { axis: "x", from: 240, to: 280, at: 25 },
      ],
    });
  });

  it("extends a column upwards by the same gap", () => {
    const others = [rect(0, 100, 200), rect(0, 100, 290)];
    const pairs = gapPairs(others, "y");
    expect(gapSnap(rect(0, 100, 107), pairs, "y", 10, others)).toEqual({
      delta: 3,
      marks: [
        { axis: "y", from: 250, to: 290, at: 50 },
        { axis: "y", from: 160, to: 200, at: 50 },
      ],
    });
  });

  it("centres between two neighbours", () => {
    const others = [A, rect(300)];
    const pairs = gapPairs(others, "x");
    expect(gapSnap(rect(145), pairs, "x", 10, others)).toEqual({
      delta: 5,
      marks: [
        { axis: "x", from: 100, to: 150, at: 25 },
        { axis: "x", from: 250, to: 300, at: 25 },
      ],
    });
  });

  it("skips a between gap narrower than the box", () => {
    const others = [A, rect(300)];
    const pairs = gapPairs(others, "x");
    expect(gapSnap(rect(70, 250), pairs, "x", 10, others)).toBeNull();
  });

  it("ignores pairs outside the box's row", () => {
    const others = [A, B];
    const pairs = gapPairs(others, "x");
    expect(gapSnap(rect(285, 100, 500), pairs, "x", 10, others)).toBeNull();
  });

  it("returns null beyond the threshold", () => {
    const others = [A, B];
    const pairs = gapPairs(others, "x");
    expect(gapSnap(rect(300), pairs, "x", 10, others)).toBeNull();
  });

  const spaced = (pos: number) =>
    resolveSpacedSnap(
      rect(285),
      [{ axis: "x", pos }],
      { x: gapPairs([A, B], "x"), y: [] },
      10,
      [A, B],
    );

  it("an edge line wins a tie with a gap", () => {
    const got = spaced(290);
    expect(got.left).toBe(290);
    expect(got.matched).toHaveLength(1);
    expect(got.gaps).toEqual([]);
  });

  it("a nearer gap beats an edge line", () => {
    const got = spaced(293);
    expect(got.left).toBe(280);
    expect(got.matched).toEqual([]);
    expect(got.gaps).toHaveLength(2);
  });

  const snapAmong = (box: Rect, others: Rect[], lines: SnapLine[] = []) => {
    const pairs = { x: gapPairs(others, "x"), y: gapPairs(others, "y") };
    return resolveSpacedSnap(box, lines, pairs, 10, others);
  };

  it("does not measure the new gap through another box", () => {
    const card = rect(300, 300);
    const nested = [rect(320, 60), rect(440, 120)];
    const got = snapAmong(rect(626, 137), [card, ...nested]);
    expect(got).toMatchObject({ left: 626, gaps: [] });
  });

  it("lets go of a row once an edge line moves the box out of it", () => {
    const got = snapAmong(rect(285, 100, 43), [A, B], [{ axis: "y", pos: 50 }]);
    expect(got).toMatchObject({ left: 285, top: 50, gaps: [] });
  });

  it("lets go of a row once a column gap moves the box out of it", () => {
    const column = [rect(280, 100, 131), rect(280, 100, 211)];
    const got = snapAmong(rect(285, 100, 42), [A, B, ...column]);
    expect(got).toMatchObject({ left: 285, top: 51 });
    expect(got.gaps.map((g) => g.axis)).toEqual(["y", "y"]);
  });
});
