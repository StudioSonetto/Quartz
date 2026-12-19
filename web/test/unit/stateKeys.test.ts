import { describe, it, expect } from "vitest";

describe("stateAt", () => {
  it("sorts, so a key dragged past its neighbour still reads in time order", () => {
    const shuffled = [
      { t: 2000, name: "cold" },
      { t: 0, name: "" },
    ];

    expect(stateAt(shuffled, 1000)).toEqual({
      from: "",
      to: "cold",
      t: 0.5,
      span: 2000,
    });
  });
});

describe("scheduledData", () => {
  const base = {
    states: {
      hot: { overrides: { "core.layout": { padding: 10 } }, easing: "linear" },
    },
  };

  it("a key's own easing beats its state's", () => {
    const out = scheduledData(
      base,
      [
        { t: 0, name: "" },
        { t: 1000, name: "hot", easing: "ease-in" },
      ],
      500,
      "core.layout" as any,
      { padding: 0, gap: 4 },
    );

    expect(out.padding).toBeCloseTo(ease("ease-in", 0.5) * 10);
  });

  it("returning to base borrows the leaving state's easing, not linear", () => {
    const easedBase = {
      states: {
        hot: {
          overrides: { "core.layout": { padding: 100 } },
          easing: "ease-in",
        },
      },
    };

    const out = scheduledData(
      easedBase,
      [
        { t: 0, name: "hot" },
        { t: 1000, name: "" },
      ],
      500,
      "core.layout" as any,
      { padding: 0 },
    );

    expect(out.padding).toBeCloseTo(68.462, 2);
  });
});

describe("layer order", () => {
  it("lets an interactive state beat a scheduled one for the fields it names", () => {
    const base = {
      states: {
        hot: { overrides: { "core.layout": { padding: 10, gap: 1 } } },
        hover: { overrides: { "core.layout": { padding: 99 } } },
      },
    };

    const scheduled = scheduledData(
      base,
      [{ t: 0, name: "hot" }],
      0,
      "core.layout" as any,
      { padding: 0, gap: 0 },
    );

    const out = stateLook(
      "core.layout" as any,
      scheduled,
      overridesFor(base, "hover", "core.layout" as any),
    );

    expect(out.padding).toBe(99);
    // The scheduled state still owns what the hover does not name.
    expect(out.gap).toBe(1);
  });
});

describe("animationDuration", () => {
  it("counts state keys as well as tracks, so a scheduled state extends the slide", () => {
    const data = {
      tracks: [
        {
          type: "core.transform",
          path: ["position", "x"],
          keys: [{ t: 800, value: 5 }],
        },
      ],
      stateKeys: [{ t: 2800, name: "hot" }],
    };

    expect(animationDuration(data)).toBe(2800);
  });
});

describe("loopTime", () => {
  const keyed = (loop?: string) => ({
    loop,
    tracks: [
      {
        type: "core.transform",
        path: ["position", "x"],
        keys: [
          { t: 1000, value: 0 },
          { t: 3000, value: 10 },
        ],
      },
    ],
  });

  it("mirror runs backwards on odd cycles, so there is no jump at the wrap", () => {
    expect(loopTime(keyed("mirror"), 3500)).toBe(2500);
    expect(loopTime(keyed("mirror"), 5500)).toBe(1500);
  });
});
