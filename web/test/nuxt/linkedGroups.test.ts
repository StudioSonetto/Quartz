import { beforeEach, expect, it, vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { initModules } from "~/modules";

const hoisted = vi.hoisted(() => ({ saved: [] as any[] }));

mockNuxtImport("useRequestFetch", () => () => async (url: string, o: any) => {
  if (url === "/api/nodes/save") hoisted.saved.push(o.body);
  if (url === "/api/slides") return { ...o.body };
  if (!url.endsWith("/rows")) return {};

  return {
    nodes: o.query.slide.map((id: string) => rootOf(id, `root-${id}`)),
    rows: [],
  };
});

mockNuxtImport("useSupabaseClient", () => () => ({
  storage: { from: () => ({}) },
}));

type Item = [id: string, parent?: string, reference?: string];

const rootOf = (slides: string, id: string) => ({
  id,
  slides,
  name: "Slide",
  type: "core.group",
  path: "root",
  reference: "root",
  unsynced: null,
  locked: false,
  sort_order: 0,
});

function slide(s: string, items: Item[]) {
  const deck = useDeckStore();
  const paths = new Map([["", ROOT_PATH]]);

  for (const [id, parent = ""] of items)
    paths.set(id, childPath(paths.get(parent)!, id));

  const nodes = items.map(([id, , reference = null], i) => ({
    ...rootOf(s, id),
    name: id.split("-")[0]!,
    path: paths.get(id)!,
    type: items.some(([, parent]) => parent === id)
      ? "core.group"
      : "core.shape",
    reference,
    sort_order: i,
  }));
  const all = [rootOf(s, `root-${s}`), ...nodes] as NodeModel[];

  deck.components.set(s, normaliseComponents(all, []));
  deck.trees.set(s, buildTree(all));
}

const deckOf = () => useDeckStore();
const names = (s: string) =>
  flattenTree(deckOf().trees.get(s)!)
    .slice(1)
    .map((n) => n.name);
const find = (s: string, name: string) =>
  flattenTree(deckOf().trees.get(s)!).find((n) => n.name === name)!;
const all = () => ["s1", "s2", "s3"].map(names);
const inScene = (...inside: string[]) => ["scene", ...inside];
const settled = () => new Promise((done) => setTimeout(done));

function move(id: string, x: number) {
  const t = deckOf().getComponent(id, "core.transform")!;

  deckOf().updateStored(
    withData(t, { position: { ...t.data.position, x } }) as ComponentModel,
  );
}
const xOf = (id: string) =>
  deckOf().getComponent(id, "core.transform")!.data.position.x;

beforeEach(() => {
  setActivePinia(createPinia());
  initModules();
  hoisted.saved.length = 0;

  const deck = deckOf();

  deck.slides = ["s1", "s2", "s3"].map((id, index) => ({
    id,
    index,
    deck: "d",
  })) as any;
  deck.currentSlideId = "s1";
  const scene = (s: string) =>
    slide(s, [
      [`scene-${s}`, "", "scene"],
      [`cube-${s}`, `scene-${s}`, "cube"],
    ]);

  scene("s1");
  scene("s2");
  slide("s3", []);
});

it("carries what changes inside a linked group to its copies", async () => {
  const deck = deckOf();
  const both = (...inside: string[]) =>
    expect(all()).toEqual([inScene(...inside), inScene(...inside), []]);

  deck.createNode("ball", "core.shape", { parentId: "scene-s1" });
  both("cube", "ball");
  expect(find("s2", "ball").reference).toBe(find("s1", "ball").reference);
  await settled();
  expect(useAtelierStore().notice).toBe("Changed on 2 slides.");

  deck.selectNodes(["cube-s1", find("s1", "ball").id]);
  deck.groupSelection();
  await settled();
  both("Group", "cube", "ball");
  expect(find("s2", "cube").id).toBe("cube-s2");

  deck.selectNodes([find("s1", "Group").id]);
  deck.ungroupSelection();
  await settled();
  both("cube", "ball");

  deck.currentTree!.children[0]!.children.reverse();
  deck.reorderNodes();
  await settled();
  both("ball", "cube");

  deck.deleteNodes([find("s1", "cube")]);
  await settled();
  both("ball");

  await useHistoryStore().undo();
  both("ball", "cube");
});

it("leaves other slides alone outside a linked group", async () => {
  const deck = deckOf();

  deck.createNode("title", "core.shape");
  expect(all()[1]).toEqual(["scene", "cube"]);

  deck.deleteNodes([find("s1", "scene")]);
  await settled();
  expect(all()).toEqual([["title"], ["scene", "cube"], []]);
});

it("keeps what only one copy holds", () => {
  slide("s2", [
    ["scene-s2", "", "scene"],
    ["mine-s2", "scene-s2"],
    ["cube-s2", "scene-s2", "cube"],
  ]);
  deckOf().createNode("ball", "core.shape", { parentId: "scene-s1" });
  deckOf().deleteNodes([find("s1", "cube")]);

  expect(names("s2")).toEqual(["scene", "mine", "ball"]);
});

it("takes a node dragged out of the group off the copies", () => {
  const deck = deckOf();
  const root = deck.currentTree!;

  find("s1", "cube").reference = crypto.randomUUID();
  find("s2", "cube").reference = find("s1", "cube").reference;
  root.children.push(root.children[0]!.children.pop()!);
  deck.reorderNodes();

  expect(all()).toEqual([["scene", "cube"], ["scene"], []]);
  expect(find("s1", "cube").parent?.path).toBe(ROOT_PATH);
  expect(find("s1", "cube").reference).toBeNull();
});

it("links what is inside when a linked group is pasted", async () => {
  const deck = deckOf();

  slide("s1", [
    ["scene-s1", "", "hero"],
    ["cube-s1", "scene-s1"],
  ]);
  useClipboardStore().copySelection([find("s1", "scene")]);
  deck.currentSlideId = "s3";
  useClipboardStore().paste();
  await settled();

  const { reference } = find("s1", "cube");

  expect(reference).toBeTruthy();
  expect(find("s3", "cube").reference).toBe(reference);

  await useHistoryStore().undo();
  expect(names("s3")).toEqual([]);
  expect(find("s1", "cube").reference).toBeNull();
});

it("links matching children, and lets what differs differ", () => {
  slide("s1", [["scene-s1"], ["cube-s1", "scene-s1"], ["a-s1", "scene-s1"]]);
  slide("s2", [["scene-s2"], ["cube-s2", "scene-s2"], ["b-s2", "scene-s2"]]);
  move("cube-s2", 40);

  const { linkInside } = useLinkedGroups();

  linkInside(find("s1", "scene"), [find("s2", "scene")]);

  const [one, two] = [find("s1", "cube"), find("s2", "cube")];

  expect(one.reference).toBeTruthy();
  expect(two.reference).toBe(one.reference);
  expect([one.unsynced, two.unsynced]).toEqual([
    ["core.transform"],
    ["core.transform"],
  ]);
  expect(xOf("cube-s2")).toBe(40);
  expect(find("s1", "a").reference).toBeNull();
});

it("refuses while slides are loading and keeps the tree", () => {
  const deck = deckOf();

  deck.slides = [...deck.slides, { id: "s4", index: 3, deck: "d" }] as any;
  deck.deleteNodes([find("s1", "cube")]);

  const tree = deck.currentTree!;

  tree.children = [...tree.children, tree.children[0]!.children.pop()!];
  deck.reorderNodes();

  expect(all()).toEqual([["scene", "cube"], ["scene", "cube"], []]);
  expect(find("s1", "cube").parent?.name).toBe("scene");
  expect(useAtelierStore().notice).toMatch(/Still loading/);
});

it("fits every copy's box to content they share", () => {
  const deck = deckOf();
  const boxOf = (id: string) => deck.getComponent(id, "core.transform")!;
  const [one, two] = ["cube-s1", "cube-s2"] as const;

  deck.updateNode(one, { unsynced: ["core.transform"] });
  move(two, 100);

  const { position } = boxOf(one).data;
  const fit = (width: number, x: number) =>
    deck.updateWithContent(
      withData(boxOf(one), {
        size: { width, height: width },
        position: { ...position, x: position.x + x },
      }) as ComponentModel,
    );

  fit(480, -50);
  expect(boxOf(two).data.size).toEqual({ width: 480, height: 480 });
  expect(xOf(two)).toBe(50);

  deck.addComponent(one, "core.path");
  deck.updateNode(one, { unsynced: ["core.transform", "core.path"] });
  fit(200, 0);
  expect(boxOf(two).data.size.width).toBe(480);
});

it("saves nothing about a node that came and went", async () => {
  deckOf().createNode("ball", "core.shape", { parentId: "scene-s1" });
  await settled();
  await useHistoryStore().undo();
  await useDeckSync().flush();

  const [{ componentsToDelete, nodesToDelete }] = hoisted.saved;

  expect(componentsToDelete).toEqual([]);
  expect(nodesToDelete).toHaveLength(2);
  expect(nodesToDelete.every((n: any) => n.id)).toBe(true);
});

it("paints a copy that keeps its own colours", () => {
  const deck = deckOf();

  deck.updateNode("cube-s1", { unsynced: ["core.shape"] });
  deck.updateWithContent(
    withData(deck.getComponent("cube-s1", "core.shape")!, {
      strokeWidth: 9,
    }) as ComponentModel,
  );

  const width = (id: string) =>
    deck.getComponent(id, "core.shape")!.data.strokeWidth;

  expect(width("cube-s1")).toBe(9);
  expect(width("cube-s2")).not.toBe(9);
});

it("pastes a linked group as it is now, alone or with its slide", async () => {
  const deck = deckOf();
  const clip = useClipboardStore();

  clip.copySelection([find("s1", "scene")]);
  await clip.copySlide("s1");
  deck.createNode("ball", "core.shape", { parentId: "scene-s1" });
  await settled();
  deck.currentSlideId = "s3";
  deck.selectNodes(["root-s3"]);
  clip.paste();
  expect(names("s3")).toEqual(["scene", "cube", "ball"]);

  await clip.pasteSlide(0);
  expect(names(deck.slides[1]!.id)).toEqual(["scene", "cube", "ball"]);
});

it("ungroups a copy without losing what only it holds", async () => {
  const deck = deckOf();

  for (const s of ["s1", "s2"])
    slide(s, [
      [`scene-${s}`, "", "scene"],
      [`box-${s}`, `scene-${s}`, "box"],
      [`cube-${s}`, `box-${s}`, "cube"],
      [`own${s}-${s}`, `box-${s}`],
    ]);

  deck.selectNodes(["box-s1"]);
  deck.ungroupSelection();
  await settled();

  expect(all()).toEqual([
    ["scene", "cube", "owns1"],
    ["scene", "cube", "owns2"],
    [],
  ]);
  expect(find("s2", "owns2").id).toBe("owns2-s2");

  deck.createNode("ball", "core.shape", { parentId: "scene-s1" });
  find("s1", "ball").reference = null;
  deck.selectNodes([find("s1", "ball").id, "owns1-s1"]);
  deck.groupSelection();
  await settled();
  expect(names("s2")).not.toContain("Group");
});

it("keeps a copy that is locked on its own slide", () => {
  const deck = deckOf();

  deck.updateNode("cube-s1", { unsynced: ["locked"] });
  deck.updateNode("cube-s2", { locked: true });
  deck.deleteNodes([find("s1", "cube")]);

  expect(all()).toEqual([["scene"], ["scene", "cube"], []]);
});

it("links two pastes of a slide that is gone", async () => {
  const deck = deckOf();
  const clip = useClipboardStore();

  slide("s1", [
    ["scene-s1", "", "hero"],
    ["cube-s1", "scene-s1"],
  ]);
  await clip.copySlide("s1");
  slide("s1", []);
  await clip.pasteSlide(0);
  await clip.pasteSlide(0);

  const [one, two] = deck.slides.slice(1, 3).map((s) => find(s.id, "cube"));

  expect(one!.reference).toBeTruthy();
  expect(two!.reference).toBe(one!.reference);
});
