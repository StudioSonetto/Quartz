import { describe, expect, it } from "vitest";
import {
  gapPairs,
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
