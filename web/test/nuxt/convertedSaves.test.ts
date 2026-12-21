import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { createPinia, setActivePinia } from "pinia";
import { registerCore } from "../unit/coreTypes";

const hoisted = vi.hoisted(() => ({
  fetchMock: (_url: string, _options?: any): Promise<any> =>
    new Promise(() => {}),
}));

mockNuxtImport(
  "useRequestFetch",
  () => () => (url: string, options: any) => hoisted.fetchMock(url, options),
);

const nodesOf = (slides: string) => [
  { id: `root-${slides}`, slides, path: ROOT_PATH, type: "core.group" },
  { id: `n-${slides}`, slides, path: "root.n", type: "core.text" },
];

const rowsOf = (slides: string) => [
  {
    node: `n-${slides}`,
    slide: slides,
    type: "core.transform",
    data: { opacity: 0 },
  },
  {
    node: `n-${slides}`,
    slide: slides,
    type: "core.animation",
    data: {
      stateKeys: [],
      tracks: [
        {
          type: "core.transform",
          path: ["opacity"],
          keys: [
            { t: 0, value: 0 },
            { t: 400, value: 1 },
          ],
        },
      ],
    },
  },
];

describe("saving converted slides", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetTypeData();
    registerCore();
  });

  it("waits until every slide being loaded has arrived", async () => {
    let release = () => {};
    const late = new Promise<void>((resolve) => (release = resolve));

    hoisted.fetchMock = async (_url, options) => {
      const [slide] = options.query.slide;

      if (slide === "s2") await late;

      return { nodes: nodesOf(slide), rows: rowsOf(slide) };
    };

    const store = useDeckStore();
    const enqueue = vi.spyOn(useDeckSync(), "enqueueComponent");

    store.slides = [{ id: "s1" }, { id: "s2" }] as any;

    const loads = [store.fetchAllNodes(0), store.fetchAllNodes(1)];

    await flushPromises();

    expect(store.trees.get("s1")?.id).toBe("root-s1");
    expect(enqueue).not.toHaveBeenCalled();

    release();
    await Promise.all(loads);

    for (const node of ["n-s1", "n-s2"])
      for (const type of ["core.animation", "core.transform"])
        expect(enqueue).toHaveBeenCalledWith(node, type);
  });
});
