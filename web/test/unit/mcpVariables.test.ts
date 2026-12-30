import { beforeAll, describe, expect, it } from "vitest";
import type { ComponentRow } from "~~/server/utils/peers";
import { planText } from "~~/server/mcp/deckText";
import { aiDeck, asEdits, editedFields, planFields } from "~~/server/mcp/edit";
import { readTree } from "~~/server/mcp/read";
import { deckScope, planNames, planVariables } from "~~/server/mcp/variables";
import { blankDeck, node, registerCore, row } from "./coreTypes";

beforeAll(registerCore);

const root = (over: Partial<NodeModel> = {}) =>
  node("root-id", { type: "core.group", path: "root", ...over });

const declares = (id: string, ...variables: VariableDef[]) =>
  row(id, "core.base", { variables });

const title: VariableDef = {
  name: "title",
  kind: "string",
  expression: "Kiln",
};

const slides = [
  { id: "s1", index: 0 },
  { id: "s2", index: 1 },
];

const scopeOf = (nodes: NodeModel[], rows: ComponentRow[]) =>
  deckScope({ deck: { ...blankDeck, title: "My deck" }, slides, nodes, rows });

describe("deckScope", () => {
  const nodes = [root(), node("a"), node("b")];

  it("resolves a node's own variable", () => {
    const scope = scopeOf(nodes, [declares("a", title)]).scope(nodes[1]!);

    expect(resolveSource("{{ title }}", scope)).toEqual({
      ok: true,
      value: "Kiln",
    });
  });

  it("doesn't see a sibling's variable or another slide's", () => {
    const other = root({ id: "root-2", slides: "s2" });
    const rows = [declares("a", title), declares("root-2", title)];
    const scope = scopeOf([...nodes, other], rows).scope(nodes[2]!);

    expect(resolveSource("{{ title }}", scope).ok).toBe(false);
  });

  it("gives built-ins per slide", () => {
    expect(scopeOf(nodes, []).builtins("s2")).toEqual({
      "slides.index": 2,
      "slides.count": 2,
      "deck.title": "My deck",
      "deck.last_modified": isoDay(blankDeck.last_modified),
      date: isoDay(),
    });
  });
});

describe("reading variables", () => {
  const nodes = [root(), node("a")];
  const index = new Map([["s1", 0]]);
  const read = (rows: ComponentRow[]) => {
    const scope = scopeOf(nodes, rows);
    const [slide] = readTree(nodes, rows, index, scope);
    const top = slide!.nodes[0]!;

    return { slide: slide!, top, box: top.children[0]! };
  };
  const bound = (source: string) =>
    row("a", "core.typography", { content: "", $bind: { content: source } });

  it("reads declared variables as stored", () => {
    const blank: VariableDef = { name: "", kind: "string", expression: "" };
    const { top, slide } = read([declares("root-id", title, blank)]);

    expect(top.variables).toEqual([
      { name: "title", kind: "string", value: "Kiln" },
    ]);
    expect(slide.builtins).toEqual({
      "slides.index": 1,
    });
  });

  it("reads a binding with its resolved value", () => {
    const { box } = read([declares("root-id", title), bound("{{ title }}")]);

    expect(box.bound).toEqual({
      "core.typography.content": { source: "{{ title }}", value: "Kiln" },
    });
  });

  it("reads a broken binding as an error", () => {
    const { box } = read([bound("{{ missing }}")]);

    expect(box.bound).toEqual({
      "core.typography.content": {
        source: "{{ missing }}",
        error: 'Unknown variable "missing"',
      },
    });
  });

  it("omits both keys when empty", () => {
    const { box } = read([]);

    expect(box).not.toHaveProperty("variables");
    expect(box).not.toHaveProperty("bound");
  });
});

