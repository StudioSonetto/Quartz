import { beforeAll, describe, expect, it } from "vitest";
import type { ComponentRow } from "~~/server/utils/peers";
import { planTree, type BuildNode } from "~~/server/mcp/build";
import {
  planStagger,
  planStates,
  readStates,
  type StateEdit,
} from "~~/server/mcp/states";
import { node, registerCore } from "./coreTypes";

const T = "core.transform";
const nodes = [
  node("root", { path: "root", type: "core.group" }),
  node("card", { type: "core.shape" }),
];
const big = { name: "big", components: { [T]: { scale: 1.2 } } };
const moveAt = (at: number) => ({
  start: "Default",
  moves: [{ state: "big", at, length: 400 }],
});

describe("enter and hover from Claude", () => {
  beforeAll(registerCore);

  const load = (written: ComponentRow[] = []) =>
    normaliseComponents(nodes, structuredClone(written));
  const plan = (edit: Partial<StateEdit>, rows = load()) =>
    planStates(nodes, rows, [{ node: "card", ...edit }]);
  const read = (rows: ComponentRow[]) =>
    readStates(
      load(rows).filter((row) => row.node === "card"),
      "core.shape",
    );

  it("writes both from one entry and reads them back", () => {
    const enter = {
      components: { [T]: { opacity: 0, offset: { y: 40 } } },
      delay: 200,
    };
    const hover = { components: { [T]: { scale: 1.1 } }, length: 100 };
    const { write, skipped } = plan({ enter, hover });
    const anim = write.find((row) => row.type === "core.animation")!;

    expect(skipped).toEqual([]);
    expect(anim.data.stateKeys).toEqual([
      { t: 200, name: "enter" },
      { t: 600, name: "" },
    ]);
    expect(read(write)).toEqual({
      enter: { ...enter, length: 400, easing: "ease-out" },
      hover: { ...hover, easing: "ease-out" },
    });
  });

  it("fades in by default, changes only what it's given, and goes", () => {
    const rows = load(plan({ enter: {} }).write);
    const slower = plan({ enter: { length: 800 } }, rows).write;

    expect(read(slower).enter).toMatchObject({
      components: { [T]: { opacity: 0 } },
      length: 800,
    });
    expect(read(plan({ enter: null }, rows).write)).toEqual({});
  });

  it("keeps the entrance when the timeline is replaced", () => {
    const rows = load(plan({ set: [big], enter: {} }).write);
    const { write } = plan({ timeline: moveAt(600) }, rows);

    expect(
      read([...rows.filter((r) => r.type === "core.base"), ...write]),
    ).toMatchObject({
      enter: { delay: 0, length: 400 },
      timeline: moveAt(600),
    });
  });

  it.each<[string, Partial<StateEdit>]>([
    ["use the enter field", { set: [{ name: "enter" }] }],
    [
      "after Enter ends (400 ms)",
      { enter: {}, set: [big], timeline: moveAt(200) },
    ],
  ])("refuses the whole edit: %s", (reason, edit) => {
    const { write, skipped } = plan(edit);

    expect(skipped[0]!.reason).toContain(reason);
    expect(write).toEqual([]);
  });

  it("staggers per slide, pushing later moves, and skips what can't", () => {
    const all = [
      ...nodes,
      node("second", { type: "core.shape" }),
      node("other", { type: "core.shape", slides: "s2" }),
      node("plain", { type: "core.shape" }),
      node("shut", { type: "core.shape", locked: true }),
    ];
    const stored = normaliseComponents(all, []);
    const { write } = planStates(all, stored, [
      { node: "card", enter: { delay: 200 } },
      { node: "second", enter: {}, set: [big], timeline: moveAt(400) },
      { node: "other", enter: {} },
    ]);
    const ids = ["card", "plain", "shut", "second", "other"];
    const spaced = planStagger(all, [...stored, ...write], {
      nodes: ids,
      step: 100,
    });

    expect(
      spaced.write.map(({ node, data }) => [
        node,
        data.stateKeys.map(({ t }: StateKey) => t),
      ]),
    ).toEqual([
      ["card", [200, 600]],
      ["second", [300, 700, 1100]],
      ["other", [0, 400]],
    ]);
    expect(spaced.skipped).toEqual([
      { node: "plain", reason: "has no enter to stagger" },
      { node: "shut", reason: "locked in Quartz" },
    ]);
  });

  const build = (item: BuildNode, grid = false) =>
    planTree(
      {
        type: "core.group",
        path: "root",
        slides: "s1",
        nextOrder: 0,
        grid,
      },
      [item],
      () => false,
    );

  it("builds new nodes with both", () => {
    const hover = { components: { [T]: { scale: 1.1 } } };
    const built = build({ type: "core.text", enter: { delay: 100 }, hover });

    if ("error" in built) throw new Error(built.error);

    const types = built.rows.map((row) => row.type);

    expect(readStates(built.rows, "core.text")).toMatchObject({
      enter: { components: { [T]: { opacity: 0 } }, delay: 100 },
      hover,
    });
    expect(new Set(types).size).toBe(types.length);
  });

  it("says which new node can't take one", () => {
    const layout = { "core.layout": { mode: "free" } };
    const item: BuildNode = {
      type: "core.group",
      components: layout,
      enter: {},
    };

    expect(build(item)).not.toHaveProperty("error");
    expect(build(item, true)).toEqual({
      error: expect.stringMatching(/^slides\[0\]: .*has no box/),
    });
  });
});
