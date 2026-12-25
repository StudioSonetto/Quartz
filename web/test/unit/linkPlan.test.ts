import { describe, it, expect } from "vitest";
import { lockedApart, planLink, type LinkCandidate } from "~/utils/linkPlan";
import {
  registerModule,
  setUnlockedModules,
  __resetRegistry,
} from "~/modules/registry";

const node = (
  id: string,
  overrides: Partial<LinkCandidate> = {},
): LinkCandidate => ({
  id,
  type: "core.text",
  name: "Footer",
  // One slide per node by default — the legal shape.
  slides: `slide-${id}`,
  data: { "core.transform": { position: { x: 0, y: 0 } } },
  ...overrides,
});

describe("planLink", () => {
  // No peers, but the selection itself would found a divergent group.
  it("asks when a multi-selection with differing state founds a new group", () => {
    const b = node("b", { name: "Other" });
    expect(planLink([node("a"), b], [], "footer")).toEqual({ kind: "choose" });
  });

  // Postgres `jsonb` doesn't preserve key order, so a peer read back from the
  // database and one held in memory routinely differ by ordering alone.
  it("treats key order in component data as irrelevant", () => {
    const a = node("a", { data: { "core.transform": { x: 1, y: 2 } } });
    const b = node("b", { data: { "core.transform": { y: 2, x: 1 } } });
    expect(planLink([a], [b], "footer")).toEqual({ kind: "link" });
  });

  // Two on one slide converge on core.transform and drag as one.
  it("rejects two selected nodes on the same slide", () => {
    const a = node("a", { slides: "slide-1" });
    const b = node("b", { slides: "slide-1" });
    expect(planLink([a, b], [], "footer").kind).toBe("reject");
  });

  it("rejects joining a slide that already holds a peer", () => {
    const a = node("a", { slides: "slide-1" });
    const peer = node("b", { slides: "slide-1" });
    expect(planLink([a], [peer], "footer").kind).toBe("reject");
  });
});

it("finds the locked types linked nodes do not share", () => {
  registerModule({
    id: "paid",
    nodeTypes: [],
    componentTypes: [{ type: "paid.fx", paid: true } as any],
  });
  setUnlockedModules([]);

  const plain = node("a");
  const fx = (v: number) =>
    node("b", { data: { ...plain.data, "paid.fx": { v } } });
  const fancy = fx(1);

  expect(lockedApart([plain, fancy])).toEqual(["paid.fx"]);
  expect(lockedApart([fancy, fx(2)])).toEqual(["paid.fx"]);
  expect(lockedApart([fancy, fancy])).toEqual([]);
  __resetRegistry();
});
