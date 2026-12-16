import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { setActivePinia, createPinia } from "pinia";
import path from "~/modules/core/components/path/data";
import shape from "~/modules/core/components/shape/data";
import transform from "~/modules/core/components/transform/data";
import type { ImportPlan, PlanShape } from "~/utils/svgImport";

const hoisted = vi.hoisted(() => ({ fetchMock: () => new Promise(() => {}) }));

mockNuxtImport("useRequestFetch", () => () => hoisted.fetchMock);

const SLIDE = "slide-1";
const ROOT_ID = "root-id";

const nodeType = (type: string, extra: Record<string, any> = {}) =>
  ({
    type,
    label: type,
    icon: "",
    accepts: [],
    defaultComponents: ["core.transform"],
    renderer: { element: "div", render: () => ({}) },
    ...extra,
  }) as any;

const asType = (data: object) => ({ ...data, icon: "", inspector: {} }) as any;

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
      ] as any),
    ],
  ]);
  store.components = new Map([[SLIDE, []]]);
}

const contour = {
  closed: true,
  points: [
    { x: 0, y: 0, mode: "corner" as const },
    { x: 4, y: 0, mode: "corner" as const },
    { x: 4, y: 4, mode: "corner" as const },
  ],
};

const rect: PlanShape = {
  kind: "shape",
  name: "Rect",
  shape: {
    kind: "rect",
    fill: { type: "colour", value: "#ff0000" },
    stroke: { type: "none" },
    strokeWidth: 0,
    radius: 2,
  },
  box: { x: 1, y: 2, width: 10, height: 5 },
  opacity: 0.5,
};

const tri: PlanShape = {
  ...rect,
  name: "Path",
  shape: { ...rect.shape, kind: "path", radius: 0 },
  path: { contours: [contour], fillRule: "evenodd" },
  box: { x: 0, y: 0, width: 4, height: 4 },
};

const plan: ImportPlan = {
  root: {
    kind: "group",
    name: "Logo",
    children: [{ kind: "group", name: "Icon", children: [rect, tri] }],
  },
  size: { width: 11, height: 7 },
  converted: 2,
  skipped: {},
};

describe("importPlan", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    __resetRegistry();
    registerModule({
      id: "core",
      nodeTypes: [
        nodeType("core.group", { accepts: ["core.group", "core.shape"] }),
        nodeType("core.shape", {
          parents: ["core.group"],
          defaultComponents: ["core.transform", "core.shape"],
        }),
      ],
      componentTypes: [asType(transform), asType(shape), asType(path)],
    });
  });

  it("creates mirrored groups with shapes at slide positions", () => {
    const store = useDeckStore();

    seed(store);

    const id = store.importPlan(plan, { x: 100, y: 50 });
    const logo = store.getNodeAsTree(id!)!;
    const icon = logo.children[0]!;
    const [r, p] = icon.children;

    expect([logo.name, icon.name]).toEqual(["Logo", "Icon"]);
    expect(logo.parent?.id).toBe(ROOT_ID);
    expect(store.selectedNodeIds).toEqual([id]);

    for (const g of [logo, icon])
      expect(
        store.getComponent(g.id, "core.transform")?.data.position,
      ).toMatchObject({ x: 0, y: 0 });

    const rt = store.getComponent(r!.id, "core.transform")!.data;

    expect(rt.position).toMatchObject({ x: 101, y: 52 });
    expect(rt.size).toEqual({ width: 10, height: 5 });
    expect(rt.opacity).toBe(0.5);
    expect(store.getComponent(r!.id, "core.shape")!.data).toMatchObject({
      kind: "rect",
      radius: 2,
      fill: { type: "colour", value: "#ff0000" },
    });
    expect(store.getComponent(r!.id, "core.path")).toBeFalsy();

    expect(store.getComponent(p!.id, "core.path")!.data).toEqual({
      contours: [contour],
      fillRule: "evenodd",
    });
  });
});
