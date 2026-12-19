import { describe, it, expect } from "vitest";
import type { NodeModel } from "#shared/types";

const node = (over: Partial<NodeModel>): NodeModel => ({
  id: over.id ?? "id",
  name: over.name ?? "n",
  path: over.path ?? "root",
  reference: over.reference ?? null,
  slides: over.slides ?? "s",
  type: over.type ?? "core.group",
  sort_order: over.sort_order ?? 0,
});

describe("buildTree", () => {
  it("breaks sort_order ties deterministically by id", () => {
    const tree = buildTree([
      node({ id: "r", path: "root" }),
      node({ id: "b", path: "root.nb", sort_order: 0 }),
      node({ id: "a", path: "root.na", sort_order: 0 }),
    ]);
    expect(tree.children.map((c) => c.id)).toEqual(["a", "b"]);
  });
});
