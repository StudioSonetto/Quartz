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
    name: id,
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
const everywhere = (list: string[]) =>
  expect(["s1", "s2", "s3"].map(names)).toEqual([list, list, list]);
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
  slide("s1", [["scene"], ["cube", "scene"]]);
  slide("s2", []);
  slide("s3", []);
});

it("shares a node and its contents, and undoes it in one step", async () => {
  await useSharedStore().share("scene");

  everywhere(["scene", "cube"]);
  expect(find("s2", "cube").reference).toBe(find("s1", "cube").reference);
  expect(find("s2", "scene").unsynced).toEqual(["core.transform"]);
  expect(useAtelierStore().notice).toBe("Now on all 3 slides.");

  await useDeckSync().flush();

  expect(hoisted.saved[0].nodesToUpsert).toHaveLength(6);

  await useHistoryStore().undo();

  expect(["s1", "s2", "s3"].map(names)).toEqual([["scene", "cube"], [], []]);
  expect(find("s1", "scene").reference).toBeNull();

  await useHistoryStore().redo();

  everywhere(["scene", "cube"]);
});

it("reaches every slide when its contents change", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  deck.createNode("ball", "core.shape", { parentId: "scene" });
  await settled();
  everywhere(["scene", "cube", "ball"]);
  expect(useAtelierStore().notice).toBe("Changed on 3 slides.");

  deck.selectNodes(["cube", find("s1", "ball").id]);
  deck.groupSelection();
  await settled();
  everywhere(["scene", "Group", "cube", "ball"]);

  deck.deleteNodes([find("s1", "cube")]);
  await settled();
  everywhere(["scene", "Group", "ball"]);

  await useHistoryStore().undo();
  everywhere(["scene", "Group", "cube", "ball"]);
});

it("keeps where it is per slide, and shares the rest", async () => {
  await useSharedStore().share("scene");

  const cube = find("s2", "cube");

  move("cube", 40);
  expect(xOf(cube.id)).not.toBe(40);

  deckOf().updateNode("cube", { name: "box" });
  everywhere(["scene", "box"]);
});

it("deletes a shared node from every slide", async () => {
  await useSharedStore().share("scene");
  deckOf().deleteNodes([find("s1", "scene")]);
  await settled();

  everywhere([]);
  expect(useAtelierStore().notice).toBe("Deleted from 3 slides.");
});

it("keeps it on this slide only when moved out or into a group", async () => {
  await useSharedStore().share("scene");
  useSharedStore().unshare("scene");
  expect(["s1", "s2", "s3"].map(names)).toEqual([["scene", "cube"], [], []]);
  expect(find("s1", "cube").reference).toBeNull();

  slide("s1", [["scene"], ["other"], ["cube", "scene"], ["in", "other"]]);
  await useSharedStore().share("scene");
  deckOf().selectNodes(["scene", "other"]);
  deckOf().groupSelection();

  expect(names("s1")).toContain("scene");
  expect([names("s2"), names("s3")]).toEqual([[], []]);
  expect(useSharedStore().list).toEqual([]);
});

it("pastes and duplicates a shared node as an unlinked one", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  deck.selectNodes(["scene"]);
  useClipboardStore().duplicateSelection();
  useClipboardStore().copySelection([find("s1", "cube")]);
  deck.currentSlideId = "s2";
  deck.selectNodes([]);
  useClipboardStore().paste();

  expect(names("s3")).toEqual(["scene", "cube"]);
  expect(names("s1")).toHaveLength(4);
  expect(names("s2")).toHaveLength(3);
  expect(useSharedStore().list).toHaveLength(1);
  expect(deck.trees.get("s2")!.children.map((n) => !!n.reference)).toEqual([
    true,
    false,
  ]);
});

it("refuses while slides are loading and keeps the tree", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  deck.slides = [...deck.slides, { id: "s4", index: 3, deck: "d" }] as any;
  deck.deleteNodes([find("s1", "cube")]);

  const tree = deck.currentTree!;

  tree.children = [...tree.children, tree.children[0]!.children.pop()!];
  deck.reorderNodes();

  everywhere(["scene", "cube"]);
  expect(find("s1", "cube").parent?.name).toBe("scene");
  expect(useAtelierStore().notice).toMatch(/Still loading/);
});

