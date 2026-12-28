import { describe, it, expect } from "vitest";

const node = (id: string): NodeModel => ({
  id,
  name: id,
  path: `root.n${id}`,
  reference: null,
  slides: "s",
  type: "core.group",
  sort_order: 0,
});

const comp = (nodeId: string): ComponentModel => ({
  node: nodeId,
  type: "core.transform",
  data: { x: 1 },
});

describe("outbox", () => {
  it("builds a payload by resolving dirty keys to current values", () => {
    const nodes = new Map([["a", node("a")]]);
    const comps = new Map([[componentKey("a", "core.transform"), comp("a")]]);

    const payload = buildSavePayload(
      {
        dirtyNodes: ["a"],
        deletedNodes: [{ path: "root.nb", slides: "s" }],
        dirtyComponents: [componentKey("a", "core.transform")],
        deletedComponents: [],
      },
      (id) => nodes.get(id),
      (key) => comps.get(key),
    );

    expect(payload.nodesToUpsert).toEqual([
      {
        id: "a",
        slides: "s",
        name: "a",
        path: "root.na",
        reference: null,
        type: "core.group",
        sort_order: 0,
      },
    ]);
    expect(payload.nodesToDelete).toEqual([{ path: "root.nb", slides: "s" }]);
    expect(payload.componentsToUpsert).toEqual([comp("a")]);
  });

  it("skips dirty keys that no longer resolve (deleted locally)", () => {
    const payload = buildSavePayload(
      {
        dirtyNodes: ["gone"],
        deletedNodes: [],
        dirtyComponents: [componentKey("gone", "core.transform")],
        deletedComponents: [],
      },
      () => undefined,
      () => undefined,
    );
    expect(payload.nodesToUpsert).toEqual([]);
    expect(payload.componentsToUpsert).toEqual([]);
  });

  describe("component deletes", () => {
    it("carries deleted components into the payload as node/type pairs", () => {
      const payload = buildSavePayload(
        {
          dirtyNodes: [],
          deletedNodes: [],
          dirtyComponents: [],
          deletedComponents: ["node-1:core.animation"],
        },
        () => undefined,
        () => undefined,
      );

      expect(payload.componentsToDelete).toEqual([
        { node: "node-1", type: "core.animation" },
      ]);
    });
  });

  it("splits a big save but keeps linked nodes and deletes together", () => {
    const big = (id: string, type: string) =>
      ({ node: id, type, data: { d: "x".repeat(300_000) } }) as ComponentModel;
    const ids = ["a", "b", "c", "linked"];
    const payload = {
      nodesToUpsert: ids.map(node),
      nodesToDelete: [{ path: "root.nold", slides: "s" }],
      componentsToUpsert: ids.flatMap((id) => [
        big(id, "core.path"),
        big(id, "core.shape"),
      ]),
      componentsToDelete: [],
    };

    const parts = splitPayload(payload, (id) => id === "linked");
    const nodesOf = parts.map((part) => [
      ...new Set(part.componentsToUpsert.map((c) => c.node)),
    ]);

    expect(nodesOf).toEqual([["linked"], ["a"], ["b"], ["c"]]);
    expect(parts[0]!.nodesToUpsert).toHaveLength(4);
    expect(parts[0]!.nodesToDelete).toHaveLength(1);
    expect(payloadKeys(parts.slice(1))).toEqual({
      dirtyNodes: [],
      deletedNodes: [],
      dirtyComponents: ["a", "b", "c"].flatMap((id) => [
        componentKey(id, "core.path"),
        componentKey(id, "core.shape"),
      ]),
      deletedComponents: [],
    });
  });

  it("splits linked nodes, each with its row and component deletes", () => {
    const ids = ["a", "b", "c"];
    const gone = { node: "c", type: "core.animation" } as DeleteComponent;
    const parts = splitPayload(
      {
        nodesToUpsert: ids.map(node),
        nodesToDelete: [],
        componentsToUpsert: ids.map(
          (id) =>
            ({
              node: id,
              type: "core.path",
              data: { d: "x".repeat(600_000) },
            }) as ComponentModel,
        ),
        componentsToDelete: [gone],
      },
      () => true,
    );

    expect(parts.map((p) => p.nodesToUpsert.map((n) => n.id))).toEqual(
      ids.map((id) => [id]),
    );
    expect(parts.map((p) => p.componentsToUpsert.map((c) => c.node))).toEqual(
      ids.map((id) => [id]),
    );
    expect(parts.map((p) => p.componentsToDelete)).toEqual([[], [], [gone]]);
  });
});
