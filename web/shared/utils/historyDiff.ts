export type DeleteNode = { path: string; slides: string; id?: string };
export type DeleteComponent = { node: string; type: ComponentType };

export interface NodeDeletion extends DeleteNode {
  id: string;
}

export interface OutboxOps {
  nodes: string[];
  deletes: NodeDeletion[];
  components: DeleteComponent[];
  componentDeletes: DeleteComponent[];
}

const alike = (a: unknown[], b: unknown[]) =>
  a.length === b.length && a.every((row, i) => deepEqual(row, b[i]));

// Rows are mostly the same ones in the same order, so that is tried first.
export const sameSlide = (a: SlideState, b: SlideState) =>
  (alike(a.nodes, b.nodes) && alike(a.components, b.components)) ||
  Object.values(diffSlideState(a, b)).every((ops) => !ops.length);

export function diffSlideState(
  current: SlideState,
  target: SlideState,
): OutboxOps {
  const ops: OutboxOps = {
    nodes: [],
    deletes: [],
    components: [],
    componentDeletes: [],
  };

  const currentNodes = new Map(current.nodes.map((n) => [n.id, n]));

  for (const node of target.nodes) {
    const was = currentNodes.get(node.id);
    if (!was || !deepEqual(was, node)) ops.nodes.push(node.id);
  }

  const targetIds = new Set(target.nodes.map((n) => n.id));

  for (const node of current.nodes) {
    if (node.path === ROOT_PATH) continue;

    if (!targetIds.has(node.id))
      ops.deletes.push({ path: node.path, slides: node.slides, id: node.id });
  }

  const key = (c: ComponentModel) => componentKey(c.node, c.type);
  const currentComponents = new Map(current.components.map((c) => [key(c), c]));

  for (const component of target.components) {
    const was = currentComponents.get(key(component));

    if (!was || !deepEqual(was.data, component.data))
      ops.components.push({ node: component.node, type: component.type });
  }

  const targetKeys = new Set(target.components.map(key));
  const deleted = new Set(ops.deletes.map((n) => n.id));

  for (const component of current.components) {
    // A deleted node takes its components along. Naming them would get the save
    // refused if the node was never saved.
    if (deleted.has(component.node)) continue;

    if (!targetKeys.has(key(component)))
      ops.componentDeletes.push({
        node: component.node,
        type: component.type,
      });
  }

  return ops;
}
