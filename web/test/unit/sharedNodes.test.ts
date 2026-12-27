import { beforeEach, expect, it } from "vitest";
import {
  copyShared,
  matchShared,
  settleSlides,
  settleSource,
} from "#shared/utils/sharedNodes";
import { registerCore } from "./coreTypes";

type Item = {
  id: string;
  in?: string;
  ref?: string | null;
  shared?: "back" | "front";
  x?: number;
  text?: string;
};

function state(slides: string, items: Item[]): SlideState {
  const paths = new Map([["", ROOT_PATH]]);

  for (const { id, in: parent = "" } of items)
    paths.set(id, childPath(paths.get(parent)!, id));

  const nodes = items.map(({ id, ref = null, in: parent = "" }, i) => ({
    id,
    slides,
    name: "node",
    type:
      ref === "box" || items.some((n) => n.in === id)
        ? "core.group"
        : "core.text",
    path: paths.get(id)!,
    reference: ref,
    unsynced: ref ? ["core.transform"] : null,
    locked: false,
    sort_order: items.filter((n, at) => at < i && (n.in ?? "") === parent)
      .length,
  }));
  const root = {
    ...nodes[0]!,
    id: `root-${slides}`,
    path: ROOT_PATH,
    type: "core.group",
    reference: "root",
    unsynced: null,
    sort_order: 0,
  };

  return {
    nodes: [root, ...nodes],
    components: items.flatMap(({ id, shared, x = 0, text = "" }) => [
      { node: id, type: "core.base", data: shared ? { shared } : {} },
      { node: id, type: "core.transform", data: { position: { x } } },
      { node: id, type: "core.typography", data: { text } },
    ]),
  } as any;
}

const outline = ({ nodes }: SlideState) => {
  const walk = (tree: Tree): any =>
    tree.children.length ? [tree.id, tree.children.map(walk)] : tree.id;

  return buildTree(nodes).children.map(walk);
};
const dataOf = ({ components }: SlideState, node: string, type: string) =>
  components.find((c) => c.node === node && c.type === type)?.data as any;

const scene = (id: string, x = 0): Item => ({
  id,
  ref: "scene",
  shared: "back",
  x,
});
const cube = (id: string, parent: string, x = 0): Item => ({
  id,
  in: parent,
  ref: "cube",
  x,
});

beforeEach(registerCore);

it("copies an added child and drops a deleted one", () => {
  const a = state("a", [
    scene("a1"),
    cube("a2", "a1"),
    { id: "a3", in: "a1", ref: "new", text: "hi" },
  ]);
  const b = state("b", [
    scene("b1"),
    cube("b2", "b1"),
    { id: "b9", in: "b1", ref: "gone" },
    { id: "own" },
  ]);
  const out = matchShared(a, b);
  const added = out.nodes.find((n) => n.reference === "new")!;

  expect(outline(out)).toEqual([["b1", ["b2", added.id]], "own"]);
  expect(added.slides).toBe("b");
  expect(added.id).not.toBe("a3");
  expect(dataOf(out, added.id, "core.typography")).toEqual({ text: "hi" });
  expect(out.components.some((c) => c.node === "b9")).toBe(false);
  expect(matchShared(a, out)).toBe(out);
});

it("moves a child inside, keeping its id and its own place", () => {
  const box = (id: string, parent: string): Item => ({
    id,
    in: parent,
    ref: "box",
  });
  const a = state("a", [scene("a1"), box("a2", "a1"), cube("a3", "a2", 1)]);
  const b = state("b", [scene("b1", 5), cube("b3", "b1", 7), box("b2", "b1")]);
  const out = matchShared(a, b);

  expect(outline(out)).toEqual([["b1", [["b2", ["b3"]]]]]);
  expect(dataOf(out, "b3", "core.transform").position.x).toBe(7);
  expect(dataOf(out, "b1", "core.transform").position.x).toBe(5);
});

it("orders behind, own, in front", () => {
  const a = state("a", [
    { id: "logo", ref: "logo", shared: "front" },
    scene("scene"),
    { id: "title" },
  ]);
  const settled = settleSource(a);

  expect(outline(settled)).toEqual(["scene", "title", "logo"]);
  expect(settleSource(settled)).toBe(settled);

  const b = state("b", [
    { id: "text" },
    { id: "logo2", ref: "logo", shared: "front" },
    scene("scene2"),
  ]);

  expect(outline(matchShared(settled, b))).toEqual(["scene2", "text", "logo2"]);
});

it("stops sharing a node dropped into a group", () => {
  const out = settleSource(
    state("a", [
      { id: "group" },
      { ...scene("s"), in: "group" },
      cube("c", "s"),
    ]),
  );

  expect(dataOf(out, "s", "core.base")).toEqual({});
  for (const id of ["s", "c"])
    expect(out.nodes.find((n) => n.id === id)).toMatchObject({
      reference: null,
      unsynced: null,
    });
});

it("links what is inside, with a new link where another slide uses it", () => {
  const a = state("a", [
    scene("s"),
    { id: "new", in: "s" },
    { id: "footer", in: "s", ref: "footer" },
    { id: "outside", ref: "footer2" },
  ]);
  const out = settleSource(a, new Set(["footer", "footer2"]));
  const find = (id: string) => out.nodes.find((n) => n.id === id)!;

  expect(find("new").reference).toBeTruthy();
  expect(find("new").unsynced).toEqual(["core.transform"]);
  expect(find("footer").reference).not.toBe("footer");
  expect(find("outside").reference).toBe("footer2");
});

it("leaves linked nodes that aren't shared alone", () => {
  const a = state("a", [{ id: "a1", ref: "footer" }, cube("a2", "a1")]);
  const b = state("b", [{ id: "b1", ref: "footer" }]);

  expect(settleSource(a)).toBe(a);
  expect(matchShared(a, b)).toBe(b);
});

it("copies shared nodes for another slide", () => {
  const a = state("a", [scene("s", 3), cube("c", "s"), { id: "own" }]);
  const { nodes, components } = copyShared(a, "b");

  expect(nodes.map((n) => [n.reference, n.slides])).toEqual([
    ["scene", "b"],
    ["cube", "b"],
  ]);
  expect(nodes.some((n) => ["s", "c"].includes(n.id))).toBe(false);
  expect(components).toHaveLength(6);
  expect(copyShared(a, "b", new Set(["other"])).nodes).toEqual([]);
});

it("leaves a node the edited slide hides where it is", () => {
  const all = ["a", "b", "c"].map((ref) => ({
    id: `t-${ref}`,
    ref,
    shared: "back" as const,
  }));
  const target = state("two", all);
  const source = state(
    "one",
    all.flatMap((n) => (n.ref === "b" ? [] : [{ ...n, id: `s-${n.ref}` }])),
  );

  expect(matchShared(source, target)).toBe(target);
});

it("unlinks what is moved out of a shared node", () => {
  const box = { ref: "box", shared: "back" as const };
  const { now } = settleSlides(
    state("one", [
      { id: "s-box", ...box },
      { id: "s-cube", ref: "cube" },
    ]),
    [
      {
        id: "two",
        state: state("two", [
          { id: "t-box", ...box },
          { id: "t-cube", ref: "cube", in: "t-box" },
        ]),
      },
    ],
  );
  const cube = now.nodes.find((n) => n.id === "s-cube")!;

  expect([cube.reference, cube.unsynced]).toEqual([null, null]);
});
