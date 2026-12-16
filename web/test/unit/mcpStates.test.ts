import { beforeAll, describe, expect, it } from "vitest";
import type { ComponentRow } from "~~/server/utils/peers";
import { planFields } from "~~/server/mcp/edit";
import { readTree } from "~~/server/mcp/read";
import { planStates, type StateEdit } from "~~/server/mcp/states";
import { deckScope } from "~~/server/mcp/variables";
import { node, registerCore, row } from "./coreTypes";

const T = "core.transform";
const nodes = [
  node("root", { path: "root", type: "core.group" }),
  node("card", { type: "core.shape", reference: "c" }),
  node("copy", { type: "core.shape", reference: "c", slides: "s2" }),
  node("shut", { type: "core.shape", locked: true }),
];
const track = { type: T, path: ["rotation"], keys: [{ t: 0, value: 0 }] };
const handler = { on: "hover", action: "toggleState", state: "big" };

const big = {
  name: "big",
  easing: "spring",
  components: { [T]: { scale: 1.2, rotation: 0 } },
};
const timeline = {
  start: "Default",
  moves: [{ state: "big", at: 600, length: 400 }],
};

describe("states from Claude", () => {
  beforeAll(registerCore);

  const load = (written: ComponentRow[] = []) =>
    normaliseComponents(nodes, [
      row("card", "core.animation", { tracks: [track], settled: true }),
      row("copy", "core.event", { handlers: [handler] }),
      ...written,
    ]);
  const plan = (edit: Partial<StateEdit>, rows = load()) =>
    planStates(nodes, rows, [{ node: "card", ...edit }]);

  it("stores only changes, places moves, and reads both back", () => {
    const { write, skipped } = plan({ set: [big], timeline });
    const dataOf = (type: string) => write.find((r) => r.type === type)!.data;

    expect(skipped).toEqual([]);
    expect(write).toHaveLength(2);
    expect(dataOf("core.base").states.big.overrides).toEqual({
      [T]: { scale: 1.2 },
    });
    expect(dataOf("core.animation")).toMatchObject({
      tracks: [track],
      stateKeys: [
        { t: 600, name: "" },
        { t: 1000, name: "big" },
      ],
    });

    const scope = deckScope({
      deck: { title: "" },
      slides: [],
      nodes,
      rows: [],
    });
    const [slide] = readTree(nodes, write, new Map([["s1", 0]]), scope);

    expect(slide!.nodes[0]!.children[0]).toMatchObject({
      states: [{ ...big, components: { [T]: { scale: 1.2 } } }],
      timeline,
    });
  });

  it("removes a state from its copies' handlers too", () => {
    const rows = load(plan({ set: [big] }).write);
    const { write } = plan({ remove: ["big"] }, rows);

    expect(write.find((r) => r.node === "copy")!.data.handlers).toEqual([]);
    expect(write.find((r) => r.type === "core.base")!.data.states).toEqual({});
  });

  it.each<[string, Partial<StateEdit>]>([
    ["isn't writable", { set: [{ name: "a", components: { [T]: { x: 1 } } }] }],
    [
      `"a" isn't a state on this node`,
      { timeline: { moves: [{ ...timeline.moves[0]!, state: "a" }] } },
    ],
    [
      "in order and not overlap",
      {
        timeline: {
          moves: [
            { state: "Default", at: 0, length: 400 },
            { state: "Default", at: 200, length: 400 },
          ],
        },
      },
    ],
    [`"Default" can't be changed`, { remove: ["Default"] }],
    ["locked", { node: "shut", set: [big] }],
  ])("refuses the whole edit: %s", (reason, edit) => {
    const { write, skipped } = plan(edit);

    expect(skipped[0]!.reason).toContain(reason);
    expect(write).toEqual([]);
  });

  it("takes a handler for a state only if the node has it", () => {
    const rows = load(plan({ set: [big] }).write);
    const react = (state: string) =>
      planFields(nodes, rows, [
        {
          node: "card",
          component: "core.event",
          patch: { handlers: [{ ...handler, state }] },
        },
      ]);

    expect(react("big").write[0]!.data.handlers).toEqual([handler]);
    expect(react("gone").skipped[0]!.reason).toBe(
      `"gone" isn't a state on this node`,
    );
  });
});
