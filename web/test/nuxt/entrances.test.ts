import { beforeEach, describe, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { initModules } from "~/modules";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

const stored = (id: string, type: ComponentType) =>
  useDeckStore().getComponent(id, type)?.data;
const keys = (id: string) =>
  (stored(id, "core.animation")?.stateKeys ?? []).map(
    ({ t, name }: StateKey) => [t, name],
  );
const tree = (id: string) => useDeckStore().getNodeAsTree(id)!;
const trees = (...ids: string[]) => ids.map(tree);

beforeEach(async () => {
  setActivePinia(createPinia());
  initModules();
  usePlayhead().restByDefault(true);

  const deck = useDeckStore();
  const ids = ["a", "plain", "locked", "b"];
  const node = { slides: "s", reference: null };

  deck.slides = [{ id: "s" }] as any;
  deck.currentSlideId = "s";
  deck.trees.set(
    "s",
    buildTree([
      { ...node, id: "root", path: ROOT_PATH, type: "core.group" },
      ...ids.map((id, sort_order) => ({
        ...node,
        id,
        sort_order,
        path: `root.${id}`,
        type: "core.text",
        locked: id === "locked",
      })),
    ] as any),
  );
  deck.components.set(
    "s",
    ids.flatMap((id) => [
      { node: id, type: "core.base", data: { states: {} } },
      {
        node: id,
        type: "core.transform",
        data: effectiveDefaults("core.text", "core.transform"),
      },
    ]) as any,
  );
  await nextTick();
  useAnimationState().reset();
});

describe("adding an entrance", () => {
  it("keeps other states after it, and leaves them when removed", () => {
    const { place, startWith } = useStatePlan();
    const { addEnter, drop } = useEntrances();

    addEnter(trees("a"), "fade-in");
    startWith("a", "big");
    place("a", "wide", 1000);
    place("a", "small", 100);

    expect(keys("a")).toEqual([
      [0, "enter"],
      [400, "big"],
      [800, "small"],
      [1000, "small"],
      [1400, "wide"],
    ]);

    useAnimationState().setState("a", "enter");
    drop("a", "enter");

    expect(keys("a")[0]).toEqual([400, "big"]);
    expect(useAnimationState().activeState("a")).toBe("");
  });
});

describe("staggering entrances", () => {
  it("puts later bars back when the stagger comes back down", () => {
    const { addEnter, setStagger } = useEntrances();

    addEnter(trees("a", "b"), "fade-in");
    useStatePlan().place("b", "big", 600);

    const before = keys("b");

    for (const step of [100, 500, 300]) setStagger(trees("a", "b"), step);

    expect(keys("b").at(-1)).toEqual([1100, "big"]);

    setStagger(trees("a", "b"), 0);
    expect(keys("b")).toEqual(before);
  });
});
