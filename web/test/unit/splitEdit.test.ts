import { beforeEach, describe, expect, it } from "vitest";
import { registerModule, __resetRegistry } from "~/modules/registry";

const type = "core.transform" as const;

const track = (path: string[], ...keys: TrackKey[]): Track => ({
  type,
  path,
  keys,
});

describe("splitEdit", () => {
  beforeEach(() => {
    __resetRegistry();
    registerModule({
      id: "core",
      nodeTypes: [],
      componentTypes: [{ type, kinds: ["type", "preset"] } as any],
    });
  });

  it("keys a change and keeps Default, at 0 as well", () => {
    const edit = {
      tracks: [],
      type,
      stored: { x: 1 },
      before: { x: 1 },
      after: { x: 5 },
    };

    expect(splitEdit({ ...edit, t: 0 })).toEqual({
      tracks: [track(["x"], { t: 0, value: 5 })],
      data: { x: 1 },
    });
    expect(splitEdit({ ...edit, t: 400 }).tracks).toEqual([
      track(["x"], { t: 0, value: 1 }, { t: 400, value: 5 }),
    ]);
  });

  it("updates the key when a value returns to its Default", () => {
    const { tracks } = splitEdit({
      tracks: [track(["x"], { t: 0, value: 1 }, { t: 400, value: 9 })],
      type,
      stored: { x: 1 },
      before: { x: 9 },
      after: { x: 1 },
      t: 400,
    });

    expect(tracks[0]!.keys.at(-1)).toEqual({ t: 400, value: 1 });
  });

  it("never writes a sampled value into Default", () => {
    const { tracks, data } = splitEdit({
      tracks: [track(["width"], { t: 0, value: 100 })],
      type,
      stored: { width: "auto", text: "a" },
      before: { width: 100, text: "a" },
      after: { width: 100, text: "b" },
      t: 400,
    });

    expect(data).toEqual({ width: "auto", text: "b" });
    expect(tracks).toHaveLength(1);
  });

  it("changes Default when the old value can't be animated from", () => {
    const { tracks, data } = splitEdit({
      tracks: [],
      type,
      stored: { width: "auto" },
      before: { width: "auto" },
      after: { width: 300 },
      t: 400,
    });

    expect(tracks).toEqual([]);
    expect(data).toEqual({ width: 300 });
  });

  it("moves a preset's values to Default whole when the preset changes", () => {
    const layer = (preset: string, radius: number) => ({
      layers: { a: { preset, uniforms: { radius } } },
    });
    const { tracks, data } = splitEdit({
      tracks: [],
      type,
      stored: layer("bloom", 0.4),
      before: layer("bloom", 0.4),
      after: layer("blur", 8),
      t: 400,
    });

    expect(tracks).toEqual([]);
    expect(data).toEqual(layer("blur", 8));
  });

  it("shifts Default along with a whole edit, keying only what has keys", () => {
    const { tracks, data } = splitEdit({
      tracks: [track(["x"], { t: 0, value: 0 }, { t: 400, value: 200 })],
      type,
      stored: { x: 500, width: 100 },
      before: { x: 200, width: 100 },
      after: { x: 190, width: 220 },
      t: 400,
      whole: true,
    });

    expect(data).toEqual({ x: 490, width: 220 });
    expect(tracks).toEqual([
      track(["x"], { t: 0, value: 0 }, { t: 400, value: 190 }),
    ]);
  });

  it("moves a paint to Default whole when its type changes", () => {
    const after = { fill: { type: "colour", value: "#00ff00" } };
    const { data } = splitEdit({
      tracks: [track(["fill", "value"], { t: 0, value: "#ff0000" })],
      type,
      stored: { fill: { type: "image", value: "a.png" } },
      before: { fill: { type: "image", value: "#ff0000" } },
      after,
      t: 400,
    });

    expect(data).toEqual(after);
  });

  it("keeps Default's colour when a paint is turned off mid-animation", () => {
    const fill = (type: string, value: string) => ({ fill: { type, value } });
    const { data } = splitEdit({
      tracks: [track(["fill", "value"], { t: 0, value: "#ff0000" })],
      type,
      stored: fill("colour", "#ff0000"),
      before: fill("colour", "#800080"),
      after: fill("none", "#800080"),
      t: 400,
    });

    expect(data).toEqual(fill("none", "#ff0000"));
  });
});
