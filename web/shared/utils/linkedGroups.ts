const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// One Quartz made, not a name someone typed.
export const isAutoReference = (reference?: string | null) =>
  !!reference && UUID.test(reference);

export const isLinked = (node: NodeModel) =>
  !!node.reference && node.path !== ROOT_PATH;

// Linked by the group it is in, not by a name of its own.
export const followsGroup = ({ reference, parent }: Tree) =>
  isAutoReference(reference) && !!parent && isLinked(parent);

export const insideLinked = (nodes: NodeModel[], node: NodeModel) =>
  nodes.some((n) => isLinked(n) && isDescendantPath(node.path, n.path));

const childrenOf = (nodes: NodeModel[]) =>
  Map.groupBy(
    nodes.toSorted((a, b) => a.sort_order - b.sort_order),
    (n) => parentPath(n.path),
  );

export function subtreeOf(
  { nodes, components }: SlideState,
  top: { path: string },
): SlideState {
  const own = nodes.filter((n) => isSelfOrDescendantPath(n.path, top.path));
  const ids = new Set(own.map((n) => n.id));

  return JSON.parse(
    JSON.stringify({
      nodes: own,
      components: components.filter((c) => ids.has(c.node)),
    }),
  );
}

export function withoutSubtrees(
  state: SlideState,
  tops: { path: string }[],
): SlideState {
  const gone = new Set(
    state.nodes
      .filter((n) => tops.some((t) => isSelfOrDescendantPath(n.path, t.path)))
      .map((n) => n.id),
  );

  return {
    nodes: state.nodes.filter((n) => !gone.has(n.id)),
    components: state.components.filter((c) => !gone.has(c.node)),
  };
}

// Groups with a reference that gained, lost or reordered children. Slide roots
// are linked for their background only.
export function changedGroups(was: NodeModel[], now: NodeModel[]) {
  const before = childrenOf(was);
  const after = childrenOf(now);
  const old = new Map(was.map((n) => [n.id, n]));
  const ids = (list: NodeModel[] = []) => list.map((n) => n.id).join();

  return now.flatMap((group) => {
    const past = old.get(group.id);

    if (!past || !isLinked(group)) return [];

    const had = before.get(past.path) ?? [];
    const has = after.get(group.path) ?? [];

    return ids(had) === ids(has) ? [] : [{ group, had, has }];
  });
}

// Children made from a field, such as a model's parts, only match where that
// field does.
function sharesChildren(group: NodeModel, copy: NodeModel) {
  const derived = nodeData(group.type)?.childrenFrom;
  const channel = derived && channelOf(derived.component, derived.field);

  return !channel || (syncs(group, channel) && syncs(copy, channel));
}

