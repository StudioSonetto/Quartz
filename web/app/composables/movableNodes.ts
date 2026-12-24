export function isMovable(
  node: Tree,
  comps: ReturnType<typeof useNodeComponents>,
) {
  const transform = comps.getNodeComponent(node.id, "core.transform");

  return (
    !isNodeLocked(node) &&
    !!transform &&
    !anyBound(transform.data, ["position.x", "position.y"]) &&
    !comps.isGridChild(node)
  );
}

export function movableNodes(nodes: Tree[]): Tree[] {
  const comps = useNodeComponents();

  return outermostNodes(nodes.filter((n) => isMovable(n, comps)));
}