it("asks before replacing a linked copy that differs", async () => {
  slide("s1", [
    ["scene", "", "x"],
    ["cube", "scene"],
  ]);
  slide("s2", [
    ["twin", "", "x"],
    ["old", "twin"],
  ]);
  move("twin", 7);

  const sharing = useSharedStore().share("scene");

  expect(sharedPrompt.value?.slides).toBe(1);
  sharedPrompt.value!.answer(false);
  await sharing;
  expect(names("s2")).toEqual(["twin", "old"]);

  const again = useSharedStore().share("scene");

  sharedPrompt.value!.answer(true);
  await again;
  everywhere(["scene", "cube"]);
  expect(find("s2", "scene").id).toBe("twin");
  expect(xOf("twin")).toBe(7);
});

it("hides on one slide and shows it where the nearest slide has it", async () => {
  const shared = useSharedStore();

  await shared.share("scene");

  const { reference } = shared.list[0]!;

  move(find("s1", "scene").id, 10);
  move(find("s3", "scene").id, 30);
  shared.hide(reference, ["s2"]);
  expect(names("s2")).toEqual([]);

  shared.show(reference, ["s2"]);
  expect(xOf(find("s2", "scene").id)).toBe(10);

  shared.hide(reference, ["s1", "s2"]);
  shared.hide(reference, ["s3"]);
  expect(names("s3")).toEqual(["scene", "cube"]);
  expect(shared.list[0]).toMatchObject({ here: false, slides: ["s3"] });
});

it("gives a new slide what the slide before shows, and again on redo", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  move("scene", 10);
  await settled();

  const { id } = await deck.insertNewSlides("d");
  const made = find(id, "scene").id;

  expect(xOf(made)).toBe(10);

  await useHistoryStore().undo();
  await useHistoryStore().redo();
  expect(names(id)).toEqual(["scene", "cube"]);
  expect(find(id, "scene").id).toBe(made);

  const { reference } = useSharedStore().list[0]!;

  useSharedStore().hide(reference, [id]);
  expect(names((await deck.insertNewSlides("d")).id)).toEqual([]);
});

it("updates a pasted slide to what is shared now", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  await useClipboardStore().copySlide("s1");
  deck.deleteNodes([find("s1", "cube")]);
  await useClipboardStore().pasteSlide(0);

  expect(names(deck.slides[1]!.id)).toEqual(["scene"]);
});

it("sends a shared node behind or in front on every slide", async () => {
  const deck = deckOf();
  const run = (op: string) => useCommands().run(`core.order.${op}`);

  slide("s1", [["title"], ["logo"]]);
  slide("s2", [["text"]]);
  await useSharedStore().share("logo");
  expect(names("s2")).toEqual(["text", "logo"]);

  deck.createNode("new", "core.shape");
  expect(names("s1")).toEqual(["title", "new", "logo"]);

  deck.selectNodes(["logo"]);
  await run("back");
  expect([names("s1"), names("s2")]).toEqual([
    ["logo", "title", "new"],
    ["logo", "text"],
  ]);

  await run("forward");
  expect(names("s1")).toEqual(["title", "new", "logo"]);
});

it("does not put a shared node in the slide's grid", async () => {
  const deck = deckOf();
  const layout = deck.getComponent("root-s1", "core.layout")!;

  slide("s1", [["title"], ["logo"]]);
  deck.updateStored(withData(layout, { mode: "grid" }) as ComponentModel);
  await useSharedStore().share("logo");

  const { isGridChild } = useNodeComponents();

  expect(
    ["title", "logo"].map((name) => isGridChild(find("s1", name))),
  ).toEqual([true, false]);
});

it("places something new on every slide, and moves it on one", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");
  await settled();

  const end = useHistoryStore().begin("Add");
  const id = deck.createNode("ball", "core.shape", { parentId: "scene" })!;

  move(id, 70);
  end();
  expect(xOf(find("s3", "ball").id)).toBe(70);

  move(id, 90);
  expect(xOf(find("s3", "ball").id)).toBe(70);
  expect(useAtelierStore().noticeAction?.label).toBe("Apply to all");

  useAtelierStore().noticeAction!.run();
  expect(xOf(find("s3", "ball").id)).toBe(90);
});

