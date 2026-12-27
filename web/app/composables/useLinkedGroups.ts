export const DECK_LOADING = "Still loading the deck — try again in a moment.";

export function useLinkedGroups() {
  const deck = useDeckStore();
  const history = useHistoryStore();

  // Refuses an edit inside these groups while a copy may not be loaded.
  function loading(groups: NodeModel[]) {
    if (deck.allSlidesLoaded) return false;
    if (!groups.some(isLinked)) return false;

    useAtelierStore().showNotice(DECK_LOADING);

    return true;
  }

  function spread(was: NodeModel[], nodes: NodeModel[]) {
    const holders = new Set(
      changedGroups(was, nodes).flatMap(({ group }) =>
        deck.peersOf(group.id).map(({ node }) => node.slides),
      ),
    );
    const slide = deck.currentSlides?.id;
    const state = holders.size && slide && history.readSlide(slide);

    if (!state) return;

    // Slides without a copy only say which references are still in use, and
    // cloning their components is slow.
    const others = deck.slides.flatMap(({ id }) => {
      const tree = toRaw(deck.trees.get(id));

      if (id === slide || !tree?.id) return [];

      const other = holders.has(id)
        ? history.readSlide(id)
        : { nodes: stripTree(flattenTree(tree)), components: [] };

      return other ? [{ id, state: other }] : [];
    });
    const { now, changed } = spreadInside(
      was,
      state,
      others,
      (type) => !isTypeUnlocked(type),
    );

    deck.writeSlides([{ id: slide, state: now }, ...changed]);

    if (changed.length)
      history.announce(`Changed on ${changed.length + 1} slides.`);
  }

  // Something copied earlier, with its linked groups as they are now.
  function refreshed(copied: SlideState): SlideState {
    const slide = copied.nodes[0]?.slides;
    const state = slide && history.readSlide(slide);

    if (!state) return copied;

    const linked = copied.nodes.filter(
      (n) => isLinked(n) && !insideLinked(copied.nodes, n),
    );

    return linked.reduce((out, top) => {
      const live = state.nodes.find((n) => n.id === top.id);

      if (!live) return out;

      const rest = withoutSubtrees(out, [top]);
      const now = subtreeOf(state, live);

      return {
        nodes: [...rest.nodes, ...reroot(now.nodes, live.path, top.path)],
        components: [...rest.components, ...now.components],
      };
    }, copied);
  }

  // Before a copy is made, so what is inside a linked group is linked too.
  function linkContents(nodes: NodeModel[]) {
    return nodes.map((node) => {
      if (!insideLinked(nodes, node)) return node;

      const live = deck.nodeIndex.get(node.id);
      const reference =
        live?.reference ?? node.reference ?? crypto.randomUUID();

      if (live && !live.reference) deck.updateNode(node.id, { reference });

      return { ...node, reference };
    });
  }

  function apart(a: Tree, b: Tree) {
    const [one, two] = [a, b].map(
      ({ id, slides }) =>
        new Map(
          toRaw(deck.components.get(slides))
            ?.filter((c) => c.node === id)
            .map((c) => [c.type, c.data]),
        ),
    );
    const types = new Set([...one!.keys(), ...two!.keys()]);

    return [
      ...[...types].filter((t) => !deepEqual(one!.get(t), two!.get(t))),
      ...(a.locked === b.locked ? [] : ["locked"]),
    ];
  }

  // Links children with the same type and name. What already differs between
  // them stops syncing, so nothing is overwritten.
  function linkInside(model: Tree, copies: Tree[]) {
    for (const copy of copies) {
      const there = deck.trees.get(copy.slides);
      const taken = there ? flattenTree(there) : [];
      const free = copy.children.filter((n) => !n.reference);

      for (const child of model.children) {
        const at = free.findIndex(
          (n) => n.type === child.type && n.name === child.name,
        );

        if (at < 0 || taken.some((n) => isTwin(n, child))) continue;

        const [twin] = free.splice(at, 1);
        const differs = apart(child, twin!);
        const unsynced = withUnsynced(child, differs);

        if (!child.reference)
          deck.updateNode(child.id, {
            reference: crypto.randomUUID(),
            unsynced,
          });
        else if (differs.length) deck.updateNode(child.id, { unsynced });

        deck.updateNode(twin!.id, { reference: child.reference, unsynced });
        linkInside(child, [twin!]);
      }
    }
  }

  function unlinkInside(node: Tree) {
    for (const { id, reference } of flattenTree(node).slice(1))
      if (isAutoReference(reference)) deck.updateNode(id, { reference: null });
  }

  // A box fitted to content the copies share changes with it on each of them,
  // from its own place.
  function withContent({ node, type }: ComponentModel, write: () => void) {
    const tree = deck.nodeIndex.get(node);
    const at = deck.slideIndexOf(node);

    if (!tree?.reference || at === null || syncs(tree, type)) return write();

    const stored = () =>
      deck.componentAt(at, node, type)?.data as Record<string, any> | undefined;
    const before = stored();

    write();

    const after = stored();
    const sharesContent = deck
      .componentsOf(node)
      .every((c) => !componentData(c.type)?.fitsBox || syncs(tree, c.type));

    if (!before || !after?.position || !sharesContent) return;
    if (!isTypeUnlocked(type)) return;

    const changed = Object.keys(after).filter(
      (key) => !deepEqual(before[key], after[key]),
    );

    if (!changed.length || changed.includes(BIND_KEY)) return;

    const shared = Object.fromEntries(changed.map((key) => [key, after[key]]));

    for (const { slideIndex, node: peer } of deck.peersOf(node)) {
      const own = deck.componentAt(slideIndex, peer.id, type)?.data as
        | Record<string, any>
        | undefined;

      if (!own || isNodeLocked(peer)) continue;

      const position = Object.fromEntries(
        Object.entries<number>(own.position).map(([axis, value]) => [
          axis,
          value + after.position[axis] - before.position[axis],
        ]),
      );

      deck.writeComponentAt(slideIndex, {
        node: peer.id,
        type,
        data: { ...own, ...JSON.parse(JSON.stringify(shared)), position },
      } as ComponentModel);
    }
  }

  return {
    loading,
    spread,
    refreshed,
    linkContents,
    linkInside,
    unlinkInside,
    withContent,
  };
}
