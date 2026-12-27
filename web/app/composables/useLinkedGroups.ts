export const DECK_LOADING = "Still loading the deck — try again in a moment.";

// Components a node's box is fitted to.
const CONTENT: ComponentType[] = ["core.path", "core.media", "core.layout"];

export function useLinkedGroups() {
  const deck = useDeckStore();
  const history = useHistoryStore();

  // Refuses an edit inside these groups while a copy may not be loaded.
  function loading(groups: (NodeModel | null | undefined)[]) {
    if (deck.allSlidesLoaded) return false;
    if (!groups.some((n) => n?.reference && n.path !== ROOT_PATH)) return false;

    useAtelierStore().showNotice(DECK_LOADING);

    return true;
  }

  // Runs after every change to which nodes the current slide has.
  function spread(was: NodeModel[]) {
    const slide = deck.currentSlides?.id;
    const state = slide && history.readSlide(slide);

    if (!state || !changedGroups(was, state.nodes).length) return;

    const others = deck.slides.flatMap(({ id }) => {
      const other = id === slide ? null : history.readSlide(id);

      return other ? [{ id, state: other }] : [];
    });
    const { now, changed } = spreadInside(
      was,
      state,
      others,
      (type) => !isTypeUnlocked(type),
    );

    if (now !== state)
      deck.writeSlides([{ id: slide, state: now }, ...changed]);
    if (changed.length)
      history.announce(`Changed on ${changed.length + 1} slides.`);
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
      ({ id }) => new Map(deck.componentsOf(id).map((c) => [c.type, c.data])),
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
      const free = copy.children.filter((n) => !n.reference);

      for (const child of model.children) {
        const at = free.findIndex(
          (n) => n.type === child.type && n.name === child.name,
        );
        const taken = deck
          .peersOf(child.id)
          .some(({ node }) => node.slides === copy.slides);

        if (at < 0 || taken) continue;

        const [twin] = free.splice(at, 1);

        if (!child.reference)
          deck.updateNode(child.id, { reference: crypto.randomUUID() });

        deck.updateNode(twin!.id, {
          reference: child.reference,
          unsynced: unsyncedOf(child),
        });

        const differs = apart(child, twin!);

        if (differs.length)
          deck.updateNode(twin!.id, {
            unsynced: withUnsynced(twin!, differs),
          });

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
    const stored = () =>
      deck.getComponent(node, type)?.data as Record<string, any> | undefined;
    const before = stored();

    write();

    const after = stored();

    if (!tree || syncs(tree, type) || !CONTENT.every((c) => syncs(tree, c)))
      return;
    if (!before || !after || before === after || !isTypeUnlocked(type)) return;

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
    linkContents,
    linkInside,
    unlinkInside,
    withContent,
  };
}
