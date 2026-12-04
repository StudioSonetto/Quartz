export const lockReason = (
  node: Pick<NodeModel, "locked" | "type">,
  paid: (type: NodeType) => boolean,
) =>
  node.locked ? "locked in Quartz" : paid(node.type) ? "needs Pro" : undefined;