describe("planVariables", () => {
  const nodes = [root(), node("a"), node("held", { locked: true })];
  const variable = (
    name: string,
    kind: VariableKind,
    expression: string,
  ): VariableDef => ({ name, kind, expression });
  const states = { hover: { easing: "linear", overrides: {} } };
  const rows = [
    row("root-id", "core.base", {
      states,
      variables: [
        title,
        variable("year", "number", "2026"),
        variable("accent", "colour", "#FF5A2A"),
        variable("face", "font", "Satoshi"),
        variable("one", "string", "{{ two }}"),
        variable("two", "string", "Two"),
      ],
    }),
    declares("held", title),
  ];
  type Entry = [string, string, string | number, VariableKind?];
  const plan = (...edits: Entry[]) =>
    planVariables(
      nodes,
      rows,
      edits.map(([id, name, value, kind]) => ({ node: id, name, value, kind })),
      { fonts: new Set(["My Font"]), scope: scopeOf(nodes, rows) },
    );
  const reason = (...edit: Entry) => {
    const { write, skipped } = plan(edit);

    expect(write).toEqual([]);

    return skipped[0]!.reason;
  };
  const expressions = (data: Record<string, any>) =>
    Object.fromEntries(
      data.variables.map((v: VariableDef) => [v.name, v.expression]),
    );

  it("sets several values on one node and leaves the rest alone", () => {
    const { write, skipped } = plan(
      ["root-id", "title", "Acme"],
      ["root-id", "year", 2027],
      ["root-id", "face", "My Font"],
    );

    expect(skipped).toEqual([]);
    expect(write).toHaveLength(1);
    expect(write[0]!.data.states).toEqual(states);
    expect(expressions(write[0]!.data)).toEqual({
      title: "Acme",
      year: "2027",
      accent: "#FF5A2A",
      face: "My Font",
      one: "{{ two }}",
      two: "Two",
    });
  });

  it("sets an expression", () => {
    const { write } = plan(["root-id", "title", "Review {{ year + 1 }}"]);

    expect(expressions(write[0]!.data).title).toBe("Review {{ year + 1 }}");
  });

  it("makes variables, which later edits can use", () => {
    const { write, skipped } = plan(
      ["a", "brand.size", 40, "number"],
      ["a", "big", "{{ brand.size * 2 }}", "number"],
    );

    expect(skipped).toEqual([]);
    expect(write).toHaveLength(1);
    expect(write[0]!.data.variables).toEqual([
      variable("brand.size", "number", "40"),
      variable("big", "number", "{{ brand.size * 2 }}"),
    ]);
  });

  it("points to the declaring node, or says there's no such variable", () => {
    expect(reason("a", "title", "Acme")).toContain("root-id");
    expect(reason("a", "nope", "Acme")).toContain("no variable");
  });

  it.each([
    ["year", "abc", "Expected a number"],
    ["year", "{{ title }}", "Expected a number"],
    ["accent", "red", "Expected a colour"],
    ["accent", "#zzz", "Expected a colour"],
    ["face", "Comic Sans", "isn't a Quartz font"],
    ["title", "{{ nope }}", 'Unknown variable "nope"'],
    ["two", "{{ one }}", 'Cycle through "two"'],
  ])("refuses %s = %s", (name, value, expected) => {
    expect(reason("root-id", name, value)).toContain(expected);
  });

  it("refuses locked nodes and built-ins", () => {
    expect(reason("held", "title", "Acme")).toBe("locked in Quartz");
    expect(reason("root-id", "slides.index", 4)).toContain("built-in");
  });
});

