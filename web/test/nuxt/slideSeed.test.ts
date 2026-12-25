import { beforeEach, describe, expect, it } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));
mockNuxtImport("useSupabaseClient", () => () => ({
  storage: { from: () => ({}) },
}));

describe("a slide's seed", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("changes with the slide, and a viewer takes the presenter's", async () => {
    const deck = useDeckStore();

    deck.slides = [{ id: "s1" }, { id: "s2" }] as any;

    const first = deck.seed;

    await deck.goToSlide(1);

    const second = deck.seed;

    await deck.goToSlide(0, 42);

    expect(new Set([0, first, second, deck.seed]).size).toBe(4);
    expect(deck.seed).toBe(42);

    await deck.goToSlide(0, 43);

    expect(deck.seed).toBe(43);
  });
});
