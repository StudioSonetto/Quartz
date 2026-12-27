export type SharedSide = "back" | "front";

const RANK = { back: 0, own: 1, front: 2 };

export const sharedSide = (base?: Record<string, any>) =>
  base?.shared as SharedSide | undefined;

export const poseTypes = (): ComponentType[] =>
  allComponentData()
    .filter((c) => c.pose)
    .map((c) => c.type);

const isTop = (node: NodeModel) => parentPath(node.path) === ROOT_PATH;

const sidesOf = ({ components }: SlideState) =>
  new Map(
    components.flatMap(({ node, type, data }) => {
      const side = type === "core.base" ? sharedSide(data) : undefined;

      return side ? [[node, side] as const] : [];
    }),
  );

export function sharedTops(state: SlideState) {
  const sides = sidesOf(state);

  return state.nodes
    .filter((n) => isTop(n) && sides.has(n.id))
    .sort((a, b) => a.sort_order - b.sort_order);
}

const inside = (nodes: NodeModel[], top: NodeModel) =>
  nodes.filter((n) => isSelfOrDescendantPath(n.path, top.path));

// The state it was given when nothing differs, so callers can compare.
function unlessSame(was: SlideState, now: SlideState) {
  const nodes = new Map(was.nodes.map((n) => [n.id, n]));
  const rows = new Map(
    was.components.map((c) => [componentKey(c.node, c.type), c]),
  );
  const same =
    nodes.size === now.nodes.length &&
    rows.size === now.components.length &&
    now.nodes.every((n) => deepEqual(n, nodes.get(n.id))) &&
    now.components.every((c) =>
      deepEqual(c.data, rows.get(componentKey(c.node, c.type))?.data),
    );

  return same ? was : now;
}

// Shared nodes sit behind or in front of the slide's own. `order` lists the
// shared references as they should follow each other.
function layered(
  nodes: NodeModel[],
  sides: Map<string, SharedSide>,
  order: string[],
) {
  const place = (n: NodeModel) => {
    const at = sides.has(n.id) ? order.indexOf(n.reference ?? "") : -1;

    return [RANK[sides.get(n.id) ?? "own"], at < 0 ? order.length : at];
  };
  const tops = nodes
    .filter(isTop)
    .sort((a, b) => a.sort_order - b.sort_order || (a.id < b.id ? -1 : 1))
    .map((n) => ({ id: n.id, place: place(n) }))
    .sort((a, b) => a.place[0]! - b.place[0]! || a.place[1]! - b.place[1]!);
  const at = new Map(tops.map(({ id }, i) => [id, i]));

  return nodes.map((n) =>
    at.has(n.id) && at.get(n.id) !== n.sort_order
      ? { ...n, sort_order: at.get(n.id)! }
      : n,
  );
}

// Tidies the edited slide. `taken` holds the references other slides use
// outside their shared nodes, which a node moved in must not keep.
export function settleSource(
  state: SlideState,
  taken: Set<string> = new Set(),
): SlideState {
  const sides = sidesOf(state);

  if (!sides.size) return state;

  const tops = sharedTops(state);
  const within = (n: NodeModel, roots: NodeModel[]) =>
    roots.some((r) => isSelfOrDescendantPath(n.path, r.path));
  const strays = state.nodes.filter((n) => sides.has(n.id) && !isTop(n));
  const unsynced = poseTypes();

  for (const { id } of strays) sides.delete(id);

  const nodes = state.nodes.map((n) => {
    if (within(n, tops)) {
      const kept = n.reference && (isTop(n) || !taken.has(n.reference));

      return {
        ...n,
        reference: kept ? n.reference : crypto.randomUUID(),
        unsynced,
      };
    }

    return within(n, strays) ? { ...n, reference: null, unsynced: null } : n;
  });
  const strayIds = new Set(strays.map((n) => n.id));
  const components = state.components.map((c) => {
    if (c.type !== "core.base" || !strayIds.has(c.node)) return c;

    const { shared: _, ...data } = c.data as Record<string, any>;

    return { ...c, data };
  });

  return unlessSame(state, {
    nodes: sides.size ? layered(nodes, sides, []) : nodes,
    components,
  });
}

// Makes the shared nodes `target` also has match `source`, except where they
// are placed.
export function matchShared(
  source: SlideState,
  target: SlideState,
): SlideState {
  const tops = sharedTops(source);
  const theirs = new Map(sharedTops(target).map((n) => [n.reference, n]));
  const pairs = tops.flatMap((from) => {
    const to = theirs.get(from.reference);

    return to ? [{ from, to }] : [];
  });

  if (!pairs.length) return target;

  const rowsFrom = Map.groupBy(source.components, (c) => c.node);
  const rowsTo = Map.groupBy(target.components, (c) => c.node);
  const poses = new Set<string>(poseTypes());
  const nodes = new Map(target.nodes.map((n) => [n.id, n]));
  const rows = new Map(rowsTo);

  for (const { from, to } of pairs) {
    const old = new Map(inside(target.nodes, to).map((n) => [n.reference, n]));
    const paths = new Map([[parentPath(from.path), ROOT_PATH]]);
    const kept = new Set<string>();
    const wanted = inside(source.nodes, from).sort(
      (a, b) => a.path.split(".").length - b.path.split(".").length,
    );

    for (const node of wanted) {
      const found = node === from ? to : old.get(node.reference);
      const was = found?.type === node.type ? found : undefined;
      const id = was?.id ?? crypto.randomUUID();
      const path = childPath(paths.get(parentPath(node.path))!, id);

      kept.add(id);
      paths.set(node.path, path);
      nodes.set(id, {
        ...node,
        id,
        path,
        slides: to.slides,
        ...(node === from && { sort_order: to.sort_order }),
      });

      const own = rowsTo.get(id) ?? [];
      const shared = (rowsFrom.get(node.id) ?? []).map((c) => {
        const mine = own.find((o) => o.type === c.type);

        if (mine && (poses.has(c.type) || deepEqual(mine.data, c.data)))
          return mine;

        return { ...c, node: id, data: JSON.parse(JSON.stringify(c.data)) };
      });

      rows.set(id, shared);
    }

    for (const { id } of inside(target.nodes, to))
      if (!kept.has(id)) {
        nodes.delete(id);
        rows.delete(id);
      }
  }

  const components = [...rows.values()].flat();
  const list = [...nodes.values()];

  return unlessSame(target, {
    nodes: layered(
      list,
      sidesOf({ nodes: list, components }),
      tops.map((n) => n.reference!),
    ),
    components,
  });
}

// New copies of a slide's shared nodes, for another slide.
export function copyShared(
  source: SlideState,
  slides: string,
  references?: Set<string>,
): SlideState {
  const copies = sharedTops(source)
    .filter((n) => !references || references.has(n.reference!))
    .map((n) =>
      cloneSubtree(source.nodes, source.components, n.id, {
        newSlides: slides,
      }),
    );

  return {
    nodes: copies.flatMap((c) => c.nodes),
    components: copies.flatMap((c) => c.components),
  };
}
