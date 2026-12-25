export function isNodeLocked(node: NodeModel | null | undefined): boolean {
  if (!node || node.path === ROOT_PATH) return false;

  return node.locked || !isTypeUnlocked(node.type);
}

export function unlockedOnly<T extends NodeModel>(nodes: T[]): T[] {
  return nodes.filter((n) => !isNodeLocked(n));
}

// `held` is what a cut took out of the deck, so it may go back in.
export function withoutLockedTypes<
  T extends { nodes: NodeModel[]; components: ComponentModel[] },
>(entry: T, held?: { nodes: NodeModel[]; components: ComponentModel[] }): T {
  const heldKeys = new Set([
    ...(held?.nodes.map((n) => n.id) ?? []),
    ...(held?.components.map((c) => componentKey(c.node, c.type)) ?? []),
  ]);
  const drops = (type: string, key: string) =>
    !isTypeUnlocked(type) && !heldKeys.has(key);
  const dropsComponent = (c: ComponentModel) =>
    drops(c.type, componentKey(c.node, c.type));

  const locked = entry.nodes
    .filter((n) => drops(n.type, n.id))
    .map((n) => n.path);
  const dropped = Map.groupBy(
    entry.components.filter(dropsComponent),
    (c) => c.node,
  );

  if (!locked.length && !dropped.size) return entry;

  const nodes = entry.nodes
    .filter((n) => !locked.some((p) => isSelfOrDescendantPath(n.path, p)))
    .map((n) => {
      const types = dropped.get(n.id)?.map((c) => c.type);

      // Still synced, the server would copy the component back from a peer.
      return types && n.reference
        ? { ...n, unsynced: withUnsynced(n, types) }
        : n;
    });
  const ids = new Set(nodes.map((n) => n.id));

  return {
    ...entry,
    nodes,
    components: entry.components.filter(
      (c) => ids.has(c.node) && !dropsComponent(c),
    ),
  };
}