it("makes only this slide glide", async () => {
  const deck = deckOf();
  const kinds = () =>
    ["s1", "s2", "s3"].map(
      (s) => deck.getComponent(`root-${s}`, "core.transition")!.data.kind,
    );

  await useSharedStore().share("scene");
  deck.currentSlideId = "s2";

  const node = find("s2", "scene");

  expect(useSharedStore().jumps(node, "core.transform")).toBe(false);
  move(node.id, 50);
  expect(useSharedStore().jumps(node, "core.transform")).toBe(true);

  useSharedStore().makeGlide();
  expect(kinds()).toEqual(["none", "magic", "none"]);
  expect(useSharedStore().jumps(node, "core.transform")).toBe(false);
});

it("makes no copies of a paid type while it is locked", async () => {
  const deck = deckOf();

  await useSharedStore().share("scene");

  const { reference } = useSharedStore().list[0]!;

  useSharedStore().hide(reference, ["s2"]);

  for (const s of ["s1", "s3"])
    deck.components.get(s)!.push({
      node: find(s, "cube").id,
      type: "paid.fx",
      data: {},
    } as any);

  registerModule({
    id: "paid",
    nodeTypes: [],
    componentTypes: [{ type: "paid.fx", paid: true } as any],
  });
  vi.stubGlobal("confirm", () => false);
  setUnlockedModules(["core"]);
  useSharedStore().show(reference, ["s2"]);
  expect(names("s2")).toEqual([]);

  useSharedStore().hide(reference, ["s3"]);
  expect(names("s3")).toEqual(["scene", "cube"]);

  expect(names((await deck.insertNewSlides("d")).id)).toEqual([]);
});

it("keeps an edit that lands while it asks to replace", async () => {
  slide("s1", [
    ["scene", "", "x"],
    ["cube", "scene"],
  ]);
  slide("s2", [
    ["twin", "", "x"],
    ["old", "twin"],
  ]);

  const sharing = useSharedStore().share("scene");

  slide("s2", [["twin", "", "x"], ["old", "twin"], ["remote"]]);
  sharedPrompt.value!.answer(true);
  await settled();
  sharedPrompt.value!.answer(true);
  await sharing;

  expect(names("s2")).toContain("remote");
});

it("fits every copy's box to content they share", async () => {
  const deck = deckOf();
  const boxOf = (id: string) => deck.getComponent(id, "core.transform")!;
  const at = (id: string) => boxOf(id).data.position.x;

  slide("s1", [["logo"]]);
  await useSharedStore().share("logo");

  const two = find("s2", "logo").id;

  move(two, 100);

  const { position } = boxOf("logo").data;
  const size = { width: 480, height: 480 };
  const left = { ...position, x: position.x - 50 };
  const further = { ...position, x: position.x - 70 };

  deck.updateWithContent(
    withData(boxOf("logo"), { size, position: left }) as ComponentModel,
  );
  expect(boxOf(two).data.size).toEqual(size);
  expect(at(two)).toBe(50);

  deck.updateWithContent(
    withData(boxOf("logo"), { position: further }) as ComponentModel,
  );
  expect(at(two)).toBe(30);
});

it("keeps a shared image until every slide has loaded", async () => {
  const deck = deckOf();

  slide("s1", [["logo"]]);
  await useSharedStore().share("logo");
  deck.slides = [...deck.slides, { id: "s4", index: 3, deck: "d" }] as any;

  const row = { node: "logo", type: "core.media", data: { src: "a.png" } };

  deck.components.get("s1")!.push(row as any);
  await applyMedia([row as any], "src", "b.png");

  expect(deck.getComponent("logo", "core.media")!.data.src).toBe("a.png");
});

it("refuses to group a shared node while slides are loading", async () => {
  const deck = deckOf();

  slide("s1", [["scene"], ["cube", "scene"], ["box"], ["in", "box"]]);
  await useSharedStore().share("scene");
  deck.slides = [...deck.slides, { id: "s4", index: 3, deck: "d" }] as any;

  const root = deck.currentTree!;
  const scene = root.children.find((n) => n.name === "scene")!;

  root.children = root.children.filter((n) => n !== scene);
  root.children.find((n) => n.name === "box")!.children.push(scene);
  deck.reorderNodes();

  expect(find("s1", "scene").parent?.path).toBe(ROOT_PATH);
  expect(names("s2")).toEqual(["scene", "cube"]);
});

