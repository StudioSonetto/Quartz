import type { ComponentModel, NodeModel } from "#shared/types";

export function nearestCommonAncestor(paths: string[]): string {
  if (!paths.length) return ROOT_PATH;

  const split = paths.map((p) => p.split("."));
  const first = split[0]!;

  let i = 0;

  for (; i < first.length; i++) {
    if (!split.every((s) => s[i] === first[i])) break;
  }

  const minLen = Math.min(...split.map((s) => s.length));
  const depth = Math.min(i, minLen - 1);

  return first.slice(0, Math.max(1, depth)).join(".") || ROOT_PATH;
}

export function reroot(
  flat: NodeModel[],
  oldRoot: string,
  newRoot: string,
): NodeModel[] {
  return flat.map((node) => {
    if (node.path === oldRoot) return { ...node, path: newRoot };
    if (isDescendantPath(node.path, oldRoot))
      return { ...node, path: newRoot + node.path.slice(oldRoot.length) };

    return node;
  });
}

// Renumber every parent's children to a gap-free 0..n `sort_order` in their
// current array order, so reparenting ops (group/ungroup) persist canonical
// values. Without this, reparented nodes keep their old parent's ranks, which
// collide under the new parent — and `buildTree` breaks ties by id, silently
// reordering siblings by UUID. PRECONDITION: `flat` is in document order (as
// produced by flattenTree / groupNodes / ungroupNodes), which this preserves.
export function canonicaliseSortOrder(flat: NodeModel[]): NodeModel[] {
  const nextOrder = new Map<string, number>();

  return flat.map((node) => {
    if (node.path === ROOT_PATH) return node;

    const parent = parentPath(node.path);
    const order = nextOrder.get(parent) ?? 0;
    nextOrder.set(parent, order + 1);

    return node.sort_order === order ? node : { ...node, sort_order: order };
  });
}

export function groupNodes(
  flat: NodeModel[],
  rootPaths: string[],
  group: NodeModel,
): NodeModel[] {
  let out = [...flat, group];
  for (const rp of rootPaths) {
    const node = out.find((n) => n.path === rp);
    if (!node) continue;
    out = reroot(out, rp, childPath(group.path, node.id));
  }
  return out;
}

export function ungroupNodes(flat: NodeModel[], groupId: string): NodeModel[] {
  const group = flat.find((n) => n.id === groupId);

  if (!group) return flat;

  const parentPrefix = parentPath(group.path);
  const groupDepth = group.path.split(".").length;

  let out = flat.filter((n) => n.id !== groupId);

  const children = out.filter(
    (n) =>
      isDescendantPath(n.path, group.path) &&
      n.path.split(".").length === groupDepth + 1,
  );

  for (const c of children) {
    out = reroot(out, c.path, childPath(parentPrefix, c.id));
  }
  return out;
}
