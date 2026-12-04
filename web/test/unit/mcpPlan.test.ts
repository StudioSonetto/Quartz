import { beforeAll, describe, expect, it } from "vitest";
import type { ComponentRow } from "~~/server/utils/peers";
import { planFields } from "~~/server/mcp/edit";
import { planTree } from "~~/server/mcp/build";
import { withPeers } from "~~/server/mcp/derived";

const modules = import.meta.glob(
  "~/modules/core/{nodes,components}/*/data.ts",
  {
    eager: true,
    import: "default",
  },
) as Record<string, any>;

beforeAll(() => {
  const all = Object.entries(modules);

  registerTypeData({
    nodeTypes: all.filter(([p]) => p.includes("/nodes/")).map(([, m]) => m),
    componentTypes: all
      .filter(([p]) => p.includes("/components/"))
      .map(([, m]) => m),
  });
});

const node = (id: string, over: Partial<NodeModel> = {}): NodeModel => ({
  id,
  slides: "s1",
  name: id,
  type: "core.text",
  path: `root.${id}`,
  sort_order: 0,
  reference: null,
  unsynced: null,
  locked: false,
  ...over,
});

const row = (
  id: string,
  type: ComponentRow["type"],
  data: Record<string, any>,
): ComponentRow => ({ node: id, type, data });

const parent = {
  path: "root",
  type: "core.group" as const,
  slides: "s1",
  nextOrder: 3,
};

describe("planFields", () => {
  const nodes = [node("a"), node("linked", { reference: "f" })];
  const rows = [
    row("a", "core.typography", { content: "Hi", size: 30 }),
    row("linked", "core.typography", { content: "Footer", size: 30 }),
  ];

  it("refuses wrong kinds and unlisted fields with reasons, and writes the valid edit", () => {
    const { write, skipped } = planFields(nodes, rows, [
      { node: "a", component: "core.typography", patch: { size: "big" } },
      { node: "a", component: "core.transform", patch: { position: {} } },
      { node: "a", component: "core.typography", patch: { colour: "#fff" } },
    ]);

    expect(skipped).toHaveLength(2);
    expect(skipped.every((s) => s.node === "a" && s.reason)).toBe(true);
    expect(skipped[0]!.reason).toContain("size must be a number");
    expect(skipped[1]!.reason).toContain("core.transform");
    expect(write).toHaveLength(1);
    expect(write[0]!.data).toMatchObject({
      content: "Hi",
      size: 30,
      colour: "#fff",
    });
  });

  it("refuses a patch whose key isn't listed even beside a listed one", () => {
    const { write, skipped } = planFields(nodes, rows, [
      {
        node: "a",
        component: "core.typography",
        patch: { size: 40, font: "Arial" },
      },
    ]);

    expect(write).toEqual([]);
    expect(skipped[0]!.reason).toBe("core.typography.font isn't writable");
  });

  it("names animation, a state override or a binding as the reason", () => {
    const withAnimation = [
      ...rows,
      row("a", "core.animation", {
        tracks: [
          { type: "core.transform", path: ["size"], keys: [] },
          { type: "core.typography", path: ["size"], keys: [] },
        ],
        stateKeys: [],
      }),
    ];
    const withState = [
      ...rows,
      row("a", "core.base", {
        states: { hover: { overrides: { "core.typography": { size: 50 } } } },
      }),
    ];
    const bound = [
      row("a", "core.typography", {
        content: "",
        size: 30,
        $bind: { content: "{{ title }}" },
      }),
    ];

    expect(
      planFields(nodes, withAnimation, [
        { node: "a", component: "core.typography", patch: { size: 40 } },
      ]).skipped[0]!.reason,
    ).toBe("animated — change it in Quartz");
    expect(
      planFields(nodes, withState, [
        { node: "a", component: "core.typography", patch: { size: 40 } },
      ]).skipped[0]!.reason,
    ).toBe("overridden by a state — change it in Quartz");
    expect(
      planFields(nodes, bound, [
        { node: "a", component: "core.typography", patch: { content: "x" } },
      ]).skipped[0]!.reason,
    ).toBe("bound to a variable");
  });

  it("carries an edit into state copies that still match the base", () => {
    const withState = [
      ...rows,
      row("a", "core.base", {
        states: {
          hover: {
            overrides: { "core.typography": { content: "Hi", size: 50 } },
          },
        },
      }),
    ];

    const { write, skipped } = planFields(nodes, withState, [
      { node: "a", component: "core.typography", patch: { content: "Hello" } },
    ]);
    const base = write.find((w) => w.type === "core.base");

    expect(skipped).toEqual([]);
    expect(base!.data.states.hover.overrides["core.typography"]).toEqual({
      content: "Hello",
      size: 50,
    });
  });

  it("writes a typography edit on a linked, synced text box", () => {
    const { write, skipped } = planFields(nodes, rows, [
      {
        node: "linked",
        component: "core.typography",
        patch: { content: "New" },
      },
    ]);

    expect(skipped).toEqual([]);
    expect(write[0]).toMatchObject({
      node: "linked",
      data: { content: "New" },
    });
  });

  it("refuses a locked or missing node", () => {
    const { skipped } = planFields(
      [node("held", { locked: true })],
      [row("held", "core.typography", { content: "x", size: 1 })],
      [
        { node: "held", component: "core.typography", patch: { size: 2 } },
        { node: "nope", component: "core.typography", patch: { size: 2 } },
      ],
    );

    expect(skipped.map((s) => s.reason)).toEqual([
      "locked in Quartz",
      "not in this deck",
    ]);
  });
});

