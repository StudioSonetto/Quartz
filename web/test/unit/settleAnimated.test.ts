import { beforeAll, describe, expect, it } from "vitest";
import { node, registerCore, row } from "./coreTypes";

const fade = (...values: number[]) => ({
  type: "core.transform",
  path: ["opacity"],
  keys: values.map((value, i) => ({ t: i * 400, value })),
});

function load(anim: object, transform?: Record<string, any>) {
  const relocated: ComponentModel[] = [];
  const rows = [row("t", "core.animation", { stateKeys: [], ...anim })];

  if (transform) rows.push(row("t", "core.transform", transform));

  const result = normaliseComponents(
    [node("t")],
    rows as ComponentModel[],
    relocated,
  );

  return {
    relocated,
    look: result.find((r) => r.type === "core.transform")!.data,
  };
}

describe("converting animated nodes to Default", () => {
  beforeAll(() => {
    resetTypeData();
    registerCore();
  });

  it("settles on the last key and saves it with its marker", () => {
    const keys = [
      { t: 0, value: 0 },
      { t: 400, value: 300 },
    ];
    const { look, relocated } = load(
      { tracks: [{ type: "core.transform", path: ["position", "x"], keys }] },
      { position: { x: 0, y: 5 } },
    );

    expect(look.position).toMatchObject({ x: 300, y: 5 });

    const saved = new Map(relocated.map((r) => [r.type, r.data]));

    expect(saved.get("core.transform")!.position.x).toBe(300);
    expect(saved.get("core.animation")!.settled).toBe(true);
  });

  it("keeps content that fades in and out visible", () => {
    expect(load({ tracks: [fade(0, 1, 0)] }, { opacity: 0 }).look.opacity).toBe(
      1,
    );
  });

  it("converts a node with no transform row", () => {
    const { look, relocated } = load({ tracks: [fade(0, 0.5)] });

    expect(look.opacity).toBe(0.5);
    expect(relocated.map((r) => r.type)).toContain("core.transform");
  });

  it("keeps a loop's stored value, unless it's hidden", () => {
    const spin = {
      type: "core.transform",
      path: ["rotation"],
      keys: [
        { t: 0, value: 0 },
        { t: 400, value: 360 },
      ],
    };
    const { look } = load(
      { loop: "on", tracks: [spin, fade(0, 0.8)] },
      { rotation: 10, opacity: 0 },
    );

    expect(look.rotation).toBe(10);
    expect(look.opacity).toBe(0.8);
  });

  it("never replaces an image with an old colour key", () => {
    const keys = [{ t: 0, value: "#ff0000" }];
    const rows = [
      row("t", "core.animation", {
        tracks: [{ type: "core.shape", path: ["fill", "value"], keys }],
      }),
      row("t", "core.shape", { fill: { type: "image", value: "a.png" } }),
    ];
    const result = normaliseComponents(
      [node("t", { type: "core.shape" })],
      rows as ComponentModel[],
    );

    expect(result.find((r) => r.type === "core.shape")!.data.fill.value).toBe(
      "a.png",
    );
  });

  it("keeps a value its linked copies show without the animation", () => {
    const keys = [
      { t: 0, value: "#ffffff" },
      { t: 400, value: "#ff0000" },
    ];
    const background = { type: "core.layout", path: ["background", "value"] };
    const root = node("r", {
      type: "core.group",
      path: ROOT_PATH,
      reference: "root",
    });
    const settle = (unsynced: string[] | null) =>
      normaliseComponents([{ ...root, unsynced }], [
        row("r", "core.animation", { tracks: [{ ...background, keys }] }),
        row("r", "core.layout", {
          background: { type: "colour", value: "#ffffff" },
        }),
      ] as ComponentModel[]).find((r) => r.type === "core.layout")!.data
        .background.value;

    expect(settle(null)).toBe("#ffffff");
    expect(settle(["core.animation", "core.layout.background"])).toBe(
      "#ff0000",
    );
  });

  it("ignores tracks on fields and components that are gone", () => {
    const keys = [{ t: 0, value: 5 }];
    const { relocated, look } = load(
      {
        tracks: [
          { type: "core.transform", path: ["gone"], keys },
          { type: "core.shape", path: ["strokeWidth"], keys },
        ],
      },
      { opacity: 1 },
    );

    expect(look).not.toHaveProperty("gone");
    expect(relocated.map((r) => r.type)).toEqual(["core.animation"]);
  });

  it("converts once", () => {
    const { look, relocated } = load(
      { settled: true, tracks: [fade(0, 1)] },
      { opacity: 0.5 },
    );

    expect(look.opacity).toBe(0.5);
    expect(relocated).toEqual([]);
  });
});
