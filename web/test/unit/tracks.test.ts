import { describe, it, expect } from "vitest";

describe("upsertKey", () => {
  it("replaces the key already at that time rather than stacking a second one", () => {
    let out = upsertKey(
      undefined,
      "core.transform",
      ["position", "x"],
      500,
      40,
    );
    out = upsertKey(out, "core.transform", ["position", "x"], 500, 75);

    expect(out[0]!.keys).toEqual([{ t: 500, value: 75 }]);
  });

  it("keeps a key's easing when its value is re-keyed or it is dragged", () => {
    let out = upsertKey(
      undefined,
      "core.transform",
      ["position", "x"],
      500,
      40,
    );
    out = setKeyEasing(
      out,
      "core.transform",
      ["position", "x"],
      500,
      "ease-in",
    );
    out = upsertKey(out, "core.transform", ["position", "x"], 500, 75);
    out = moveTrackKey(out, "core.transform", ["position", "x"], 500, 900);

    expect(out[0]!.keys).toEqual([{ t: 900, value: 75, easing: "ease-in" }]);
  });

  it("does not mutate the tracks it was given", () => {
    const before: Track[] = [
      {
        type: "core.transform",
        path: ["position", "x"],
        keys: [{ t: 0, value: 0 }],
      },
    ];

    upsertKey(before, "core.transform", ["position", "x"], 500, 40);

    expect(before[0]!.keys).toHaveLength(1);
  });
});

describe("removeKey", () => {
  const tracks = [
    {
      type: "core.transform" as any,
      path: ["position", "x"],
      keys: [
        { t: 0, value: 0 },
        { t: 800, value: 50 },
      ],
    },
    {
      type: "core.typography" as any,
      path: ["size"],
      keys: [{ t: 0, value: 12 }],
    },
  ];

  it("drops the whole track once its last key goes, so the field stops sticking", () => {
    const out = removeKey(tracks, "core.typography" as any, ["size"], 0);

    expect(out).toHaveLength(1);
    expect(out[0]!.type).toBe("core.transform");
  });
});
