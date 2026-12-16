import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { registerModule, __resetRegistry } from "~/modules/registry";
import { useDeckStore } from "~/stores/useDeckStore";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

const OPACITY = {
  type: "core.transform",
  path: ["opacity"],
  keys: [
    { t: 0, value: 0 },
    { t: 800, value: 1 },
  ],
};

const at = (id: string, path: string, type: string) => ({
  id,
  slides: "s",
  name: id,
  path,
  type,
  reference: null,
  sort_order: 0,
});

function seed(tracks: object[] = [], linked = false) {
  const store = useDeckStore();

  store.slides = [{ id: "s" }, ...(linked ? [{ id: "s2" }] : [])] as any;
  store.currentSlideId = "s";
  store.trees = new Map([
    [
      "s",
      buildTree([
        at("root", ROOT_PATH, "core.group"),
        { ...at("n", "root.n", "core.text"), reference: "title" },
      ] as any),
    ],
  ]);
  store.components = new Map([
    [
      "s",
      [
        {
          node: "n",
          type: "core.transform",
          data: { position: { x: 100, y: 0 }, opacity: 1 },
        },
        { node: "n", type: "core.animation", data: { tracks, stateKeys: [] } },
      ] as any,
    ],
  ]);

  if (linked) {
    store.trees.set(
      "s2",
      buildTree([
        { ...at("root2", ROOT_PATH, "core.group"), slides: "s2" },
        { ...at("m", "root.m", "core.text"), slides: "s2", reference: "title" },
      ] as any),
    );
    store.components.set("s2", []);
  }

  const stored = () => store.getComponent("n", "core.transform")!.data;
  const trackOf = (key: string) =>
    (store.getComponent("n", "core.animation")!.data.tracks as Track[]).find(
      (track) => track.path.at(-1) === key,
    );

  function moveTo(x: number) {
    const shown = useNodeComponents().getNodeComponent("n", "core.transform")!;

    store.updateComponent(
      withData(shown, { position: { ...shown.data.position, x } }),
    );
  }

  return { store, stored, trackOf, moveTo };
}

describe("editing an animated node", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    __resetRegistry();
    registerModule({
      id: "core",
      nodeTypes: [],
      componentTypes: [{ type: "core.transform" } as any],
    });
    usePlayhead().restByDefault(true);
  });

  afterEach(() => {
    usePlayhead().restByDefault(false);
    usePlayhead().reset();
  });

  it("changes Default at rest and adds no key", () => {
    const { stored, trackOf, moveTo } = seed();

    moveTo(300);

    expect(stored().position.x).toBe(300);
    expect(trackOf("x")).toBeUndefined();
  });

  it("only keys in Animate, and follows a drag back to Default", () => {
    const { stored, trackOf, moveTo } = seed();

    usePlayhead().seek(400);
    moveTo(300);

    expect(stored().position.x).toBe(100);
    expect(trackOf("x")!.keys).toEqual([
      { t: 0, value: 100 },
      { t: 400, value: 300 },
    ]);

    moveTo(100);

    expect(trackOf("x")!.keys.at(-1)).toEqual({ t: 400, value: 100 });
  });

  it("still pushes unchanged content to new linked copies in Animate", () => {
    const { store, stored } = seed([], true);
    const component = store.getComponent("n", "core.transform")!;

    usePlayhead().seek(400);
    store.updateComponent({ ...component, data: { ...component.data } });

    expect(store.getComponent("m", "core.transform")?.data).toEqual(stored());
  });

  it("leaves a drag's other keyed fields alone", () => {
    const { stored, trackOf, moveTo } = seed([OPACITY]);

    usePlayhead().seek(400);
    moveTo(300);

    expect(trackOf("opacity")).toEqual(OPACITY);
    expect(stored()).toEqual({ position: { x: 100, y: 0 }, opacity: 1 });
  });
});
