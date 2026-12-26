import { beforeEach, describe, expect, it } from "vitest";
import base from "~/modules/core/components/base";

function comp(node: string, type: string, data: any) {
  return { node, type, data } as any;
}
function node(id: string, type: string, path = id) {
  return {
    id,
    type,
    path,
    slides: "s",
    name: id,
    reference: null,
    sort_order: 0,
  } as any;
}

beforeEach(() => {
  __resetRegistry();

  registerModule(
    defineModule({
      id: "core",
      nodeTypes: [
        {
          type: "core.text",
          label: "Text",
          icon: "i",
          accepts: [],
          defaultComponents: ["core.base", "core.transform"],
          renderer: { element: "p", render: () => ({}) },
        },
        {
          type: "core.group",
          label: "Group",
          icon: "i",
          accepts: [],
          defaultComponents: ["core.base", "core.transform", "core.layout"],
          renderer: { element: "div", render: () => ({}) },
        },
      ] as any,
      componentTypes: [
        base,
        {
          type: "core.transform",
          icon: "i",
          inspector: {} as any,
          defaultData: () => ({
            position: { x: 0, y: 0, z: 0 },
            size: { width: "auto", height: "auto" },
            rotation: 0,
            scale: 1,
          }),
        },
        {
          type: "core.layout",
          icon: "i",
          inspector: {} as any,
          defaultData: () => ({
            mode: "free",
            background: { type: "none" },
            padding: 0,
            columns: 1,
            gap: 0,
            align: "start",
          }),
        },
      ] as any,
    }),
  );
});

describe("normaliseComponents", () => {
  it("fills missing default fields on a stored component", () => {
    const components = normaliseComponents(
      [node("t1", "core.text")],
      [comp("t1", "core.transform", { position: { x: 5 } })],
    );
    const t = components.find((c) => c.type === "core.transform")!;
    expect(t.data.position).toEqual({ x: 5, y: 0, z: 0 });
    expect(t.data.size).toEqual({ width: "auto", height: "auto" });
    expect(t.data.rotation).toBe(0);
  });

  it("synthesises a missing guaranteed component", () => {
    const components = normaliseComponents([node("t1", "core.text")], []);
    expect(components.some((c) => c.type === "core.base")).toBe(true);
    expect(components.some((c) => c.type === "core.transform")).toBe(true);
  });

  it("gives only root a transition, and never a transform", () => {
    const components = normaliseComponents(
      [node("r", "core.group", "root"), node("t1", "core.text")],
      [comp("t1", "core.transition", { kind: "fade" })],
    );
    const types = components
      .filter((c) => c.node === "r" || c.type === "core.transition")
      .map((c) => c.type)
      .sort();
    expect(types).toEqual(["core.base", "core.layout", "core.transition"]);
  });

  it("defaults root's background to the opaque slide base, not none", () => {
    const components = normaliseComponents(
      [node("r", "core.group", "root")],
      [],
    );
    const layout = components.find((c) => c.type === "core.layout")!;
    expect(layout.data.background).toEqual({
      type: "colour",
      value: "#FAFAFA",
    });
    // The rest of the layout defaults still apply.
    expect(layout.data.mode).toBe("free");
    expect(layout.data.columns).toBe(1);
  });

  it("defaults an ordinary group's background to none", () => {
    const components = normaliseComponents([node("g1", "core.group")], []);

    const layout = components.find((c) => c.type === "core.layout")!;
    expect(layout.data.background).toEqual({ type: "none" });
  });

  it("keeps root's stored background instead of clobbering it with the default", () => {
    const components = normaliseComponents(
      [node("r", "core.group", "root")],
      [
        comp("r", "core.layout", {
          background: { type: "image", value: "bg.png", fit: "tile" },
        }),
      ],
    );
    const layout = components.find((c) => c.type === "core.layout")!;
    expect(layout.data.background).toEqual({
      type: "image",
      value: "bg.png",
      fit: "tile",
    });
  });

  it("keeps a root component outside the fixed set, but never a transform", () => {
    const components = normaliseComponents(
      [node("r", "core.group", "root")],
      [
        comp("r", "core.animation", {
          tracks: [
            {
              type: "core.layout",
              path: ["padding"],
              keys: [{ t: 5, value: 1 }],
            },
          ],
        }),
        comp("r", "core.transform", { position: { x: 9, y: 9, z: 0 } }),
      ],
    );
    const animation = components.find((c) => c.type === "core.animation")!;
    expect(animation.data.tracks).toHaveLength(1);
    expect(components.some((c) => c.type === "core.transform")).toBe(false);
  });
});
