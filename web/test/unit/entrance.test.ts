import { describe, expect, it } from "vitest";

const plan = (start: string, ...moves: [number, number, string][]) => ({
  start,
  moves: moves.map(([from, to, name]) => ({ from, to, name })),
});
const enter = { delay: 200, length: 400 };

describe("an entrance on the timeline", () => {
  it("arrives in the pose the node began in, pushing later moves", () => {
    const { start, moves } = joinEnter(
      withEnter(plan("small", [300, 700, "big"], [900, 1000, ""]), enter),
    );

    expect(start).toBe("enter");
    expect(moves.map(({ from, to, name }) => [from, to, name])).toEqual([
      [200, 600, "small"],
      [600, 1000, "big"],
      [1200, 1300, ""],
    ]);
  });
});

it("keeps an entrance when the state it arrives in is removed", () => {
  const stateKeys = writeMoves(
    withEnter(plan("big", [1000, 1400, "wide"]), enter),
  );
  const [anim] = removeState(
    [{ type: "core.animation" as const, data: { stateKeys } }],
    "big",
  );

  expect(
    anim!.data.stateKeys.map(({ t, name }: StateKey) => [t, name]),
  ).toEqual([
    [200, "enter"],
    [600, ""],
    [1000, ""],
    [1400, "wide"],
  ]);
});

describe("an entrance on a looping node", () => {
  const stateKeys = [
    { t: 0, name: "enter" },
    { t: 400, name: "" },
  ];
  const spin = {
    type: "core.transform",
    path: ["rotation"],
    keys: [
      { t: 0, value: 0 },
      { t: 2000, value: 360 },
    ],
  };
  const data = { loop: "on", tracks: [spin], stateKeys };

  it("plays once while the tracks loop over their own keys", () => {
    const at = (time: number) =>
      poseClock(stateKeys, time, loopTime(data, time));

    expect(loopTime(data, 2100)).toBe(100);
    expect([100, 400, 2100, 4100].map(at)).toEqual([100, 400, 400, 400]);
  });

  it("loops the moves after it, and nothing if there are none", () => {
    const after = [
      ...stateKeys,
      { t: 800, name: "big" },
      { t: 1200, name: "" },
    ];

    expect(keyRange({ stateKeys: after })).toMatchObject({
      first: 400,
      last: 1200,
    });
    expect(keyRange({ stateKeys })).toBeUndefined();
  });
});
