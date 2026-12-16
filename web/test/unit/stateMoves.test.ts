import { describe, expect, it } from "vitest";

const keys = [
  { t: 600, name: "" },
  { t: 1000, name: "big", easing: "spring" },
  { t: 2000, name: "big" },
  { t: 2400, name: "" },
];

describe("state keys as bars", () => {
  it("reads bars and writes the same keys back", () => {
    const plan = readMoves(keys);

    expect(plan.moves).toMatchObject([
      { from: 600, to: 1000, name: "big" },
      { from: 2000, to: 2400, name: "" },
    ]);
    expect(writeMoves(plan)).toEqual(keys);

    const held = [{ t: 0, name: "" }, ...keys, { t: 5000, name: "" }];

    expect(writeMoves(readMoves(held))).toEqual(held);
  });

  it("places a state between bars, shrinking to fit", () => {
    const plan = placeMove(readMoves(keys), "small", 1800);

    expect(plan.moves[1]).toMatchObject({ from: 1800, to: 2000 });
    expect(writeMoves(plan).map((key) => key.name)).toEqual([
      "",
      "big",
      "big",
      "small",
      "",
    ]);
  });

  it("stops a dragged bar at its neighbour, keeping its length", () => {
    const { moves } = dragMove(readMoves(keys), 0, 1300);

    expect(moves[0]).toMatchObject({ from: 1600, to: 2000 });
  });

  it("drops a bar that no longer changes anything", () => {
    expect(writeMoves(removeMove(readMoves(keys), 0))).toEqual([]);
  });
});
