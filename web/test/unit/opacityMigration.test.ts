import { beforeAll, describe, expect, it } from "vitest";

const modules = import.meta.glob(
  "~/modules/core/{nodes,components}/*/data.ts",
  { eager: true, import: "default" },
) as Record<string, any>;

beforeAll(() => {
  const all = Object.entries(modules);

  resetTypeData();
  registerTypeData({
    nodeTypes: all.filter(([p]) => p.includes("/nodes/")).map(([, m]) => m),
    componentTypes: all
      .filter(([p]) => p.includes("/components/"))
      .map(([, m]) => m),
  });
});

const node = (id: string, type: NodeType): NodeModel => ({
  id,
  slides: "s1",
  name: id,
  type,
  path: `root.${id}`,
  sort_order: 0,
  reference: null,
  unsynced: null,
  locked: false,
});

const comp = (id: string, type: ComponentType, data: Record<string, any>) =>
  ({ node: id, type, data }) as ComponentModel;

function load(nodes: NodeModel[], rows: ComponentModel[]) {
  const relocated: ComponentModel[] = [];
  const result = normaliseComponents(nodes, structuredClone(rows), relocated);
  const of = (id: string, type: ComponentType) =>
    result.find((row) => row.node === id && row.type === type)!.data;

  return { result, relocated, of };
}

const text = node("t", "core.text");
const media = node("m", "core.media");

describe("opacity migration", () => {
  it("moves a typography opacity into an empty transform", () => {
    const { of, relocated } = load(
      [text],
      [comp("t", "core.typography", { opacity: 0.4 })],
    );

    expect(of("t", "core.transform").opacity).toBe(0.4);
    expect(relocated.map((row) => row.type)).toContain("core.transform");
  });

  it("keeps the old key until the transform stores opacity", () => {
    const { of } = load(
      [text],
      [comp("t", "core.typography", { opacity: 0.4 })],
    );

    expect(Object.hasOwn(of("t", "core.typography"), "opacity")).toBe(true);
  });

  it("deletes the old key once the transform has opacity", () => {
    const { of } = load(
      [text],
      [
        comp("t", "core.typography", { opacity: 0.4 }),
        comp("t", "core.transform", { opacity: 0.4 }),
      ],
    );

    expect(Object.hasOwn(of("t", "core.typography"), "opacity")).toBe(false);
    expect(of("t", "core.transform").opacity).toBe(0.4);
  });

  it("converges over two loads", () => {
    const first = load(
      [text],
      [comp("t", "core.typography", { opacity: 0.4 })],
    );
    const second = load([text], first.result);

    expect(second.of("t", "core.transform").opacity).toBe(0.4);
    expect(Object.hasOwn(second.of("t", "core.typography"), "opacity")).toBe(
      false,
    );
  });

  it("retypes typography and media opacity tracks", () => {
    const track = {
      type: "core.media",
      path: ["opacity"],
      keys: [{ t: 0, value: 0 }],
    };
    const { of, relocated } = load(
      [media],
      [comp("m", "core.animation", { tracks: [track], stateKeys: [] })],
    );

    expect(of("m", "core.animation").tracks).toEqual([
      { ...track, type: "core.transform" },
    ]);
    expect(relocated.map((row) => row.type)).toContain("core.animation");
  });

  it("drops the old track when a transform opacity track exists", () => {
    const keys = [{ t: 0, value: 1 }];
    const kept = { type: "core.transform", path: ["opacity"], keys };
    const { of } = load(
      [text],
      [
        comp("t", "core.animation", {
          tracks: [
            { type: "core.typography", path: ["opacity"], keys: [] },
            kept,
          ],
          stateKeys: [],
        }),
      ],
    );

    expect(of("t", "core.animation").tracks).toEqual([kept]);
  });

  it("moves state copies' opacity into the transform copy", () => {
    const position = { x: 1, y: 2, z: 0 };
    const { of } = load(
      [text],
      [
        comp("t", "core.base", {
          states: {
            hover: {
              overrides: {
                "core.typography": { opacity: 0.2, size: 40 },
                "core.transform": { position },
              },
            },
          },
        }),
      ],
    );

    expect(of("t", "core.base").states.hover.overrides).toEqual({
      "core.typography": { size: 40 },
      "core.transform": { position: { x: 1, y: 2 }, opacity: 0.2 },
    });
  });

  it("gives a state with no transform copy just the opacity", () => {
    const overrides = { "core.typography": { opacity: 0.2, size: 40 } };
    const { of } = load(
      [text],
      [comp("t", "core.base", { states: { hover: { overrides } } })],
    );

    expect(of("t", "core.base").states.hover.overrides).toEqual({
      "core.typography": { size: 40 },
      "core.transform": { opacity: 0.2 },
    });
  });

  it("leaves run-mark opacity alone", () => {
    const content = [{ text: "a", marks: { opacity: 0.5 } }];
    const { of } = load([text], [comp("t", "core.typography", { content })]);

    expect(of("t", "core.typography").content).toEqual(content);
  });

  it("moves an opacity binding with its value", () => {
    const first = load(
      [text],
      [comp("t", "core.typography", { opacity: 0.4, $bind: { opacity: "v" } })],
    );

    expect(first.of("t", "core.transform").$bind).toEqual({ opacity: "v" });

    const second = load([text], first.result);

    expect(second.of("t", "core.typography").$bind ?? {}).toEqual({});
    expect(second.of("t", "core.transform").$bind).toEqual({ opacity: "v" });
  });
});
