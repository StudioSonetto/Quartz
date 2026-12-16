import { beforeEach, describe, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import layout from "~/modules/core/components/layout/data";
import { registerModule, __resetRegistry } from "~/modules/registry";
import { useDeckStore } from "~/stores/useDeckStore";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

const BACKGROUND = "core.layout.background";
const SLIDES = [1, 2, 3];

const root = (n: number) => ({
  id: `root-${n}`,
  slides: `slide-${n}`,
  name: `root-${n}`,
  path: ROOT_PATH,
  type: "core.group",
  reference: "root",
  sort_order: 0,
});

const paint = (value: string) => ({ type: "colour", value });

function seed(base: object = {}) {
  const store = useDeckStore();

  store.slides = SLIDES.map((n) => ({ id: `slide-${n}` })) as any;
  store.currentSlideId = "slide-1";
  store.trees = new Map(
    SLIDES.map((n) => [`slide-${n}`, buildTree([root(n)] as any)]),
  );
  store.components = new Map(
    SLIDES.map((n) => [
      `slide-${n}`,
      [
        {
          node: `root-${n}`,
          type: "core.layout",
          data: { mode: "free", background: paint("#000") },
        },
        { node: `root-${n}`, type: "core.base", data: base },
      ],
    ]),
  ) as any;

  const layoutOf = (n: number) =>
    store.getComponent(`root-${n}`, "core.layout")!;
  const edit = (n: number, patch: object) =>
    store.updateComponent({
      ...layoutOf(n),
      data: { ...layoutOf(n).data, ...patch },
    });
  const colours = () => SLIDES.map((n) => layoutOf(n).data.background.value);

  return { store, layoutOf, edit, colours };
}

describe("slide layout", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    __resetRegistry();
    registerModule({
      id: "core",
      nodeTypes: [],
      componentTypes: [{ ...layout, icon: "", inspector: {} } as any],
    });
    useAnimationState().setState("root-1", "");
  });

  it("guides edit the slide itself while it shows a state", () => {
    const states = {
      hot: { overrides: { "core.layout": { mode: "grid" } } },
    };
    const { store, layoutOf } = seed({ states });
    useAnimationState().setState("root-1", "hot");

    useMarginGuides().setMargin("top", 50);

    expect(layoutOf(1).data.guides.top).toBe(50);
    expect(store.getComponent("root-1", "core.base")!.data.states).toEqual(
      states,
    );
  });

  it("unlinking one slide's background leaves the others linked", () => {
    const { store, edit, colours } = seed();

    store.updateNode("root-3", {
      unsynced: [...unsyncedOf(root(3)), BACKGROUND],
    });
    edit(3, { background: paint("#F00") });
    edit(1, { background: paint("#0F0") });

    expect(colours()).toEqual(["#0F0", "#0F0", "#F00"]);
  });

  it("linking a slide again takes the shared background", () => {
    const { store, edit, colours } = seed();
    const linked = unsyncedOf(root(3));

    store.updateNode("root-3", { unsynced: [...linked, BACKGROUND] });
    edit(3, { background: paint("#F00") });
    store.updateNode("root-3", { unsynced: linked });
    edit(3, { gap: 4 });

    expect(colours()).toEqual(["#000", "#000", "#000"]);
  });
});
