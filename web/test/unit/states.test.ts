import { beforeAll, describe, expect, it } from "vitest";
import { registerCore } from "./coreTypes";

const T = "core.transform";
const S = "core.shape";
const red = { type: "colour", value: "#ff0000" };
const photo = { type: "image", value: "a.png", fit: "cover" };

describe("what a state changes", () => {
  beforeAll(() => {
    resetTypeData();
    registerCore();
  });

  it("stores only what differs, and shows it over a changed Default", () => {
    const change = stateChanges(
      T,
      { scale: 1, position: { x: 1, y: 2 } },
      { scale: 1, position: { x: 9, y: 2 } },
    );

    expect(change).toEqual({ position: { x: 9 } });
    expect(
      stateLook(T, { scale: 3, position: { x: 1, y: 7 } }, change),
    ).toEqual({ scale: 3, position: { x: 9, y: 7 } });
  });

  it("replaces a paint whole", () => {
    expect(stateChanges(S, { fill: photo }, { fill: red })).toEqual({
      fill: red,
    });
    expect(stateLook(S, { fill: photo }, { fill: red })).toEqual({ fill: red });
  });

  it("shows a state's own text over a bound Default", () => {
    const bound = {
      content: "Hi",
      size: 30,
      $bind: { content: "{{ title }}" },
    };
    const own = { content: "Hi", size: 30 };
    const change = stateChanges("core.typography", bound, own);

    expect(change).toEqual({ content: "Hi" });
    expect(stateLook("core.typography", bound, change)).toEqual(own);
  });

  it("links a field back to the variable Default follows", () => {
    const bound = { fill: photo, $bind: { "fill.value": "{{ accent }}" } };
    const look = { ...bound, fill: red };

    expect(stateLook(S, bound, stateChanges(S, bound, look))).toEqual(look);
  });

  it("lists and resets single fields", () => {
    const change = { scale: 2, position: { x: 9 } };

    expect(changedFields(T, change)).toEqual(["scale", "position.x"]);
    expect(withoutField(change, "position.x")).toEqual({ scale: 2 });
    expect(withoutField({ scale: 2 }, "scale")).toBeUndefined();
  });
});
