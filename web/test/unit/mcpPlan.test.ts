import { beforeAll, describe, expect, it } from "vitest";
import type { ComponentRow } from "~~/server/utils/peers";
import { convertedFor, planFields } from "~~/server/mcp/edit";
import { linkedRootMode, planTree } from "~~/server/mcp/build";
import { withPeers } from "~~/server/mcp/derived";
import { readTree } from "~~/server/mcp/read";
import { deckScope } from "~~/server/mcp/variables";
import { node, registerCore, row } from "./coreTypes";

beforeAll(registerCore);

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
      { node: "a", component: "core.typography", patch: { colour: "#FFFFFF" } },
    ]);

    expect(skipped).toHaveLength(2);
    expect(skipped.every((s) => s.node === "a" && s.reason)).toBe(true);
    expect(skipped[0]!.reason).toContain("size: Expected number");
    expect(skipped[1]!.reason).toContain("core.transform");
    expect(write).toHaveLength(1);
    expect(write[0]!.data).toMatchObject({
      content: "Hi",
      size: 30,
      colour: "#FFFFFF",
    });
  });

  it("refuses a patch whose key isn't listed even beside a listed one", () => {
    const { write, skipped } = planFields(nodes, rows, [
      {
        node: "a",
        component: "core.typography",
        patch: { size: 40, $bind: { content: "title" } },
      },
    ]);

    expect(write).toEqual([]);
    expect(skipped[0]!.reason).toBe("core.typography.$bind isn't writable");
  });

  it("names a state override or a binding as the reason", () => {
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
      planFields(nodes, withState, [
        { node: "a", component: "core.typography", patch: { size: 40 } },
      ]).skipped[0]!.reason,
    ).toBe("core.typography.size: overridden by a state — change it in Quartz");
    expect(
      planFields(nodes, bound, [
        { node: "a", component: "core.typography", patch: { content: "x" } },
      ]).skipped[0]!.reason,
    ).toBe("core.typography.content: bound to a variable");
  });

  it("writes an animated field's finished look, converting the node once", () => {
    const fades = [
      ...rows,
      row("a", "core.transform", { opacity: 0 }),
      row("a", "core.animation", {
        tracks: [
          {
            type: "core.transform",
            path: ["opacity"],
            keys: [
              { t: 0, value: 0 },
              { t: 400, value: 1 },
            ],
          },
          {
            type: "core.typography",
            path: ["size"],
            keys: [{ t: 0, value: 30 }],
          },
        ],
        stateKeys: [],
      }),
    ];
    const relocated: ComponentRow[] = [];
    const { write, skipped } = planFields(
      nodes,
      normaliseComponents(nodes, fades, relocated),
      [{ node: "a", component: "core.typography", patch: { size: 40 } }],
    );
    const saved = [
      ...convertedFor(write, nodes, relocated).filter(
        (r) => r.type !== "core.typography",
      ),
      ...write,
    ];
    const of = (type: string) => saved.filter((r) => r.type === type);

    expect(skipped).toEqual([]);
    expect(of("core.typography").map((r) => r.data.size)).toEqual([40]);
    expect(of("core.transform").map((r) => r.data.opacity)).toEqual([1]);

    const again: ComponentRow[] = [];
    const next = normaliseComponents(nodes, saved, again);

    expect(again).toEqual([]);
    expect(
      next.find((r) => r.node === "a" && r.type === "core.typography")!.data
        .size,
    ).toBe(40);
  });

  it("converts every linked copy along with the edited one", () => {
    const copy = { reference: "title", unsynced: ["core.transform"] };
    const linked = [
      node("a", copy),
      node("b", { ...copy, slides: "s2" }),
      node("other"),
    ];
    const keys = [
      { t: 0, value: 0 },
      { t: 400, value: 1 },
    ];
    const tracks = [{ type: "core.transform", path: ["opacity"], keys }];
    const relocated: ComponentRow[] = [];

    normaliseComponents(
      linked,
      linked.flatMap(({ id }) => [
        row(id, "core.transform", { opacity: 0 }),
        row(id, "core.animation", { tracks, stateKeys: [] }),
      ]),
      relocated,
    );

    const saved = convertedFor(
      [row("a", "core.typography", {})],
      linked,
      relocated,
    );

    expect(new Set(saved.map((r) => r.node))).toEqual(new Set(["a", "b"]));
    expect(
      saved
        .filter((r) => r.type === "core.transform")
        .map((r) => r.data.opacity),
    ).toEqual([1, 1]);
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

describe("animation tracks", () => {
  beforeAll(() => {
    registerTypeData({
      nodeTypes: [
        {
          type: "test.spin" as any,
          label: "Spin",
          accepts: [],
          defaultComponents: ["core.transition" as any],
        },
      ],
      componentTypes: [
        {
          type: "core.transition" as any,
          defaultData: () => ({ rotation: { x: 0, y: 0, z: 0 } }),
          ai: {
            schema: z.object({
              rotation: z.object({
                x: z.number(),
                y: z.number(),
                z: z.number(),
              }),
            }),
          },
        },
      ],
    });
  });

  const text = [node("t")];
  const track = (
    type: string,
    path: string[],
    keys: object[],
    extra: object = {},
  ) => ({
    node: "t",
    component: "core.animation" as const,
    patch: { tracks: [{ type, path, keys }], ...extra },
  });
  const reasonFor = (edit: ReturnType<typeof track>) =>
    planFields(text, [], [edit]).skipped[0]?.reason;

  it("writes a track on a writable field, with loop", () => {
    const { write, skipped } = planFields(
      text,
      [],
      [
        track(
          "core.typography",
          ["size"],
          [
            { t: 0, value: 30 },
            { t: 1000, value: 60 },
          ],
          { loop: "on" },
        ),
      ],
    );

    expect(skipped).toEqual([]);
    expect(write[0]!.data.loop).toBe("on");
    expect(write[0]!.data.tracks).toHaveLength(1);
  });

  it("refuses a track on a field Claude can't write", () => {
    const reason = reasonFor(
      track("core.transform", ["position", "x"], [{ t: 0, value: 1 }]),
    );

    expect(reason).toContain("tracks[0]");
    expect(reason).toContain("isn't writable");
  });

  it("refuses a value of the wrong kind", () => {
    expect(
      reasonFor(track("core.typography", ["colour"], [{ t: 0, value: 5 }])),
    ).toContain("Expected string");
  });

  it("refuses a value outside the field's range", () => {
    expect(
      reasonFor(track("core.typography", ["size"], [{ t: 0, value: 5000 }])),
    ).toContain("400");
  });

  it("refuses a string track that isn't a colour", () => {
    expect(
      reasonFor(
        track("core.typography", ["alignment"], [{ t: 0, value: "center" }]),
      ),
    ).toContain("colour");
  });

  it("refuses a key off the 10 ms grid", () => {
    expect(
      reasonFor(track("core.typography", ["size"], [{ t: 15, value: 30 }])),
    ).toContain("10 ms");
  });

  it("refuses keys out of time order", () => {
    expect(
      reasonFor(
        track(
          "core.typography",
          ["size"],
          [
            { t: 1000, value: 60 },
            { t: 0, value: 30 },
          ],
        ),
      ),
    ).toContain("increasing");
  });

  it("refuses a track on a component the node can't hold", () => {
    expect(
      reasonFor(track("core.media", ["fit"], [{ t: 0, value: "cover" }])),
    ).toContain("tracks[0]: core.text has no core.media");
  });

  it("accepts a nested path such as one rotation axis", () => {
    const { skipped } = planFields(
      [node("s", { type: "test.spin" as any })],
      [],
      [
        {
          ...track(
            "core.transition",
            ["rotation", "y"],
            [
              { t: 0, value: 0 },
              { t: 4000, value: 360 },
            ],
          ),
          node: "s",
        },
      ],
    );

    expect(skipped).toEqual([]);
  });

  it("keeps the user's tracks on fields Claude can't write", () => {
    const own = {
      type: "core.transform",
      path: ["position", "x"],
      keys: [{ t: 0, value: 0 }],
    };
    const { write } = planFields(
      text,
      [row("t", "core.animation", { tracks: [own], stateKeys: [] })],
      [track("core.typography", ["size"], [{ t: 0, value: 30 }])],
    );

    expect(write[0]!.data.tracks).toContainEqual(own);
    expect(write[0]!.data.tracks).toHaveLength(2);
  });
});

describe("optional components", () => {
  beforeAll(() => {
    registerTypeData({
      nodeTypes: [],
      componentTypes: [
        {
          type: "core.path" as any,
          optional: true,
          only: ["core.text"],
          defaultData: () => ({ speed: 1 }),
          ai: { schema: z.object({ speed: z.number() }) },
        },
      ],
    });
  });

  it("adds an optional component by writing to it", () => {
    const { write, skipped } = planFields(
      [node("a")],
      [],
      [{ node: "a", component: "core.path", patch: { speed: 2 } }],
    );

    expect(skipped).toEqual([]);
    expect(write).toEqual([row("a", "core.path", { speed: 2 })]);
  });

  it("refuses an optional component the node type can't take", () => {
    const { skipped } = planFields(
      [node("g", { type: "core.group" })],
      [],
      [{ node: "g", component: "core.path", patch: { speed: 2 } }],
    );

    expect(skipped[0]!.reason).toMatch(
      /^core.group has no core.path; it can take /,
    );
    expect(skipped[0]!.reason).not.toMatch(/take .*core.path/);
  });

  it("builds a node with an optional component", () => {
    const result = planTree(
      parent,
      [{ type: "core.text", components: { "core.path": { speed: 3 } } }],
      () => false,
    );

    if ("error" in result) throw new Error(result.error);

    expect(result.rows).toContainEqual(
      expect.objectContaining({ type: "core.path", data: { speed: 3 } }),
    );
  });
});

describe("planTree", () => {
  it("marks a node Claude animates as settled, so it's never converted", () => {
    const keys = [
      { t: 0, value: 10 },
      { t: 400, value: 40 },
    ];
    const plan = planTree(
      parent,
      [
        {
          type: "core.text",
          components: {
            "core.typography": { size: 60 },
            "core.animation": {
              tracks: [{ type: "core.typography", path: ["size"], keys }],
            },
          },
        },
      ],
      () => false,
    );

    if ("error" in plan) throw new Error(plan.error);

    const relocated: ComponentRow[] = [];
    const rows = normaliseComponents(plan.nodes, plan.rows, relocated);

    expect(relocated).toEqual([]);
    expect(rows.find((r) => r.type === "core.typography")!.data.size).toBe(60);
  });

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

describe("events", () => {
  const text = [node("t")];
  const handlers = (list: object[]) => ({
    node: "t",
    component: "core.event" as const,
    patch: { handlers: list },
  });

  it("adds a click handler that plays the slide", () => {
    const { write, skipped } = planFields(
      text,
      [],
      [handlers([{ on: "click", action: "animate" }])],
    );

    expect(skipped).toEqual([]);
    expect(write[0]!.data.handlers).toEqual([
      { on: "click", action: "animate" },
    ]);
  });

  it("refuses state actions", () => {
    const { skipped } = planFields(
      text,
      [],
      [handlers([{ on: "click", action: "setState", state: "a" }])],
    );

    expect(skipped[0]!.reason).toContain("handlers");
  });

  it("keeps the user's state handlers", () => {
    const own = { on: "hover", action: "toggleState", state: "a" };
    const { write } = planFields(
      text,
      [row("t", "core.event", { handlers: [own] })],
      [handlers([{ on: "click", action: "nextSlide" }])],
    );

    expect(write[0]!.data.handlers).toEqual([
      own,
      { on: "click", action: "nextSlide" },
    ]);
  });

  it("names what a node can take when it refuses a component", () => {
    const { skipped } = planFields(
      text,
      [],
      [{ node: "t", component: "core.media", patch: { fit: "cover" } }],
    );

    expect(skipped[0]!.reason).toContain("core.animation");
    expect(skipped[0]!.reason).toContain("core.event");
  });
});

describe("readTree", () => {
  const read = (nodes: NodeModel[], rows: ComponentRow[]) => {
    const loaded = { deck: { title: "" }, slides: [], nodes, rows };

    return readTree(nodes, rows, new Map([["s1", 0]]), deckScope(loaded));
  };

  it("lists the optional components a node can still take", () => {
    const [slide] = read(
      [node("t", { path: "root" })],
      [row("t", "core.event", { handlers: [] })],
    );

    expect(slide!.nodes[0]!.canAdd).toContain("core.animation");
    expect(slide!.nodes[0]!.canAdd).not.toContain("core.event");
  });

  it("shows a slide's guides only once they are set", () => {
    const layoutOf = (data: object) =>
      read(
        [node("r", { path: "root", type: "core.group" })],
        [row("r", "core.layout", data)],
      )[0]!.nodes[0]!.fields["core.layout"]!;
    const guides = { show: true, top: 50 };

    expect(layoutOf({ guides }).guides).toEqual(guides);
    expect(layoutOf({})).not.toHaveProperty("guides");
  });
});

describe("visual transform on boxless groups", () => {
  const nodes = [
    node("t"),
    node("free", { type: "core.group" }),
    node("grid", { type: "core.group" }),
    node("inner", { type: "core.group", path: "root.grid.inner" }),
  ];
  const rows = [
    row("t", "core.typography", { content: "Hi" }),
    row("free", "core.layout", { mode: "free" }),
    row("grid", "core.layout", { mode: "grid" }),
    row("inner", "core.layout", { mode: "free" }),
  ];
  const visual = { offset: { x: 4 }, opacity: 0.5, rotation: 10, scale: 2 };

  it("writes opacity and offset on a text box", () => {
    const { write, skipped } = planFields(nodes, rows, [
      {
        node: "t",
        component: "core.transform",
        patch: { opacity: 0.5, offset: { y: 20 } },
      },
    ]);

    expect(skipped).toEqual([]);
    expect(write[0]!.data).toMatchObject({
      opacity: 0.5,
      offset: { x: 0, y: 20 },
    });
  });

  it("skips rotation on a free group but writes its opacity", () => {
    const { write, skipped } = planFields(nodes, rows, [
      { node: "free", component: "core.transform", patch: visual },
    ]);

    expect(skipped.map((s) => s.reason)).toEqual([
      "core.transform.rotation: a free group has no box to rotate or scale",
      "core.transform.scale: a free group has no box to rotate or scale",
    ]);
    expect(write[0]!.data).toMatchObject({ opacity: 0.5, rotation: 0 });
  });

  it("skips every visual field on a free group inside a grid", () => {
    const { write, skipped } = planFields(nodes, rows, [
      { node: "inner", component: "core.transform", patch: visual },
    ]);

    expect(write).toEqual([]);
    expect(skipped).toHaveLength(4);
    expect(
      skipped.every((s) =>
        s.reason.endsWith("a free group inside a grid has no box"),
      ),
    ).toBe(true);
  });

  it("refuses rotation on a free group built by Claude", () => {
    const result = planTree(
      parent,
      [
        {
          type: "core.group",
          components: { "core.transform": { rotation: 5 } },
        },
      ],
      () => false,
    );

    expect(result).toEqual({
      error:
        "slides[0]: core.transform.rotation: a free group has no box to rotate or scale",
    });
  });
});

describe("linkedRootMode", () => {
  const root = (id: string, slides: string, over: Partial<NodeModel> = {}) =>
    node(id, {
      type: "core.group",
      path: "root",
      slides,
      reference: "root",
      ...over,
    });
  const index = new Map([
    ["s1", 0],
    ["s2", 1],
  ]);

  it("takes the earliest linked root's layout mode", () => {
    const nodes = [root("b", "s2"), root("a", "s1")];
    const rows = [
      row("a", "core.layout", { mode: "grid" }),
      row("b", "core.layout", { mode: "free" }),
    ];

    expect(linkedRootMode(nodes, rows, index)).toBe("grid");
  });

  it("skips roots that unsynced their layout", () => {
    const nodes = [
      root("a", "s1", { unsynced: ["core.layout"] }),
      root("b", "s2"),
    ];
    const rows = [
      row("a", "core.layout", { mode: "grid" }),
      row("b", "core.layout", { mode: "free" }),
    ];

    expect(linkedRootMode(nodes, rows, index)).toBe("free");
  });
});