describe("renaming and deleting variables", () => {
  const linked = {
    type: "core.group",
    path: "root",
    reference: "root",
  } as const;
  const nodes = [
    node("r1", linked),
    node("r2", { ...linked, slides: "s2" }),
    node("a", { locked: true }),
    node("b", { slides: "s2" }),
    node("own", { type: "core.group" }),
    node("child", { path: "root.own.child" }),
  ];
  const uses = (id: string, name = "title") =>
    row(id, "core.typography", { $bind: { content: `{{ ${name} }}` } });
  const rows = [
    declares("r1", title, { ...title, name: "sub", expression: "{{ title }}" }),
    declares("r2", title, { ...title, name: "sub", expression: "{{ title }}" }),
    declares("own", title),
    uses("a"),
    uses("b"),
    uses("child"),
  ];
  const plan = (edit: Parameters<typeof planNames>[1][number], on = nodes) =>
    planNames({ deck: blankDeck, slides, nodes: on, rows }, [edit]);

  it("renames what follows it on every linked slide, not a nearer namesake", () => {
    const { write, skipped } = plan({ node: "r1", name: "title", to: "head" });
    const renamed = [
      { ...title, name: "head" },
      { ...title, name: "sub", expression: "{{ head }}" },
    ];

    expect(skipped).toEqual([]);
    expect(write).toHaveLength(4);
    expect(write).toEqual(
      expect.arrayContaining([
        declares("r1", ...renamed),
        declares("r2", ...renamed),
        uses("a", "head"),
        uses("b", "head"),
      ]),
    );
  });

  it("refuses a rename that would break a linked copy", () => {
    const pair = nodes.map((entry) => ({
      ...entry,
      ...(entry.id === "r2" && { unsynced: ["core.base"] }),
      ...(["a", "b"].includes(entry.id) && { reference: "logo" }),
    }));
    const { write, skipped } = plan(
      { node: "r1", name: "title", to: "head" },
      pair,
    );

    expect(write).toEqual([]);
    expect(skipped[0]!.reason).toContain("node b is a linked copy");
  });

  it.each([
    ["already declared on node r1", "r1", "title", "sub"],
    ["still used on r1, r2, a, b", "r1", "title", undefined],
  ])("refuses: %s", (expected, id, name, to) => {
    const { write, skipped } = plan({ node: id, name, to });

    expect(write).toEqual([]);
    expect(skipped[0]!.reason).toContain(expected);
  });

  it("sets a value on every linked slide in the call that renames it", () => {
    const renamed = plan({ node: "r1", name: "title", to: "head" });
    const loaded = { deck: blankDeck, slides, nodes, rows: renamed.rows };
    const { write } = planVariables(
      nodes,
      renamed.rows,
      [{ node: "r1", name: "head", value: "New" }],
      aiDeck(loaded),
    );
    const heads = write.map((row) => [row.node, row.data.variables[0]]);
    const head = { ...title, name: "head", expression: "New" };

    expect(heads).toEqual([
      ["r1", head],
      ["r2", head],
    ]);
  });
});

describe("binding fields", () => {
  const nodes = [
    root(),
    node("a"),
    node("b"),
    node("box", { type: "core.shape" }),
  ];
  const stored = { content: "Hi", size: 30, colour: "#111111" };
  const rows = [
    declares(
      "root-id",
      title,
      { name: "accent", kind: "colour", expression: "#FF5A2A" },
      { name: "year", kind: "number", expression: "2026" },
    ),
    declares("b", { name: "near", kind: "string", expression: "B" }),
    row("a", "core.typography", stored),
    row("box", "core.shape", { kind: "rect", fill: { type: "none" } }),
  ];
  const plan = (
    id: string,
    bind: Record<string, string>,
    components = {},
    extra: ComponentRow[] = [],
  ) => {
    const all = [...rows, ...extra];

    return planFields(
      nodes,
      all,
      asEdits(id, components, bind),
      () => false,
      aiDeck({ deck: blankDeck, slides, nodes, rows: all }),
    );
  };
  const reason = (...args: Parameters<typeof plan>) => {
    const { write, skipped } = plan(...args);

    expect(write).toEqual([]);

    return skipped[0]!.reason;
  };
  const boundRow = row("a", "core.typography", {
    ...stored,
    $bind: { colour: "{{ accent }}" },
  });

  it("binds a field beside a value on another", () => {
    const { write, skipped } = plan(
      "a",
      { "core.typography.colour": "{{ accent }}" },
      { "core.typography": { size: 40 } },
    );

    expect(skipped).toEqual([]);
    expect(write[0]!.data).toEqual({
      ...stored,
      size: 40,
      $bind: { colour: "{{ accent }}" },
    });
  });

  it("binds a yes/no field to a comparison", () => {
    const { skipped } = plan("root-id", {
      "core.layout.fill": "{{ year > 2000 }}",
    });

    expect(skipped).toEqual([]);
  });

  it("accepts a font the deck uses only through a variable", () => {
    const face = declares("a", {
      name: "face",
      kind: "font",
      expression: "My Font",
    });
    const { skipped } = plan(
      "a",
      { "core.typography.font": "{{ face }}" },
      {},
      [face],
    );

    expect(skipped).toEqual([]);
  });

  it("shows a paint when binding its colour", () => {
    const { write } = plan("box", { "core.shape.fill.value": "{{ accent }}" });

    expect(write[0]!.data).toMatchObject({
      fill: { type: "colour", value: "#FF5A2A" },
      $bind: { "fill.value": "{{ accent }}" },
    });
  });

  it("unbinds, and does nothing when there was no bind", () => {
    const unbind = { "core.typography.colour": "" };

    for (const extra of [[], [boundRow]]) {
      const { write, skipped } = plan("a", unbind, {}, extra);

      expect(skipped).toEqual([]);
      expect(write[0]!.data).toEqual(stored);
    }
  });

  it.each([
    ["a", "core.typography.content", "{{ near }}", "Unknown variable"],
    ["a", "core.typography.size", "Year {{ year }}", "Expected number"],
    ["a", "core.typography.size", "{{ year }}", "size"],
    ["a", "core.typography.colour", "{{ title }}", "expected a hex colour"],
    ["a", "core.typography.font", "{{ title }}", "isn't a Quartz font"],
    ["box", "core.transform.position.x.y", "{{ year }}", "position"],
    ["a", "core.typography.content.0", "{{ title }}", "content"],
    ["a", "core.transform.position.x", "{{ year }}", "on core.text"],
    ["a", "core.shape.kind", "{{ title }}", "core.text has no core.shape"],
    ["root-id", "core.transform.opacity", "{{ year }}", "slide root"],
  ])("refuses %s %s = %s", (id, path, source, expected) => {
    expect(reason(id, { [path]: source })).toContain(expected);
  });

  it("refuses a field that's animated or also given a value", () => {
    const bind = { "core.typography.colour": "{{ accent }}" };
    const animated = row("a", "core.animation", {
      tracks: [{ type: "core.typography", path: ["colour"], keys: [] }],
    });
    expect(reason("a", bind, {}, [animated])).toContain(
      "animated — remove its track before binding it",
    );
    expect(
      plan("a", bind, { "core.typography": { colour: "#333333" } }).skipped,
    ).toContainEqual({
      node: "a",
      reason: "core.typography: send a value or a bind for colour, not both",
    });
  });
});

