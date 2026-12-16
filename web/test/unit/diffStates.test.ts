import { beforeAll, describe, expect, it } from "vitest";
import { node, registerCore, row } from "./coreTypes";

type Overrides = Record<string, Record<string, any>>;

const T = "core.transform";
const look = { scale: 1, rotation: 0 };

const spin = (value: number) => ({
  type: T,
  path: ["rotation"],
  keys: [
    { t: 0, value: 360 },
    { t: 400, value },
  ],
});

function load(
  overrides: Overrides,
  { over = {}, anim }: { over?: Partial<NodeModel>; anim?: object } = {},
) {
  const rows = [
    row("n", T, look),
    row("n", "core.base", { states: { hover: { overrides } } }),
  ];

  if (anim) rows.push(row("n", "core.animation", { settled: true, ...anim }));

  return normalise(rows, over);
}

function normalise(rows: any[], over: Partial<NodeModel> = {}) {
  const relocated: ComponentModel[] = [];
  const result = normaliseComponents([node("n", over)], rows, relocated);
  const base = result.find((r) => r.type === "core.base")!.data;

  return { result, relocated, base, overrides: base.states.hover?.overrides };
}

describe("converting full state copies", () => {
  beforeAll(() => {
    resetTypeData();
    registerCore();
  });

  it("keeps only what a state changes, and converts once", () => {
    const first = load({ [T]: { ...look, scale: 1.1 } });

    expect(first.overrides).toEqual({ [T]: { scale: 1.1 } });
    expect(first.relocated.map((r) => r.type)).toEqual(["core.base"]);

    const next = normalise(
      first.result.map((r) =>
        r.type === T ? { ...r, data: { ...r.data, scale: 1.1 } } : r,
      ),
    );

    expect(next.overrides).toEqual({ [T]: { scale: 1.1 } });
    expect(next.relocated).toEqual([]);
  });

  it("keeps an equal field its linked copies don't share", () => {
    const { overrides } = load(
      { [T]: { ...look, scale: 1.1 } },
      { over: { reference: "card", unsynced: [T] } },
    );

    expect(overrides).toEqual({ [T]: { scale: 1.1, rotation: 0 } });
  });

  it("keeps an equal field only while its track would show something else", () => {
    const copy = { [T]: { ...look } };
    const kept = { [T]: { rotation: 0 } };

    expect(load(copy, { anim: { tracks: [spin(0)] } }).overrides).toEqual({});
    expect(load(copy, { anim: { tracks: [spin(90)] } }).overrides).toEqual(
      kept,
    );
    expect(
      load(copy, { anim: { loop: "on", tracks: [spin(0)] } }).overrides,
    ).toEqual(kept);
  });

  it("keeps an equal field its copies or a timeline state may move", () => {
    const copy = { [T]: { ...look, scale: 1.1 } };
    const linked = { reference: "card", unsynced: ["core.animation"] };
    const stateKeys = [{ t: 0, name: "big" }];

    expect(load(copy, { over: linked }).overrides).toEqual(copy);

    const { base } = normalise([
      row("n", T, look),
      row("n", "core.animation", { settled: true, stateKeys }),
      row("n", "core.base", {
        states: {
          big: { overrides: { [T]: { ...look, scale: 2 } } },
          hover: { overrides: { [T]: { ...look, rotation: 10 } } },
        },
      }),
    ]);

    expect(base.states.big.overrides).toEqual({ [T]: { scale: 2 } });
    expect(base.states.hover.overrides).toEqual({
      [T]: { scale: 1, rotation: 10 },
    });
  });

  it("lets a state go on following Default's variable", () => {
    const { overrides } = normalise([
      row("n", "core.typography", {
        content: "Now",
        size: 30,
        $bind: { content: "{{ title }}" },
      }),
      row("n", "core.base", {
        states: {
          hover: {
            overrides: { "core.typography": { content: "Old", size: 40 } },
          },
        },
      }),
    ]);

    expect(overrides).toEqual({ "core.typography": { size: 40 } });
  });

  it("waits for a missing module", () => {
    const copy = { "webgl.transform": { scale: 1 } };
    const { base, relocated } = load(copy);

    expect(base).toEqual({ states: { hover: { overrides: copy } } });
    expect(relocated).toEqual([]);
  });
});
