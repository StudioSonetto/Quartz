import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";

const { capture } = vi.hoisted(() => ({ capture: vi.fn() }));

mockNuxtImport("useRequestFetch", () => () => () => new Promise(() => {}));
mockNuxtImport("useSupabaseClient", () => () => ({
  storage: { from: () => ({}) },
}));
mockNuxtImport("useSnapshot", () => () => ({ capture }));

describe("leaving a slide with an old thumbnail", () => {
  let scheduler: ReturnType<typeof useSnapshotScheduler>;

  beforeEach(() => {
    setActivePinia(createPinia());
    capture.mockReset();

    const store = useDeckStore();

    store.slides = [{ id: "s1" }, { id: "s2" }] as any;
    store.currentSlideId = "s1";
    useStaleSnapshots().slides.add("s1");

    usePlayhead().restByDefault(true);
    usePlayhead().setLength(400, true);

    scheduler = useSnapshotScheduler();
    scheduler.start();
  });

  afterEach(() => {
    scheduler.stop();
    usePlayhead().restByDefault(false);
    usePlayhead().setLength(0, false);
    usePlayhead().reset();
  });

  it("captures Default first when left from Animate", async () => {
    const store = useDeckStore();
    let cloned = () => {};
    let rested = false;

    capture.mockImplementation((_still, onClone) => {
      rested = usePlayhead().resting.value;
      cloned = onClone;

      return new Promise(() => {});
    });

    usePlayhead().seek(200);
    store.goToSlide(1);
    await flushPromises();

    expect(rested).toBe(true);
    expect(store.currentSlideId).toBe("s1");

    cloned();
    await flushPromises();

    expect(store.currentSlideId).toBe("s2");
  });

  it("leaves at once from Default", () => {
    const store = useDeckStore();

    store.goToSlide(1);

    expect(store.currentSlideId).toBe("s2");
  });
});