describe("writing to a bound field", () => {
  const nodes = [root(), node("a"), node("box", { type: "core.shape" })];
  const rows = [
    declares("root-id", title, {
      name: "accent",
      kind: "colour",
      expression: "#FF5A2A",
    }),
    row("a", "core.typography", {
      content: "",
      size: 30,
      $bind: { content: "{{ slides.index + 1 }}. {{ title }}" },
    }),
    row("box", "core.shape", {
      fill: { type: "colour", value: "#111111" },
      radius: 0,
      $bind: { "fill.value": "{{ accent }}" },
    }),
  ];
  const deck = aiDeck({ deck: blankDeck, slides, nodes, rows });
  const write = (id: string, component: ComponentType, patch: object) =>
    planFields(
      nodes,
      rows,
      asEdits(id, { [component]: patch }),
      () => false,
      deck,
    );

  it("set_fields names the variable, skipping built-ins", () => {
    expect(
      write("a", "core.typography", { content: "x" }).skipped[0]!.reason,
    ).toBe(
      "core.typography.content: bound to variable title on node root-id; use set_variables",
    );
  });

  it("set_text names the variable", () => {
    const edits = [{ node: "a", text: "x" }];

    expect(planText(nodes, rows, edits, deck.scope).skipped).toEqual([
      {
        node: "a",
        reason: "bound to variable title on node root-id; use set_variables",
      },
    ]);
  });

  it("sees a bind inside a field, unless the edit drops what it fills", () => {
    const fill = { type: "colour", value: "#222222" };

    expect(write("box", "core.shape", { fill }).skipped[0]!.reason).toContain(
      "core.shape.fill: bound to variable accent",
    );
    expect(
      write("box", "core.shape", { fill: { type: "none" } }).skipped,
    ).toEqual([]);
  });

  it("counts a bind as a change to its field", () => {
    const [edit] = asEdits("root-id", {}, { "core.layout.gap": "{{ year }}" });

    expect(editedFields(edit!)).toEqual(["gap"]);
  });
});
