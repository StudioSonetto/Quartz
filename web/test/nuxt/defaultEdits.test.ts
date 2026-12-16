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
          data: { position: { x: 100, y: 0 }, opacity: 1, scale: 1 },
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
    useAnimationState().reset();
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
    expect(stored()).toMatchObject({ position: { x: 100 }, opacity: 1 });
  });

  describe("with a state", () => {
    const named = (stateKeys: object[] = []) => {
      const seeded = seed();
      const { store } = seeded;

      store.components.get("s")!.push({
        node: "n",
        type: "core.base",
        data: {
          settled: true,
          states: { big: { overrides: { "core.transform": { scale: 2 } } } },
        },
      } as any);
      store.updateComponent({
        node: "n",
        type: "core.animation",
        data: { tracks: [], stateKeys },
      } as any);

      const override = () =>
        store.getComponent("n", "core.base")!.data.states.big.overrides[
          "core.transform"
        ];

      return { ...seeded, override };
    };

    it("puts an edit in the active state and leaves Default", () => {
      const { stored, trackOf, moveTo, override } = named();
      const before = stored();

      useAnimationState().editPose("n", "big");
      moveTo(300);

      expect(stored()).toEqual(before);
      expect(override()).toEqual({ scale: 2, position: { x: 300 } });
      expect(trackOf("x")).toBeUndefined();

      moveTo(100);

      expect(override()).toEqual({ scale: 2 });
    });

    it("keeps its other changes when an edit starts from Default", () => {
      const { store, override } = named();

      useAnimationState().editPose("n", "big");
      store.updateComponent(
        withData(store.getComponent("n", "core.transform")!, { opacity: 0.5 }),
      );

      expect(override()).toEqual({ scale: 2, opacity: 0.5 });
    });

    it("edits the pose that plays, even past Default's value", () => {
      const { store, stored, trackOf, override } = named([
        { t: 0, name: "big" },
      ]);
      const before = stored();
      const scaleTo = (scale: number) =>
        store.updateComponent(
          withData(
            useNodeComponents().getNodeComponent("n", "core.transform")!,
            { scale },
          ),
        );

      usePlayhead().seek(0);

      for (const scale of [3, 1, 0.5]) {
        scaleTo(scale);

        expect(override()).toEqual({ scale });
      }

      expect(trackOf("scale")).toBeUndefined();
      expect(stored()).toEqual(before);
    });

    it("binds a field in the pose that sets it", () => {
      const { store, stored, override } = named([{ t: 0, name: "big" }]);
      const before = stored();
      const bind = (source: string) => {
        const shown = useNodeComponents().getNodeComponent(
          "n",
          "core.transform",
        )!;

        store.updateComponent({
          ...shown,
          data: writeBind(shown.data, "scale", source),
        });
      };

      usePlayhead().seek(0);
      bind("{{ year }}");

      expect(override().$bind).toEqual({ scale: "{{ year }}" });

      bind("");

      expect(override()).toEqual({ scale: 2 });
      expect(stored()).toEqual(before);
    });

    it("is left once it's gone, or another node is selected", async () => {
      const { store } = named();
      const { editPose, activeState } = useAnimationState();
      const scope = effectScope();

      scope.run(useLeaveStates);
      store.selectNodes(["n"]);
      await nextTick();
      editPose("n", "big");
      await nextTick();

      expect(activeState("n")).toBe("big");

      store.updateComponent({
        node: "n",
        type: "core.base",
        data: { states: {} },
      } as any);
      await nextTick();

      expect(activeState("n")).toBe("");
      scope.stop();
    });
  });
});
