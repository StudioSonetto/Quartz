import { beforeEach, describe, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));
mockNuxtImport("useSupabaseClient", () => () => ({
  storage: { from: () => ({}) },
}));

const RANDOM = "{{ rgb(random(0, 255), random(0, 255), random(0, 255)) }}";

describe("a random colour", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it.each([RANDOM, "{{ accent }}"])("is the same in the panel: %s", (bind) => {
    const deck = useDeckStore();
    const root = { id: "r", slides: "s", type: "core.group", path: "root" };
    const layout = {
      node: "r",
      type: "core.layout",
      data: {
        background: { type: "colour", value: "#ffffff" },
        $bind: { "background.value": bind },
      },
    };
    const accent = { name: "accent", kind: "colour", expression: RANDOM };

    deck.slides = [{ id: "s" }] as any;
    deck.trees.set("s", { ...root, children: [] } as any);
    deck.components.set("s", [
      layout,
      { node: "r", type: "core.base", data: { variables: [accent] } },
    ] as any);
    deck.selectedNodeIds = ["r"];
    deck.seed = 12345;

    const app = useNuxtApp().vueApp;
    const node = deck.getNodeAsTree("r")!;

    app.provide(
      bindContextKey,
      computed(() => [layout] as any),
    );

    const { value } = app.runWithContext(() =>
      useBinding(
        () => "background.value",
        () => "colour",
      ),
    );
    const { scopeFor } = useVariableScope();
    const { background } = resolveData(layout.data, "core.layout", () =>
      scopeFor(node),
    );
    const listed = resolveSource(
      RANDOM,
      inVariable(scopeFor(node), "accent", "r"),
    );

    expect(background.value).not.toBe("#808080");
    expect(value.value).toBe(background.value);
    if (bind !== RANDOM) expect(listed).toMatchObject({ value: value.value });
  });
});
