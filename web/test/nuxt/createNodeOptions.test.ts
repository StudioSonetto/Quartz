import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { setActivePinia, createPinia } from "pinia";

const hoisted = vi.hoisted(() => {
  const fetchMock = () => new Promise(() => {});
  return { fetchMock };
});
mockNuxtImport("useRequestFetch", () => {
  return () => hoisted.fetchMock;
});

const SLIDE = "slide-1";
const ROOT_ID = "root-id";
const GROUP_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const onCreate = vi.fn();

const nodeType = (type: string, extra: Record<string, any> = {}) =>
  ({
    type,
    label: type,
    icon: "",
    accepts: [],
    defaultComponents: [],
    renderer: { element: "div", render: () => ({}) },
    ...extra,
  }) as any;

function seed(store: ReturnType<typeof useDeckStore>) {
  store.slides = [{ id: SLIDE }] as any;
  store.currentSlidesIndex = 0;
  store.trees = new Map([
    [
      SLIDE,
      buildTree([
        {
          id: ROOT_ID,
          slides: SLIDE,
          name: "root",
          path: ROOT_PATH,
          type: "core.group",
          reference: null,
          sort_order: 0,
        },
        {
          id: GROUP_ID,
          slides: SLIDE,
          name: "g",
          path: childPath(ROOT_PATH, GROUP_ID),
          type: "core.group",
          reference: null,
          sort_order: 0,
        },
      ] as any),
    ],
  ]);
  store.components = new Map([[SLIDE, []]]);
}

describe("createNode options", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    __resetRegistry();
    onCreate.mockClear();
    registerModule({
      id: "core",
      nodeTypes: [
        nodeType("core.group", { accepts: ["core.group", "core.media"] }),
        nodeType("core.media", {
          parents: ["core.group"],
          defaultComponents: ["core.transform"],
          onCreate,
        }),
      ],
      componentTypes: [
        {
          type: "core.transform",
          icon: "",
          inspector: {} as any,
          defaultData: () => ({
            position: { x: 0, y: 0, z: 0 },
            size: { width: "auto", height: "auto" },
            rotation: 0,
            scale: 1,
          }),
        } as any,
      ],
    });
  });

  // A peer can delete the drop target mid-drag; falling back to the selection
  // would put the node somewhere the caller never asked for.
  it("bails when an explicit parentId no longer exists", () => {
    const store = useDeckStore();
    seed(store);
    store.selectedNodeIds = [ROOT_ID];

    const before = store.currentFlat().length;

    expect(
      store.createNode("i", "core.media", { parentId: "gone" }),
    ).toBeUndefined();
    expect(store.currentFlat()).toHaveLength(before);
  });

  // The image can still be loading when Ctrl+Z is pressed.
  it("undoes only the node being added", async () => {
    const store = useDeckStore();
    const history = useHistoryStore();
    seed(store);

    const count = () => store.currentFlat().length;
    const before = count();
    let loaded = () => {};

    history.transact("Add", () =>
      store.createNode("g", "core.group", { parentId: ROOT_ID }),
    );
    expect(onCreate).not.toHaveBeenCalled();

    onCreate.mockReturnValueOnce(new Promise<void>((r) => (loaded = r)));

    const adding = store.addNode("core.media", { parentId: ROOT_ID });

    await history.undo();
    expect(count()).toBe(before + 1);

    loaded();
    await adding;
    await history.redo();
    expect(count()).toBe(before + 2);

    await history.undo();
    await history.undo();
    expect(count()).toBe(before);
  });
});