describe("planFields on a derived-children type", () => {
  beforeAll(() => {
    registerTypeData({
      nodeTypes: [
        {
          type: "test.obj" as any,
          label: "Obj",
          accepts: [],
          defaultComponents: ["core.media"],
          ai: { describe: "a test object" },
          childrenFrom: { component: "core.media", field: "src" },
        },
      ],
      componentTypes: [],
    });
  });

  const obj = [node("o", { type: "test.obj" as any })];
  const rows = [row("o", "core.media", { src: "a.png" })];

  it("clears children when the derived-from field changes", () => {
    const { cleared } = planFields(obj, rows, [
      { node: "o", component: "core.media", patch: { src: "b.png" } },
    ]);

    expect(cleared).toEqual(["o"]);
  });

  it("keeps children when the field is written unchanged", () => {
    const { cleared } = planFields(obj, rows, [
      { node: "o", component: "core.media", patch: { src: "a.png" } },
    ]);

    expect(cleared).toEqual([]);
  });

  it("refuses edits to a paid type", () => {
    const { write, skipped } = planFields(
      obj,
      rows,
      [{ node: "o", component: "core.media", patch: { src: "b.png" } }],
      (type) => type === ("test.obj" as any),
    );

    expect(write).toEqual([]);
    expect(skipped).toEqual([{ node: "o", reason: "needs Pro" }]);
  });

  it("clears a linked copy that syncs the derived-from field", () => {
    const byId = new Map(obj.map((n) => [n.id, n]));
    const peers = {
      linksOf: () => [],
      peersFor: (_: string, channel: string) =>
        channel === "core.media" ? ["copy"] : [],
    };

    expect(withPeers(["o"], byId, peers).sort()).toEqual(["copy", "o"]);
  });
});

describe("planTree", () => {
  const free = () => false;

  it("refuses a child the parent can't contain, naming its path", () => {
    const result = planTree(
      parent,
      [{ type: "core.text", children: [{ type: "core.media" }] }],
      free,
    );

    expect(result).toEqual({
      error: expect.stringContaining("slides[0].children[0]"),
    });
  });

  it("refuses a paid type, naming its path", () => {
    const result = planTree(
      parent,
      [{ type: "core.text", children: [{ type: "core.group" }] }],
      (type) => type === "core.group",
    );

    expect(result).toEqual({
      error: expect.stringContaining("slides[0].children[0]"),
    });
  });

  it("refuses a node type whose ai isn't true", () => {
    const result = planTree(parent, [{ type: "webgl.canvas" as any }], free);

    expect("error" in result).toBe(true);
  });

  it("builds a group with fill and a child at its path", () => {
    const result = planTree(
      parent,
      [
        {
          type: "core.group",
          components: { "core.layout": { mode: "grid", columns: 2 } },
          children: [
            {
              type: "core.text",
              components: { "core.typography": { content: "Hi" } },
            },
          ],
        },
      ],
      free,
    );

    if ("error" in result) throw new Error(result.error);

    const [group, child] = result.nodes;

    expect(result.nodes).toHaveLength(2);
    expect(group!.path).toBe(childPath("root", group!.id));
    expect(group!.sort_order).toBe(3);
    expect(child!.path).toBe(childPath(group!.path, child!.id));
    expect(child!.slides).toBe("s1");
    expect(
      result.rows.find((r) => r.node === group!.id && r.type === "core.layout")!
        .data,
    ).toMatchObject({ mode: "grid", columns: 2, fill: true });
    expect(
      result.rows.find(
        (r) => r.node === child!.id && r.type === "core.typography",
      )!.data.content,
    ).toBe("Hi");
  });
});
