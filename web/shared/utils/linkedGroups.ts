const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// One Quartz made, not a name someone typed.
export const isAutoReference = (reference?: string | null) =>
  !!reference && UUID.test(reference);

const isLinked = (node: NodeModel) =>
  !!node.reference && node.path !== ROOT_PATH;

export const insideLinked = (nodes: NodeModel[], node: NodeModel) =>
  nodes.some((n) => isLinked(n) && isDescendantPath(node.path, n.path));

const childrenOf = (nodes: NodeModel[]) =>
  Map.groupBy(
    nodes.toSorted((a, b) => a.sort_order - b.sort_order),
    (n) => parentPath(n.path),
  );

const isTwin = (a: NodeModel, b: NodeModel) =>
  !!a.reference && a.reference === b.reference && a.type === b.type;

export function withoutSubtrees(
  state: SlideState,
  tops: NodeModel[],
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
// nothing else, so children only one copy holds stay as they are.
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
  const subtree = (top: NodeModel) =>
    now.nodes.filter((n) => isSelfOrDescendantPath(n.path, top.path));
  const added = groups
    .flatMap(({ had, has }) => has.filter((n) => !had.some(sameId(n))))
    .filter(
      (top) =>
        !subtree(top).some((n) =>
          [n, ...(rowsOf.get(n.id) ?? [])].some((c) => refused(c.type)),
        ),
    );
  const named = now.nodes.map((n) =>
    !n.reference && added.some((a) => isSelfOrDescendantPath(n.path, a.path))
      ? { ...n, reference: crypto.randomUUID() }
      : n,
  );
  const after = childrenOf(named);
  const addedIds = new Set(added.map((n) => n.id));

  const follow = (slide: string, state: SlideState): SlideState => {
    let { nodes, components } = state;

    const twinOf = (node: NodeModel) => nodes.find((n) => isTwin(n, node));

    function place(node: NodeModel, parent: string) {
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
        if (addedIds.has(child.id)) place(child, twinOf(group)!.path);

    for (const { group, had, has } of copied) {
      const { path } = twinOf(group)!;
      const gone = had
        .filter((n) => !has.some(sameId(n)))
        .flatMap((n) => twinOf(n) ?? [])
        .filter((n) => parentPath(n.path) === path);

      if (gone.length)
        ({ nodes, components } = withoutSubtrees({ nodes, components }, gone));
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

  const changed = others.flatMap(({ id, state }) => {
    const next = follow(id, state);

    return sameSlide(state, next) ? [] : [{ id, state: next }];
  });

  const kept = new Map([
    ...others.map(({ id, state }) => [id, state] as const),
    ...changed.map(({ id, state }) => [id, state] as const),
  ]);
  const linked = new Set(
    [...kept.values()].flatMap(({ nodes }) => nodes.map((n) => n.reference)),
  );
  const lost = new Set(
    was.map((n) => n.reference).filter((r) => isAutoReference(r)),
  );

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
  const sorted = wanted.flatMap((w) => own.find((n) => isTwin(n, w))?.id ?? []);
  const following = new Map<string | undefined, string[]>();
  let last: string | undefined;

  for (const { id } of own)
    if (sorted.includes(id)) last = id;
    else following.set(last, [...(following.get(last) ?? []), id]);

  return [undefined, ...sorted].flatMap((id) => [
    ...(id ? [id] : []),
    ...(following.get(id) ?? []),
  ]);
}