// Carries what an edit changed inside linked groups to their copies, and
// nothing else, so what only one copy holds stays as it is.
export function spreadInside(
  was: NodeModel[],
  now: SlideState,
  others: { id: string; state: SlideState }[],
  refused: (type: NodeType | ComponentType) => boolean = () => false,
) {
  const groups = changedGroups(was, now.nodes)
    .filter(({ group }) =>
      others.some(({ state }) => state.nodes.some((n) => isTwin(n, group))),
    )
    .sort((a, b) => a.group.path.length - b.group.path.length);

  if (!groups.length) return { now, changed: [] };

  const rowsOf = Map.groupBy(now.components, (c) => c.node);
  const subtree = (top: NodeModel, nodes = now.nodes) =>
    nodes.filter((n) => isSelfOrDescendantPath(n.path, top.path));
  const old = new Map(was.map((n) => [n.id, n]));
  const kept = new Set(now.nodes.map((n) => n.id));
  // Already in one of the groups without being linked.
  const separate = new Set(
    groups.flatMap(({ group }) =>
      subtree(old.get(group.id)!, was).flatMap((n) =>
        n.reference ? [] : [n.id],
      ),
    ),
  );
  const added = groups
    .flatMap(({ had, has }) => has.filter((n) => !had.some(sameId(n))))
    .filter((top) => {
      const own = subtree(top);
      const fresh = own.some(
        (n) => !separate.has(n.id) && (n.id !== top.id || own.length === 1),
      );

      return (
        fresh &&
        !own.some((n) =>
          [n, ...(rowsOf.get(n.id) ?? [])].some((c) => refused(c.type)),
        )
      );
    });
  const named = now.nodes.map((n) =>
    !n.reference &&
    !separate.has(n.id) &&
    added.some((a) => isSelfOrDescendantPath(n.path, a.path))
      ? { ...n, reference: crypto.randomUUID() }
      : n,
  );
  const before = childrenOf(was);
  const after = childrenOf(named);
  const lockedHere = (n: NodeModel) =>
    n.locked && !was.some((w) => w.locked && isTwin(w, n));

  const follow = (slide: string, state: SlideState): SlideState => {
    let { nodes, components } = state;

    const twinOf = (node: NodeModel) => nodes.find((n) => isTwin(n, node));

    function place(node: NodeModel, parent: string) {
      if (!node.reference) return;

      const twin = twinOf(node);

      if (twin) {
        if (!isSelfOrDescendantPath(parent, twin.path))
          nodes = reroot(nodes, twin.path, childPath(parent, twin.id));

        return;
      }

      const id = crypto.randomUUID();
      const path = childPath(parent, id);
      const rows = rowsOf.get(node.id) ?? [];

      nodes = [...nodes, { ...node, id, path, slides: slide }];
      components = [
        ...components,
        ...rows.map(
          (c) =>
            ({
              ...c,
              node: id,
              data: JSON.parse(JSON.stringify(c.data)),
            }) as ComponentModel,
        ),
      ];

      for (const child of after.get(node.path) ?? []) place(child, path);
    }

    const copied = groups.filter(({ group }) => {
      const copy = twinOf(group);

      return copy && sharesChildren(group, copy);
    });

    for (const { group } of copied)
      for (const child of after.get(group.path) ?? [])
        if (added.some(sameId(child))) place(child, twinOf(group)!.path);

    for (const { group, had, has } of copied) {
      const { path } = twinOf(group)!;
      const gone = had
        .filter((n) => !has.some(sameId(n)))
        .flatMap((node) => {
          const copy = twinOf(node);

          return copy && parentPath(copy.path) === path ? [{ node, copy }] : [];
        })
        .filter(({ copy }) => !subtree(copy, nodes).some(lockedHere));

      for (const { node, copy } of gone) {
        const ungrouped =
          !kept.has(node.id) &&
          before.get(node.path)?.some((n) => kept.has(n.id));

        if (ungrouped)
          for (const child of childrenOf(nodes).get(copy.path) ?? [])
            nodes = reroot(nodes, child.path, childPath(path, child.id));
      }

      if (gone.length)
        ({ nodes, components } = withoutSubtrees(
          { nodes, components },
          gone.map(({ copy }) => copy),
        ));
    }

    for (const { group } of copied) {
      const order = reordered(
        childrenOf(nodes).get(twinOf(group)!.path) ?? [],
        after.get(group.path) ?? [],
      );

      nodes = nodes.map((n) => {
        const at = order.indexOf(n.id);

        return at < 0 || at === n.sort_order ? n : { ...n, sort_order: at };
      });
    }

    return { nodes, components };
  };

  const followed = others.map(({ id, state }) => ({
    id,
    state: follow(id, state),
  }));
  const changed = followed.filter(
    ({ state }, i) => !sameSlide(others[i]!.state, state),
  );
  const linked = new Set(
    followed.flatMap(({ state }) => state.nodes.map((n) => n.reference)),
  );
  const lost = new Set(was.map((n) => n.reference).filter(isAutoReference));

  return {
    now: {
      ...now,
      // Moved out, and gone from every other slide.
      nodes: named.map((n) =>
        lost.has(n.reference) &&
        !linked.has(n.reference) &&
        !insideLinked(named, n)
          ? { ...n, reference: null, unsynced: null }
          : n,
      ),
    },
    changed,
  };
}

const sameId = (a: NodeModel) => (b: NodeModel) => a.id === b.id;

// `wanted`'s order, with children only this copy holds left behind the one
// they followed.
function reordered(own: NodeModel[], wanted: NodeModel[]) {
  const order = wanted.flatMap((w) => own.find((n) => isTwin(n, w))?.id ?? []);
  let at = 0;

  for (const { id } of own) {
    if (!order.includes(id)) order.splice(at, 0, id);

    at = order.indexOf(id) + 1;
  }

  return order;
}
