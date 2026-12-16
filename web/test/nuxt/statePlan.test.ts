import { beforeEach, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { registerModule, __resetRegistry } from "~/modules/registry";
import { useDeckStore } from "~/stores/useDeckStore";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

beforeEach(() => {
  setActivePinia(createPinia());
  __resetRegistry();
  registerModule({
    id: "core",
    nodeTypes: [],
    componentTypes: [
      { type: "core.animation", defaultData: () => ({ tracks: [] }) } as any,
    ],
  });
});

it("places a state on the timeline, says when it plays, and removes it", () => {
  const deck = useDeckStore();
  const node = { slides: "s", reference: null, sort_order: 0 };
  const handler = { on: "hover", action: "toggleState", state: "big" };

  deck.slides = [{ id: "s" }] as any;
  deck.currentSlideId = "s";
  deck.trees.set(
    "s",
    buildTree([
      { ...node, id: "root", path: ROOT_PATH, type: "core.group" },
      { ...node, id: "n", path: "root.n", type: "core.text" },
    ] as any),
  );
  deck.components.set("s", [
    {
      node: "n",
      type: "core.base",
      data: { states: { big: { overrides: {} }, small: { overrides: {} } } },
    },
    { node: "n", type: "core.event", data: { handlers: [handler] } },
  ] as any);

  const { place, usesOf } = useStatePlan();
  const keys = () => deck.getComponent("n", "core.animation")!.data.stateKeys;

  place("n", "big");
  place("n", "small");

  expect(keys()).toEqual([
    { t: 0, name: "" },
    { t: 400, name: "big" },
    { t: 800, name: "small" },
  ]);
  expect(usesOf("n", "big")).toEqual(["0.00s", "on hover"]);

  for (const changed of removeState(deck.componentsOf("n"), "big"))
    deck.updateComponent(changed);

  expect(keys()).toEqual([
    { t: 400, name: "" },
    { t: 800, name: "small" },
  ]);
  expect(deck.getComponent("n", "core.event")!.data.handlers).toEqual([]);
  expect(stateNames(deck.getComponent("n", "core.base")!.data)).toEqual([
    "small",
  ]);
});
