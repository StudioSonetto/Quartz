import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { createApp } from "vue";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));

const { activeState, setState, reset } = useAnimationState();
const active = () => activeState("n");

const dispatcher = () =>
  createApp({})
    .provide(presentingKey, ref(true))
    .runWithContext(() => useEventDispatch());

let n: Tree;

function seed(handlers: object[] = []) {
  const deck = useDeckStore();
  const node = { slides: "s", reference: null, sort_order: 0 };

  deck.slides = [{ id: "s" }] as any;
  deck.currentSlideId = "s";
  deck.trees.set(
    "s",
    buildTree([
      { ...node, id: "root", path: ROOT_PATH, type: "core.group" },
      { ...node, id: "n", path: "root.n", type: "core.shape" },
    ] as any),
  );
  deck.components.set("s", [
    {
      node: "n",
      type: "core.base",
      data: { states: { hover: { overrides: {} }, big: { overrides: {} } } },
    },
    { node: "n", type: "core.event", data: { handlers } },
  ] as any);
  n = deck.getNodeAsTree("n")!;
}

describe("the hover state", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    seed();
    await nextTick();
    reset();
  });

  it("runs from Default and ends when the pointer leaves", () => {
    const { enter, leave } = dispatcher();

    enter(n);
    expect(active()).toBe("hover");

    leave(n);
    expect(active()).toBe("");
  });

  it("turns back from where it got to", async () => {
    const { enter, leave } = dispatcher();
    const { transition } = useAnimationState();

    enter(n);
    await vi.waitUntil(() => transition("n")!.t > 0);

    const { t } = transition("n")!;

    leave(n);
    expect(transition("n")!.t).toBeCloseTo(1 - t);
  });

  it("leaves a clicked state alone", () => {
    const { enter, leave } = dispatcher();

    setState("n", "big");
    enter(n);
    expect(active()).toBe("big");

    setState("n", BASE_STATE);
    enter(n);
    setState("n", "big");
    leave(n);
    expect(active()).toBe("big");
  });

  it("gives way to the node's own hover handler", () => {
    seed([{ on: "hover", action: "toggleState", state: "big" }]);

    const { enter, leave } = dispatcher();

    enter(n);
    leave(n);
    expect(active()).toBe("big");
  });
});
