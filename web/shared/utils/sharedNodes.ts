export type SharedSide = "back" | "front";

const RANK = { back: 0, own: 1, front: 2 };

export const sharedSide = (base?: Record<string, any>) =>
  base?.shared as SharedSide | undefined;

export const poseTypes = (): ComponentType[] =>
  allComponentData()
    .filter((c) => c.pose)
    .map((c) => c.type);

// A shared node floats free of its slide's grid.
export const takesCell = (
  parentLayout?: Record<string, any>,
  base?: Record<string, any>,
) => parentLayout?.mode === "grid" && !sharedSide(base);

export const unlinked = <N extends NodeModel>(node: N): N => ({
  ...node,
  reference: null,
  unsynced: null,
});

const isTop = (node: NodeModel) => parentPath(node.path) === ROOT_PATH;

export const sharedSides = ({ components }: Pick<SlideState, "components">) =>
  new Map(
    components.flatMap(({ node, type, data }) => {
      const side = type === "core.base" ? sharedSide(data) : undefined;

      return side ? [[node, side] as const] : [];
    }),
  );

export function sharedTops(state: SlideState) {
  const sides = sharedSides(state);

  return state.nodes
    .filter((n) => isTop(n) && sides.has(n.id))
    .sort((a, b) => a.sort_order - b.sort_order);
}

const inside = (nodes: NodeModel[], top: NodeModel) =>
  nodes.filter((n) => isSelfOrDescendantPath(n.path, top.path));

// The state it was given when nothing differs, so callers can compare.
const unlessSame = (was: SlideState, now: SlideState) =>
  sameSlide(was, now) ? was : now;

// Shared nodes sit behind or in front of the slide's own. `order` lists the
// shared references as they should follow each other.
function layered(
  nodes: NodeModel[],
  sides: Map<string, SharedSide>,
  order: string[],
) {
  const rank = (n: NodeModel) => RANK[sides.get(n.id) ?? "own"];
  const place = (n: NodeModel) =>
    sides.has(n.id) ? order.indexOf(n.reference ?? "") : -1;
  const sorted = nodes
    .filter(isTop)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        a.sort_order - b.sort_order ||
        (a.id < b.id ? -1 : 1),
    );
  // Only the listed ones trade places; the rest stay where they are.
  const listed = sorted
    .filter((n) => place(n) >= 0)
    .sort((a, b) => rank(a) - rank(b) || place(a) - place(b));
  const tops = sorted.map((n) => (place(n) < 0 ? n : listed.shift()!));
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
  const sides = sharedSides(state);

  if (!sides.size) return state;

  const tops = sharedTops(state);
  const within = (n: NodeModel, roots: NodeModel[]) =>
    roots.some((r) => isSelfOrDescendantPath(n.path, r.path));
  const strays = state.nodes.filter((n) => sides.has(n.id) && !isTop(n));
  // The base holds the mark itself, so it always syncs.
  const unsyncedFor = (n: NodeModel) =>
    (n.unsynced ?? poseTypes()).filter((type) => type !== "core.base");

  for (const { id } of strays) sides.delete(id);

  const nodes = state.nodes.map((n) => {
    if (within(n, tops)) {
      const kept = n.reference && (isTop(n) || !taken.has(n.reference));

      return {
        ...n,
        reference: kept ? n.reference : crypto.randomUUID(),
        unsynced: unsyncedFor(n),
      };
    }

    return within(n, strays) ? unlinked(n) : n;
  });
  const { components } = strays.reduce(
    (out, n) => markShared(out, n.id, undefined),
    state,
  );

  return unlessSame(state, {
    nodes: sides.size ? layered(nodes, sides, []) : nodes,
    components,
  });
}

// Makes the shared nodes `target` also has match `source`, except in what they
// don't sync.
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
        ...(was && !syncs(node, "name") && { name: was.name }),
        ...(was && !syncs(node, "locked") && { locked: was.locked }),
        ...(node === from && { sort_order: to.sort_order }),
      });

      const own = rowsTo.get(id) ?? [];
      const theirs = rowsFrom.get(node.id) ?? [];
      const shared = theirs.flatMap((c) => {
        const mine = own.find((o) => o.type === c.type);

        if (was && !mine && !sharesAny(c.type, node)) return [];

        const data =
          mine && !sharesWhole(c.type, node, node)
            ? linkedData(c.type, node, node, c.data, mine.data)
            : c.data;

        if (mine && (!data || deepEqual(mine.data, data))) return [mine];

        return [
          { ...c, node: id, data: JSON.parse(JSON.stringify(data)) },
        ] as ComponentModel[];
      });
      const extra = own.filter(
        (o) =>
          !sharesAny(o.type, node) && !theirs.some((c) => c.type === o.type),
      );

      rows.set(id, [...shared, ...extra]);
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
      sharedSides({ components }),
      tops.map((n) => n.reference!),
    ),
    components,
  });
}

export function withoutSubtrees(state: SlideState, tops: NodeModel[]) {
  const ids = new Set(
    tops.flatMap((top) => inside(state.nodes, top).map((n) => n.id)),
  );

  if (!ids.size) return state;

  return {
    nodes: state.nodes.filter((n) => !ids.has(n.id)),
    components: state.components.filter((c) => !ids.has(c.node)),
  };
}

export const dropShared = (state: SlideState, references: Set<string>) =>
  withoutSubtrees(
    state,
    sharedTops(state).filter((n) => references.has(n.reference!)),
  );

// Puts back what is missing of these shared nodes, as `source` has them.
export function addShared(
  source: SlideState,
  target: SlideState,
  slides: string,
  references: Set<string>,
): SlideState {
  const has = new Set(sharedTops(target).map((n) => n.reference));
  const copies = copyShared(
    source,
    slides,
    new Set([...references].filter((r) => !has.has(r))),
  );

  return matchShared(source, {
    nodes: [...target.nodes, ...copies.nodes],
    components: [...target.components, ...copies.components],
  });
}

