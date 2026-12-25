import { describe, it, expect, beforeEach } from "vitest";
import {
  registerModule,
  getNodeType,
  getComponentType,
  __resetRegistry,
  setUnlockedModules,
} from "~/modules/registry";
import { isNodeLocked } from "~/utils/lock";

const node = (type: string) => ({ type }) as any;

describe("registry", () => {
  beforeEach(__resetRegistry);

  it("returns undefined for unknown types", () => {
    // @ts-expect-error — intentionally passing an unregistered type
    expect(getNodeType("nope")).toBeUndefined();
    // @ts-expect-error — intentionally passing an unregistered type
    expect(getComponentType("nope")).toBeUndefined();
  });

  it("canContain reads the accepts matrix", () => {
    registerModule({
      id: "m",
      nodeTypes: [
        {
          ...node("core.group"),
          accepts: ["core.group", "core.text", "webgl.canvas"],
        },
        { ...node("core.text"), accepts: [] },
        { ...node("webgl.canvas"), accepts: ["webgl.object"] },
        { ...node("webgl.object"), accepts: [] },
      ],
      componentTypes: [],
    });

    expect(canContain("core.group", "core.text")).toBe(true);
    expect(canContain("core.group", "webgl.object")).toBe(false);
    expect(canContain("webgl.canvas", "webgl.object")).toBe(true);
    expect(canContain("webgl.canvas", "core.group")).toBe(false);
    expect(canContain("core.text", "core.group")).toBe(false);
    expect(canContain("webgl.object", "webgl.object")).toBe(false);
  });

  it("canContain honours a child-declared parents entry", () => {
    registerModule({
      id: "core",
      nodeTypes: [
        { ...node("core.group"), accepts: ["core.group", "core.text"] },
      ],
      componentTypes: [],
    });
    registerModule({
      id: "webgl",
      nodeTypes: [
        { ...node("webgl.canvas"), accepts: [], parents: ["core.group"] },
      ],
      componentTypes: [],
    });

    expect(canContain("core.group", "webgl.canvas")).toBe(true);
    expect(canContain("webgl.canvas", "core.group")).toBe(false);
  });

  it("canContain returns false for an unregistered parent type", () => {
    // @ts-expect-error — intentionally an unregistered type
    expect(canContain("nope", "core.group")).toBe(false);
  });
});

describe("unlocked modules", () => {
  beforeEach(__resetRegistry);

  it("locks only the paid types of a locked module", () => {
    registerModule({
      id: "paid",
      nodeTypes: [node("paid.object"), { ...node("paid.effect"), paid: true }],
      componentTypes: [],
    });
    const placed = (type: string) => ({
      ...node(type),
      locked: false,
      path: "root.a",
    });

    setUnlockedModules([]);
    expect(isNodeLocked(placed("paid.object"))).toBe(false);
    expect(isNodeLocked(placed("paid.effect"))).toBe(true);
    setUnlockedModules(["paid"]);
    expect(isNodeLocked(placed("paid.effect"))).toBe(false);
  });
});
