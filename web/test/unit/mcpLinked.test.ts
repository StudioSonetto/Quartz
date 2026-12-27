import { beforeAll, expect, it } from "vitest";
import {
  planWrite,
  slideStates,
  withLinked,
  without,
} from "~~/server/mcp/linked";
import { readTree } from "~~/server/mcp/read";
import { deckScope } from "~~/server/mcp/variables";
import { node, registerCore, row } from "./coreTypes";

beforeAll(registerCore);

const group = { type: "core.group" as const };
const slides = ["s1", "s2", "s3"].map((id, index) => ({ id, index }));

// A linked group holding a logo on s1 and s2.
const loaded = {
  slides,
  nodes: slides.flatMap(({ id: s }) => [
    node(`${s}root`, { ...group, slides: s, path: ROOT_PATH }),
    node(`${s}title`, { slides: s, sort_order: 1 }),
    ...(s === "s3"
      ? []
      : [
          node(`${s}box`, {
            ...group,
            slides: s,
            name: "box",
            path: childPath(ROOT_PATH, `${s}box`),
            reference: "box",
          }),
          node(`${s}logo`, {
            slides: s,
            path: childPath(childPath(ROOT_PATH, `${s}box`), `${s}logo`),
            name: "logo",
            reference: "logo",
          }),
        ]),
  ]),
  rows: [],
};

const bySlide = (nodes: NodeModel[]) => Map.groupBy(nodes, (n) => n.slides);

it("copies what is added inside a linked group, and leaves other slides", () => {
  const before = slideStates(loaded);
  const s1 = before.get("s1")!;
  const added = node("new", {
    path: childPath(childPath(ROOT_PATH, "s1box"), "new"),
  });
  const after = withLinked(before, "s1", {
    nodes: [...s1.nodes, added],
    components: [...s1.components, row("new", "core.shape", { a: 1 })] as any,
  });
  const { upsert, rows, remove } = planWrite(before, after);
  const made = bySlide(upsert);

  expect([...made.keys()].sort()).toEqual(["s1", "s2"]);
  expect(made.get("s2")).toHaveLength(1);

  const copy = made.get("s2")![0]!;

  expect(copy.path).toBe(childPath(childPath(ROOT_PATH, "s2box"), copy.id));
  expect(copy.reference).toBe(made.get("s1")![0]!.reference);
  expect(rows.map((r) => r.node).sort()).toEqual([copy.id, "new"].sort());
  expect(remove).toEqual([]);
});

it("removes what is inside a linked group everywhere, but the group on one", () => {
  const before = slideStates(loaded);
  const gone = (id: string) =>
    planWrite(
      before,
      without(before, [loaded.nodes.find((n) => n.id === id)!]),
    ).remove.sort();

  expect(gone("s1logo")).toEqual(["s1logo", "s2logo"]);
  expect(gone("s1box")).toEqual(["s1box", "s1logo"]);
  expect(gone("s1title")).toEqual(["s1title"]);
});

it("marks linked nodes when read", () => {
  const read = readTree(
    loaded.nodes,
    loaded.rows,
    new Map(slides.map((s) => [s.id, s.index])),
    deckScope({ ...loaded, deck: { id: "d", title: "" } } as any),
  );
  const marks = read[0]!.nodes[0]!.children.map((n) => [n.id, n.linked]);

  expect(marks).toEqual([
    ["s1box", true],
    ["s1title", undefined],
  ]);
});
