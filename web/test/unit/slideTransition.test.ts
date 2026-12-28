import { beforeEach, describe, it, expect } from "vitest";
import { registerModule, __resetRegistry } from "~/modules/registry";
import { registerCore, node as model } from "./coreTypes";

const node = (id: string, type: string, name: string) =>
  ({ id, type, name }) as Pick<Tree, "id" | "type" | "name">;

describe("magicNames", () => {
  it("skips a type + name that appears twice, since duplicate names abort the transition", () => {
    const names = magicNames([
      node("a", "core.text", "Card"),
      node("b", "core.text", "Card"),
      node("c", "core.text", "Other"),
    ]);

    expect([...names.keys()]).toEqual(["c"]);
  });

  it("produces valid CSS idents for any name", () => {
    const names = magicNames([node("a", "core.text", "Héllo wörld! 2/3")]);

    expect(names.get("a")).toMatch(/^[a-zA-Z_][a-zA-Z0-9_-]*$/);
  });
});

type Data = Partial<Record<ComponentType, Record<string, any>>>;

const colour = (value: string) => ({ type: "colour", value });

function side(
  nodes: [string, Partial<NodeModel>, Data?][],
  background: any = colour("#ffffff"),
) {
  const all: [string, Partial<NodeModel>, Data?][] = [
    [
      `root${nodes[0]?.[0]}`,
      { path: ROOT_PATH, type: "core.group", reference: "root" },
      {
        "core.layout": { mode: "free", background },
        "core.transition": { kind: "magic", duration: 400, easing: "linear" },
      },
    ],
    ...nodes,
  ];

  return {
    tree: buildTree(
      all.map(([id, over], sort_order) => model(id, { sort_order, ...over })),
    ),
    components: all.flatMap(([node, , data]) =>
      Object.entries(data ?? {}).map(([type, data]) => ({ node, type, data })),
    ) as ComponentModel[],
  };
}

const shape = (width: number, z = 0): Data => ({
  "core.transform": { position: { x: 0, y: 0, z }, size: { width } },
});
const linked = { type: "core.shape", reference: "r" } as const;

describe("slidePlan with linked nodes", () => {
  beforeEach(() => {
    __resetRegistry();
    registerCore();
    registerModule({
      id: "live",
      componentTypes: [],
      nodeTypes: [{ type: "webgl.canvas", live: true, accepts: [] } as any],
    });
  });

  const text = (content: string): Data => ({ "core.typography": { content } });
  const enter = {
    "core.animation": {
      stateKeys: writeMoves({
        start: "",
        moves: [],
        enter: { delay: 0, length: 100 },
      }),
    },
  };
  const grid: Data = { "core.layout": { mode: "grid" } };
  const free: Data = { "core.layout": { mode: "free" } };
  const under = (parent: string, id: string) => ({
    ...linked,
    path: `root.${parent}.${id}`,
  });

  it.each<[string, boolean, any[], any[]]>([
    ["resized", true, [["a", linked, shape(1)]], [["b", linked, shape(2)]]],
    [
      "another text",
      false,
      [["a", { reference: "r" }, text("x")]],
      [["b", { reference: "r" }, text("y")]],
    ],
    [
      "two copies arriving",
      false,
      [["a", linked]],
      [
        ["b", linked],
        ["c", linked],
      ],
    ],
    [
      "in a grid",
      false,
      [["a", linked]],
      [
        ["g", { type: "core.group" }, grid],
        ["b", under("g", "b")],
      ],
    ],
    ["with an Enter", false, [["a", linked]], [["b", linked, enter]]],
    [
      "anything inside a live node",
      true,
      [
        ["l", { type: "webgl.canvas" }],
        ["a", under("l", "a"), text("x")],
      ],
      [
        ["m", { type: "webgl.canvas" }],
        ["b", under("m", "b"), text("y")],
      ],
    ],
    [
      "in a free group",
      true,
      [["a", linked]],
      [
        ["g", { type: "core.group" }, free],
        ["b", under("g", "b")],
      ],
    ],
  ])("pairs a node: %s → %s", (_, glides, before, after) => {
    const plan = slidePlan(side(before), side(after))!;

    expect(plan.glides.get("a")).toBe(glides ? "b" : undefined);
  });

  it("glides a live node whatever differs, and lets a grid move its box", () => {
    const canvas = { type: "webgl.canvas", reference: "c" } as const;
    const camera = (viewers: string) =>
      ({ "webgl.camera": { viewers } }) as Data;
    const plan = slidePlan(
      side([["a", canvas, camera("fixed")]]),
      side([
        ["g", { type: "core.group" }, grid],
        ["b", { ...canvas, path: "root.g.b" }, camera("free")],
      ]),
    )!;

    expect(plan.glides.get("a")).toBe("b");
    expect([...plan.boxed]).toEqual([plan.names.get("b")]);
    expect(plan.names.get("a")).toBe(plan.names.get("b"));
  });

  it("gives a glider its own picture only above a fading node", () => {
    const plan = (z: number) =>
      slidePlan(
        side([["a", linked, shape(1)]]),
        side([
          ["b", linked, shape(2)],
          ["fades", {}, shape(1, z)],
        ]),
      )!;
    const [above, below] = [plan(1), plan(-1)];
    const orderOf = ({ names, order }: typeof above, id: string) =>
      order.get(names.get(id)!)!;

    expect(above.still).toBe(true);
    expect([...above.names.keys()]).toEqual(["fades"]);
    expect(below.names.get("a")).toBe(below.names.get("b"));
    expect(orderOf(below, "fades")).toBeLessThan(orderOf(below, "b"));
  });

  it("names every glider when the backgrounds have to crossfade", () => {
    const plan = slidePlan(
      side([["a", linked]]),
      side([["b", linked]], { type: "image", value: "x.png" }),
    )!;

    expect(plan.still).toBe(false);
    expect(plan.names.get("a")).toBe(plan.names.get("b"));
    expect(plan.names.has("b")).toBe(true);
  });
});
