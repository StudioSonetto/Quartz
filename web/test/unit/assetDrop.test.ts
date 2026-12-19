import { describe, it, expect, beforeEach } from "vitest";

describe("assetFormat", () => {
  it("reads the last extension, case-insensitively", () => {
    expect(assetFormat("LOGO.PNG")?.mime).toBe("image/png");
    expect(assetFormat("my.logo.v2.png")?.mime).toBe("image/png");
    expect(assetFormat("clip.MOV")?.mime).toBe("video/quicktime");
    expect(assetFormat("chair.fbx")?.mime).toBe("application/octet-stream");
  });

  it("refuses names whose last extension isn't listed", () => {
    expect(assetFormat("logo.png.exe")).toBeUndefined();
    expect(assetFormat("png")).toBeUndefined();
    expect(assetFormat("notes.txt")).toBeUndefined();
  });

  it("marks svg as route-only and convertible to shapes", () => {
    expect(assetFormat("drawing.svg")).toEqual({
      kind: "image",
      mime: "image/svg+xml",
      via: "route",
      maxBytes: 1024 * 1024,
      shapes: true,
    });
  });
});

describe("typedFile", () => {
  it("carries the table's type, not the browser's", () => {
    const file = new File(["x"], "chair.glb", { type: "" });

    expect(typedFile(file, "chair.glb").type).toBe("model/gltf-binary");
    expect(typedFile(file, "chair.glb").size).toBe(1);
  });
});

describe("bucketMimeTypes", () => {
  it("lists each type once", () => {
    const types = bucketMimeTypes();

    expect(new Set(types).size).toBe(types.length);
    expect(types).toContain("image/jpeg");
    expect(types).toContain("font/woff2");
    expect(types).toContain("image/svg+xml");
  });
});

describe("uniqueAssetName", () => {
  it("suffixes before the extension, so the asset kind survives", () => {
    expect(uniqueAssetName("logo.png", new Set(["logo.png"]))).toBe(
      "logo-1.png",
    );
  });

  it("counts past every taken suffix", () => {
    expect(
      uniqueAssetName("logo.png", new Set(["logo.png", "logo-1.png"])),
    ).toBe("logo-2.png");
  });

  it("renames a font whose family is taken", () => {
    expect(uniqueAssetName("Inter.otf", new Set(["Inter"]))).toBe(
      "Inter-1.otf",
    );
  });

  it("appends when there is no extension to split on", () => {
    expect(uniqueAssetName("logo", new Set(["logo"]))).toBe("logo-1");
    expect(uniqueAssetName(".env", new Set([".env"]))).toBe(".env-1");
  });
});

// Stand-ins for the real types. The webgl ones cannot be imported — that layer
// is a separate private repo — so the boundary is modelled, not borrowed.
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

function registerTypes() {
  __resetRegistry();
  registerModule({
    id: "core",
    nodeTypes: [
      nodeType("core.group", { accepts: ["core.group", "core.text"] }),
      nodeType("core.text", { defaultComponents: ["core.transform"] }),
      nodeType("core.media", {
        parents: ["core.group"],
        defaultComponents: [
          {
            type: "core.transform",
            data: { size: { width: 480, height: 270 } },
          },
        ],
        asset: { kind: "image", apply: () => {} },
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
  registerModule({
    id: "webgl",
    nodeTypes: [
      nodeType("webgl.canvas", {
        accepts: ["webgl.object"],
        parents: ["core.group"],
        defaultComponents: [
          {
            type: "core.transform",
            data: { size: { width: 640, height: 360 } },
          },
        ],
        asset: { kind: "model", apply: () => {} },
      }),
      nodeType("webgl.object", {
        parents: ["webgl.canvas"],
        asset: { kind: "model", apply: () => {} },
      }),
    ],
    componentTypes: [],
  });
}

describe("resolveAssetDrop", () => {
  beforeEach(registerTypes);

  // The whole canvas-or-object question is answered by containment alone.
  it("gives a canvas for a model dropped on a group", () => {
    expect(resolveAssetDrop("model", "core.group" as any)?.type).toBe(
      "webgl.canvas",
    );
  });

  it("gives an object for a model dropped on a canvas", () => {
    expect(resolveAssetDrop("model", "webgl.canvas" as any)?.type).toBe(
      "webgl.object",
    );
  });

  // With the layer detached, models must degrade to nothing, not to an image.
  it("gives nothing for a model when no module is registered", () => {
    __resetRegistry();
    registerModule({
      id: "core",
      nodeTypes: [
        nodeType("core.group", { accepts: ["core.text"] }),
        nodeType("core.media", {
          parents: ["core.group"],
          asset: { kind: "image", apply: () => {} },
        }),
      ],
      componentTypes: [],
    });
    expect(resolveAssetDrop("model", "core.group" as any)).toBeUndefined();
  });
});

describe("defaultNodeSize", () => {
  beforeEach(registerTypes);

  it("reads the node type's own transform override", () => {
    expect(defaultNodeSize("core.media" as any)).toEqual({
      width: 480,
      height: 270,
    });
    expect(defaultNodeSize("webgl.canvas" as any)).toEqual({
      width: 640,
      height: 360,
    });
  });

  // A phantom box here would centre a 3D object on a 2D point that means
  // nothing inside a scene.
  it("returns null for a type with no core.transform", () => {
    expect(defaultNodeSize("webgl.object" as any)).toBeNull();
  });
});
