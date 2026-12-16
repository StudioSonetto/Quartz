import { beforeAll, describe, it, expect } from "vitest";
import { expandComponentsToPeers } from "../../server/utils/peers";

const layout = (await import("~/modules/core/components/layout/data")) as {
  default: ComponentTypeData;
};

beforeAll(() => {
  registerTypeData({ nodeTypes: [], componentTypes: [layout.default] });
});

const row = (node: string, type: string, data: Record<string, any>) => ({
  node,
  type,
  data,
});

const peers =
  (map: Record<string, string[]>, unsynced: Record<string, string[]> = {}) =>
  (node: string) =>
    (map[node] ?? []).map((id) => ({
      id,
      from: { path: "root.a", unsynced: unsynced[node] ?? [] },
      to: { path: "root.a", unsynced: [] },
    }));

describe("expandComponentsToPeers", () => {
  it("returns rows untouched when there are no peers", () => {
    const rows = [row("a", "core.transform", { x: 1 })];
    expect(expandComponentsToPeers(rows, peers({}))).toEqual(rows);
  });

  it("copies each row onto every peer", () => {
    const rows = [row("a", "core.transform", { x: 1 })];
    const out = expandComponentsToPeers(rows, peers({ a: ["b", "c"] }));

    expect(out.map((r) => r.node)).toEqual(["a", "b", "c"]);
    expect(out.every((r) => r.data.x === 1)).toBe(true);
  });

  // The client fans out too, so a request routinely carries rows for several
  // peers of one group — and Postgres rejects a statement that writes a row twice.
  it("emits one row per node+type when peers are already present in the input", () => {
    const rows = [
      row("a", "core.transform", { x: 1 }),
      row("b", "core.transform", { x: 1 }),
    ];
    const out = expandComponentsToPeers(rows, peers({ a: ["b"], b: ["a"] }));

    expect(out).toHaveLength(2);
    expect(new Set(out.map((r) => `${r.node}:${r.type}`)).size).toBe(2);
  });

  // A row the client sent for a node is that node's own state; a copy fanned
  // out from one of its peers must not silently replace it.
  it("keeps a node's own row over a copy fanned out from its peer", () => {
    const rows = [
      row("a", "core.transform", { x: 1 }),
      row("b", "core.transform", { x: 2 }),
    ];
    const out = expandComponentsToPeers(rows, peers({ a: ["b"], b: ["a"] }));

    expect(out).toHaveLength(2);
    expect(out.find((r) => r.node === "a")!.data).toEqual({ x: 1 });
    expect(out.find((r) => r.node === "b")!.data).toEqual({ x: 2 });
  });

  it("keeps rows of different types on the same node separate", () => {
    const rows = [
      row("a", "core.transform", { x: 1 }),
      row("a", "core.typography", { size: 2 }),
    ];
    const out = expandComponentsToPeers(rows, peers({ a: ["b"] }));

    expect(out).toHaveLength(4);
    expect(
      out
        .filter((r) => r.node === "b")
        .map((r) => r.type)
        .sort(),
    ).toEqual(["core.transform", "core.typography"]);
  });

  it("leaves an unsynced type on its own node", () => {
    const rows = [
      row("a", "core.transform", { x: 1 }),
      row("a", "core.typography", { size: 2 }),
    ];
    const out = expandComponentsToPeers(
      rows,
      peers({ a: ["b"] }, { a: ["core.transform"] }),
    );

    expect(out.filter((r) => r.node === "b").map((r) => r.type)).toEqual([
      "core.typography",
    ]);
  });

  it("gives every emitted row its own data object", () => {
    const rows = [row("a", "core.transform", { position: { x: 1 } })];
    const out = expandComponentsToPeers(rows, peers({ a: ["b"] }));

    expect(out[1]!.data).not.toBe(out[0]!.data);
    out[0]!.data.position.x = 9;
    expect(out[1]!.data.position.x).toBe(1);
  });
});

describe("linkedData", () => {
  const data = { mode: "grid", background: { type: "colour", value: "#000" } };
  const own = { mode: "free", background: { type: "none" } };
  const at = (unsynced: string[]) => ({ path: "root", unsynced });

  it("sends only the background to a root that unsynced its layout", () => {
    expect(
      linkedData("core.layout", at([]), at(["core.layout"]), data, own),
    ).toEqual({ mode: "free", background: data.background });
  });

  it("keeps a peer's own background when it unsynced that channel", () => {
    expect(
      linkedData(
        "core.layout",
        at([]),
        at(["core.layout.background"]),
        data,
        own,
      ),
    ).toEqual({ mode: "grid", background: own.background });
  });

  it("shares nothing when both channels are off on either side", () => {
    expect(
      linkedData(
        "core.layout",
        at(["core.layout", "core.layout.background"]),
        at([]),
        data,
        own,
      ),
    ).toBeUndefined();
  });
});

describe("a linked field's variable", () => {
  const at = (unsynced: string[]) => ({ path: "root", unsynced });
  const bound = {
    mode: "grid",
    background: { type: "colour", value: "#000" },
    $bind: { "background.value": "{{ accent }}", gap: "{{ space }}" },
  };
  const send = (to: string[], own: Record<string, any>) =>
    linkedData("core.layout", at([]), at(to), bound, own);

  it("reaches a slide that shares only the background", () => {
    expect(
      send(["core.layout"], { mode: "free", $bind: { padding: "{{ p }}" } }),
    ).toEqual({
      mode: "free",
      background: bound.background,
      $bind: { padding: "{{ p }}", "background.value": "{{ accent }}" },
    });
  });

  it("stays off a slide with its own background", () => {
    const background = { type: "colour", value: "#f00" };

    expect(send(["core.layout.background"], { background })).toEqual({
      mode: "grid",
      background,
      $bind: { gap: "{{ space }}" },
    });
  });
});

describe("adoptedData", () => {
  const shared = { background: { type: "colour", value: "#000" } };
  const peer = (unsynced: string[], data: Record<string, any>) => ({
    path: "root",
    unsynced,
    data,
  });
  const fresh = { path: "root", unsynced: null };

  it("takes each field from the first peer that shares it", () => {
    const alone = peer(["core.layout", "core.layout.background"], {
      mode: "grid",
      background: { type: "none" },
      guides: { top: 10 },
    });
    const laidOut = peer(["core.layout"], { mode: "grid", ...shared });

    expect(adoptedData("core.layout", fresh, [alone, laidOut])).toEqual({
      ...shared,
      guides: { top: 10 },
    });
  });

  it("takes the rest from the first peer that shares the whole type", () => {
    const own = peer(["core.layout"], { mode: "grid", ...shared });
    const linked = peer([], { mode: "free", gap: 8, ...shared });

    expect(adoptedData("core.layout", fresh, [own, linked])).toEqual({
      mode: "free",
      gap: 8,
      ...shared,
    });
  });
});