export function markShared(
  state: SlideState,
  id: string,
  shared: SharedSide | undefined,
): SlideState {
  const row = state.components.find(
    (c) => c.node === id && c.type === "core.base",
  );
  if (!row && !shared) return state;

  const { shared: _, ...rest } = (row?.data ?? {}) as Record<string, any>;
  const next = {
    node: id,
    type: "core.base",
    data: shared ? { ...rest, shared } : rest,
  } as ComponentModel;

  return {
    ...state,
    components: row
      ? state.components.map((c) => (c === row ? next : c))
      : [...state.components, next],
  };
}

export const unlinkSubtree = (state: SlideState, id: string): SlideState => {
  const top = state.nodes.find((n) => n.id === id);

  return {
    ...state,
    nodes: state.nodes.map((n) =>
      top && isSelfOrDescendantPath(n.path, top.path) ? unlinked(n) : n,
    ),
  };
};

const heldIds = (state: SlideState) =>
  new Set(
    sharedTops(state).flatMap((top) =>
      inside(state.nodes, top).map((n) => n.id),
    ),
  );

// References used outside the shared nodes.
export function looseReferences(state: SlideState) {
  const shared = heldIds(state);

  return state.nodes.flatMap((n) =>
    n.reference && !shared.has(n.id) ? [n.reference] : [],
  );
}

// A readable reference no other node uses.
function newReference(name: string, states: SlideState[]) {
  const used = new Set(
    states.flatMap(({ nodes }) => nodes.map((n) => n.reference)),
  );
  let reference = name;

  for (let i = 2; used.has(reference); i++) reference = `${name} ${i}`;

  return reference;
}

// Lifts a node to the top of its slide and puts a copy on the others, or on
// those `wanted`, taking a linked copy off the rest.
// `replaces` marks slides whose own linked copy would change.
export function planShare(
  was: SlideState,
  others: { id: string; state: SlideState }[],
  id: string,
  side: SharedSide,
  box?: Record<string, any>,
  wanted?: Set<string>,
) {
  const node = was.nodes.find((n) => n.id === id)!;
  const nested = heldIds(was).has(id);
  const reference =
    (!nested && node.reference) ||
    newReference(node.name, [was, ...others.map((o) => o.state)]);
  const { nodes } = nested ? unlinkSubtree(was, id) : was;
  const moved = markShared(
    {
      nodes: reroot(nodes, node.path, childPath(ROOT_PATH, id)).map((n) =>
        n.id === id
          ? {
              ...n,
              reference,
              sort_order: side === "back" ? -1 : nodes.length,
            }
          : n,
      ),
      components: was.components.map((c) =>
        c.node === id && c.type === "core.transform" && box
          ? ({ ...c, data: box } as ComponentModel)
          : c,
      ),
    },
    id,
    side,
  );
  const rest = others.map(({ id, state }) => {
    const twin = state.nodes.find(
      (n) => n.reference === reference && n.type === node.type,
    );

    if (wanted && !wanted.has(id))
      return {
        id,
        off: true,
        state: twin ? withoutSubtrees(state, [twin]) : state,
      };

    return {
      id,
      twin: !!twin,
      state: twin ? markShared(state, twin.id, side) : state,
    };
  });
  const taken = new Set(rest.flatMap(({ state }) => looseReferences(state)));
  const source = settleSource(moved, taken);
  const plans = rest.map(({ id, twin, off, state }) => {
    if (off) return { id, state, replaces: false };

    const after = addShared(source, state, id, new Set([reference]));
    const { deletes, components, componentDeletes } = diffSlideState(
      state,
      after,
    );

    return {
      id,
      state: after,
      replaces:
        twin &&
        !!(deletes.length + components.length + componentDeletes.length),
    };
  });

  return { source, plans };
}

// Brings the other slides in line after an edit to one. `gone` are the shared
// nodes it deleted there.
export function settleSlides(
  was: SlideState,
  others: { id: string; state: SlideState }[],
  gone: string[] = [],
) {
  const sides = sharedSides(was);
  const held = heldIds(was);
  const strays = was.nodes.filter(
    (n) => sides.has(n.id) && !isTop(n) && n.reference,
  );
  const dropped = new Set([...gone, ...strays.map((n) => n.reference!)]);
  const inner = new Set<string>();
  const taken = new Set<string>();

  for (const { state } of others) {
    const ids = heldIds(state);

    for (const { id, reference } of state.nodes)
      if (reference) (ids.has(id) ? inner : taken).add(reference);
  }

  const left = (n: NodeModel) =>
    !!n.reference && inner.has(n.reference) && !held.has(n.id);
  const now = settleSource(
    was.nodes.some(left)
      ? {
          ...was,
          nodes: was.nodes.map((n) => (left(n) ? unlinked(n) : n)),
        }
      : was,
    taken,
  );
  const changed = others.flatMap(({ id, state }) => {
    const next = matchShared(now, dropShared(state, dropped));

    return next === state ? [] : [{ id, state: next }];
  });

  return { now, unshared: strays.some((n) => !held.has(n.id)), changed };
}

// The shared nodes holding no refused type, inside included.
export const sharedWithout = (
  state: SlideState,
  refused: (type: NodeType | ComponentType) => boolean,
) =>
  new Set(
    sharedTops(state)
      .filter((top) => {
        const nodes = inside(state.nodes, top);
        const ids = new Set(nodes.map((n) => n.id));

        return ![
          ...nodes,
          ...state.components.filter((c) => ids.has(c.node)),
        ].some(({ type }) => refused(type));
      })
      .map((n) => n.reference!),
  );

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