it("lets a slide keep its own look for what isn't synced", async () => {
  const deck = deckOf();
  const width = (id: string) =>
    deck.getComponent(id, "core.shape")!.data.strokeWidth;
  const stroke = (id: string, strokeWidth: number) =>
    deck.updateStored(
      withData(deck.getComponent(id, "core.shape")!, {
        strokeWidth,
      }) as ComponentModel,
    );

  await useSharedStore().share("scene");
  deck.updateNode("cube", { unsynced: ["core.transform", "core.shape"] });

  const two = find("s2", "cube").id;

  stroke(two, 9);
  deck.createNode("ball", "core.shape", { parentId: "scene" });
  await settled();
  everywhere(["scene", "cube", "ball"]);
  expect(width(two)).toBe(9);

  move("scene", 40);
  deck.updateNode("scene", { unsynced: [] });
  expect(xOf(find("s2", "scene").id)).toBe(40);
  move("scene", 60);
  expect(xOf(find("s2", "scene").id)).toBe(60);
});

it("names the link after the node, and renames it everywhere", async () => {
  const shared = useSharedStore();

  slide("s2", [["other", "", "scene"]]);
  await shared.share("scene");
  expect(find("s3", "scene").reference).toBe("scene 2");

  expect(shared.rename(find("s1", "scene"), "scene")).toMatch(/already/);
  expect(shared.rename(find("s1", "scene"), "hero")).toBeUndefined();
  expect(shared.list).toMatchObject([
    { reference: "hero", slides: ["s1", "s2", "s3"] },
  ]);
});

it("takes the side it is dragged to", async () => {
  const shared = useSharedStore();
  const drag = (name: string, to: number) => {
    const root = deckOf().currentTree!;
    const node = find("s1", name);
    const rest = root.children.filter((n) => n !== node);

    root.children = rest.toSpliced(to, 0, node);
    shared.dropped(node.id);
  };

  slide("s1", [["title"], ["logo"]]);
  slide("s2", [["text"]]);
  await shared.share("logo");

  drag("logo", 0);
  expect([names("s1"), names("s2")]).toEqual([
    ["logo", "title"],
    ["logo", "text"],
  ]);

  drag("logo", 1);
  expect(names("s2")).toEqual(["text", "logo"]);
});

it("saves nothing about a node that came and went", async () => {
  await useSharedStore().share("scene");
  useSharedStore().unshare("scene");
  await useDeckSync().flush();

  const [{ componentsToDelete, nodesToDelete }] = hoisted.saved;

  expect(componentsToDelete).toEqual([]);
  expect(nodesToDelete.every((n: any) => n.id)).toBe(true);
});

it("puts a node on the slides picked", async () => {
  const shared = useSharedStore();
  const pick = (...slides: string[]) =>
    shared.setSlides(find("s1", "scene").id, slides);
  const on = () => ["s1", "s2", "s3"].filter((s) => names(s).includes("scene"));

  await pick("s1", "s3");
  expect(on()).toEqual(["s1", "s3"]);
  expect(names("s3")).toEqual(["scene", "cube"]);

  await pick("s1", "s2", "s3");
  expect(on()).toEqual(["s1", "s2", "s3"]);

  await pick("s1", "s2");
  expect(on()).toEqual(["s1", "s2"]);
  expect(shared.slidesOf(find("s1", "scene"))).toEqual(["s1", "s2"]);

  await pick("s1");
  expect(on()).toEqual(["s1"]);
  expect(find("s1", "scene").reference).toBeNull();
});

it("takes a plain linked node off a slide without asking", async () => {
  slide("s1", [["logo", "", "x"]]);
  slide("s2", [["logo2", "", "x"]]);
  slide("s3", [["logo3", "", "x"]]);

  await useSharedStore().setSlides("logo", ["s1", "s3"]);

  expect([names("s1"), names("s2"), names("s3")]).toEqual([
    ["logo"],
    [],
    ["logo"],
  ]);
});
