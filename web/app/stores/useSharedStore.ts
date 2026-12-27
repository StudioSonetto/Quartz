export interface SharedEntry {
  reference: string;
  // Any copy of it.
  node: Tree;
  here: boolean;
  slides: string[];
}

export const sharedPrompt = shallowRef<{
  slides: number;
  answer: (replace: boolean) => void;
} | null>(null);

const askReplace = (slides: number) =>
  new Promise<boolean>((resolve) => {
    sharedPrompt.value = {
      slides,
      answer: (replace) => {
        sharedPrompt.value = null;
        resolve(replace);
      },
    };
  });

export const DECK_LOADING = "Still loading the deck — try again in a moment.";

const onSlides = (count: number) =>
  count === 1 ? "1 slide" : `${count} slides`;

// Shared nodes are linked copies, one at the top level of each slide that
// shows them. This keeps the copies alike.
export const useSharedStore = defineStore("shared", () => {
  const deck = useDeckStore();
  const history = useHistoryStore();
  const atelier = useAtelierStore();

  const sideOf = (node: Tree) => {
    const { slides, id } = node;
    const rows = toRaw(deck.components.get(slides)) ?? [];

    return sharedSide(
      rows.find((c) => c.node === id && c.type === "core.base")?.data,
    );
  };

  const isSharedTop = (node: Tree) =>
    node.parent?.path === ROOT_PATH && !!sideOf(node);

  const topOf = (node: Tree) =>
    [...ancestors(node)].find((n) => n.parent?.path === ROOT_PATH);

  function isShared(node: Tree) {
    const top = topOf(node);

    return !!top && !!sideOf(top);
  }

  const topsOf = (nodes: Tree[]) =>
    nodes.flatMap((n) => (n.reference && isSharedTop(n) ? [n.reference] : []));

  function loading(nodes: Tree[]) {
    if (deck.allSlidesLoaded) return false;
    // The drag library may have moved a shared node into a group already.
    if (!nodes.some((n) => isShared(n) || sideOf(n))) return false;

    atelier.showNotice(DECK_LOADING);

    return true;
  }

  const currentId = () => deck.currentSlides?.id;

  const others = () =>
    deck.slides.flatMap(({ id }) => {
      const state = id === currentId() ? null : history.readSlide(id);

      return state ? [{ id, state }] : [];
    });

  const list = computed<SharedEntry[]>(() => {
    const found = new Map<string, SharedEntry>();

    for (const { id } of deck.slides) {
      const sides = sharedSides({
        components: toRaw(deck.components.get(id)) ?? [],
      });

      for (const node of deck.trees.get(id)?.children ?? []) {
        const { reference } = node;

        if (!reference || !sides.has(node.id)) continue;

        const entry = found.get(reference) ?? {
          reference,
          node,
          here: false,
          slides: [],
        };

        entry.slides.push(id);
        entry.here ||= id === currentId();
        found.set(reference, entry);
      }
    }

    return [...found.values()];
  });

  const hidden = computed(() => list.value.filter((e) => !e.here));

  const entryOf = (node: Tree) =>
    isSharedTop(node)
      ? list.value.find((e) => e.reference === node.reference)
      : undefined;

  const linkSlides = computed(() => {
    const slides = new Map<string, Set<string>>();

    for (const node of deck.nodeIndex.values()) {
      const key = linkKey(node);

      if (key) slides.set(key, (slides.get(key) ?? new Set()).add(node.slides));
    }

    return slides;
  });

  // The slides it is on, itself or as a linked copy.
  const slidesOf = (node: Tree) => [
    ...(linkSlides.value.get(linkKey(node) ?? "") ?? [node.slides]),
  ];

  // Runs after every change to which nodes the current slide has. `gone` are
  // shared nodes just deleted from it.
  function settle(gone: string[] = []) {
    const slide = currentId();
    const was = slide && history.readSlide(slide);

    if (!was) return;

    if (!sharedSides(was).size && !gone.length && !list.value.length) return;

    const { now, unshared, changed } = settleSlides(was, others(), gone);

    const known = new Set(was.nodes.map((n) => n.reference));

    if (fresh.edit !== history.edit())
      fresh = { edit: history.edit(), references: new Set() };

    for (const { reference } of now.nodes)
      if (reference && !known.has(reference)) fresh.references.add(reference);

    deck.writeSlides([
      ...(now === was ? [] : [{ id: slide, state: now }]),
      ...changed,
    ]);

    if (unshared) announceOnly();
    else if (changed.length)
      history.announce(
        `${gone.length ? "Deleted from" : "Changed on"} ${onSlides(changed.length + 1)}.`,
      );
  }

  const announceOnly = () =>
    history.announce(`Now only on slide ${deck.currentSlidesIndex + 1}.`);

  // Nodes put inside a shared one during the running edit, which often places
  // them only afterwards.
  let fresh = { edit: -1, references: new Set<string>() };
  let told: string | null | undefined;
  let quiet = false;

  function placed(component: ComponentModel, node: Tree) {
    if (!node.reference || syncs(node, component.type)) return;
    if (!isShared(node)) return;

    if (fresh.edit === history.edit() && fresh.references.has(node.reference))
      return spreadPose(component);

    if (quiet || told === deck.openedDeck) return;

    told = deck.openedDeck;
    atelier.showNotice("Moved on this slide only.", {
      label: "Apply to all",
      run: () => applyPose(node.id, component.type),
    });
  }

  // Straight to each copy: a pose doesn't sync, and no copy is a move itself.
  function writeCopies(
    { node, type }: ComponentModel,
    dataFor: (own?: Record<string, any>) => Record<string, any> | undefined,
  ) {
    if (!isTypeUnlocked(type)) return;

    for (const { slideIndex, node: peer } of deck.peersOf(node)) {
      const { id, slides } = peer;
      const own = toRaw(deck.components.get(slides))?.find(
        (c) => c.node === id && c.type === type,
      )?.data;
      const data = isNodeLocked(peer) ? undefined : dataFor(own);

      if (data)
        deck.writeComponentAt(slideIndex, {
          node: id,
          type,
          data: JSON.parse(JSON.stringify(data)),
        } as ComponentModel);
    }
  }

  const spreadPose = (component: ComponentModel) =>
    writeCopies(component, () => component.data);

  function quietly(write: () => void) {
    quiet = true;

    try {
      write();
    } finally {
      quiet = false;
    }
  }

  // A box that belongs to shared content, such as a path's, changes with it on
  // every slide. Each copy moves by as much, from its own place.
  function withContent(component: ComponentModel, write: () => void) {
    const { node, type } = component;
    const tree = componentData(type)?.pose && deck.getNodeAsTree(node);

    if (!tree || syncs(tree, type) || !isShared(tree)) return quietly(write);

    const at = deck.slideIndexOf(node)!;
    const stored = () =>
      deck.componentAt(at, node, type)?.data as Record<string, any> | undefined;
    const before = stored();

    quietly(write);

    const after = stored();

    if (!before || !after || before === after) return;

    const changed = Object.keys(after).filter(
      (key) => !deepEqual(before[key], after[key]),
    );

    if (!changed.length || changed.includes(BIND_KEY)) return;

    const shared = Object.fromEntries(changed.map((key) => [key, after[key]]));
    const shifted = (own: Record<string, number>) =>
      Object.fromEntries(
        Object.entries(own).map(([axis, value]) => [
          axis,
          value + after.position[axis] - before.position[axis],
        ]),
      );

    writeCopies(
      component,
      (own) => own && { ...own, ...shared, position: shifted(own.position) },
    );
  }

  function applyPose(id: string, type: ComponentType) {
    const component = deck.getComponent(id, type);
    const node = deck.getNodeAsTree(id);

    if (!component || !node || loading([node])) return;

    history.transact("Apply to All Slides", () => {
      spreadPose(component);
      history.announce(
        `Same place on ${onSlides(deck.peersOf(id).length + 1)}.`,
      );
    });
  }

  // Whether it is somewhere else on the slide before, with nothing to move it.
  function jumps(node: Tree, type: ComponentType) {
    const root = deck.currentTree;
    const last = deck.slides[deck.currentSlidesIndex - 1]?.id;
    const tree = last && deck.trees.get(last);

    if (!root || !tree) return false;
    if (deck.getComponent(root.id, "core.transition")?.data.kind === "magic")
      return false;

    const key = linkKey(node);
    const twin = flattenTree(toRaw(tree)).find((n) => linkKey(n) === key);

    if (!twin) return false;

    const before = toRaw(deck.components.get(last))?.find(
      (c) => c.node === twin.id && c.type === type,
    );

    return !deepEqual(deck.getComponent(node.id, type)?.data, before?.data);
  }

  function makeGlide() {
    const root = deck.currentTree;
    const transition = root && deck.getComponent(root.id, "core.transition");

    if (!root || !transition) return;

    history.transact("Make It Glide", () => {
      // Slides share one transition until it is unlinked.
      if (syncs(root, "core.transition"))
        deck.updateNode(root.id, {
          unsynced: withUnsynced(root, ["core.transition"]),
        });

      deck.updateStored(withData(transition, { kind: "magic" }));
    });
  }

  // Why it can't be shared, or undefined.
  function refusal(node: Tree) {
    if (!deck.allSlidesLoaded) return DECK_LOADING;
    if (isShared(node)) return;

    const nested = deck
      .peersOf(node.id)
      .find((peer) => peer.node.parent?.path !== ROOT_PATH);

    if (nested)
      return `There is a linked copy inside a group on slide ${
        nested.slideIndex + 1
      }. Unlink that one first.`;
  }

  // Where the node is on the slide, whatever holds it now.
  function boxOnSlide(node: Tree): Record<string, any> | undefined {
    const { isGridChild, groupOffset, getStoredComponent } =
      useNodeComponents();
    const data = getStoredComponent(node.id, "core.transform")?.data;

    if (!data) return;

    const element = isGridChild(node) && document.getElementById(node.id);
    const box = element && useCanvasScale().canvasRect(element);

    if (box && !isFreeGroup(node)) {
      const keep = (axis: "width" | "height") =>
        data.size?.[axis] === "auto" ? "auto" : Math.round(box[axis]);

      return {
        ...data,
        position: {
          ...data.position,
          x: Math.round(box.left),
          y: Math.round(box.top),
        },
        size: { width: keep("width"), height: keep("height") },
      };
    }

    const { x, y } = groupOffset(node);

    return {
      ...data,
      position: {
        ...data.position,
        x: data.position.x + x,
        y: data.position.y + y,
      },
    };
  }

  function isFreeGroup(node: Tree) {
    const layout = deck.getComponent(node.id, "core.layout");

    return node.type === "core.group" && isFreeLayout(layout?.data.mode);
  }

  async function share(id: string, wanted?: Set<string>): Promise<void> {
    const node = deck.getNodeAsTree(id);
    const was = node && history.readSlide(node.slides);

    if (!node || !was || node.slides !== currentId()) return;
    if (isSharedTop(node)) return;
    if (holdsLocked(node)) return offerPro();

    const reason = refusal(node);

    if (reason) return atelier.showNotice(reason);

    const backmost =
      node.parent?.path === ROOT_PATH && node.parent.children[0] === node;
    const { source, plans } = planShare(
      was,
      others(),
      id,
      backmost ? "back" : "front",
      boxOnSlide(node),
      wanted,
    );
    const replaced = plans.filter((p) => p.replaces).length;

    if (replaced) {
      const deckNow = () =>
        JSON.stringify([history.readSlide(node.slides), others()]);
      const before = deckNow();

      if (!(await askReplace(replaced))) return;
      // The deck may have changed under the question.
      if (deckNow() !== before) return share(id, wanted);
    }

    const total = deck.slides.length;

    history.transact("Change Slides", () => {
      deck.writeSlides([{ id: node.slides, state: source }, ...plans]);
      history.announce(
        wanted && wanted.size < total
          ? `Now on ${onSlides(wanted.size)}.`
          : `Now on all ${onSlides(total)}.`,
      );
    });
  }

  // Puts it on these slides and no others.
  async function setSlides(id: string, wanted: string[]) {
    const node = deck.getNodeAsTree(id);

    if (!node || !wanted.length) return;

    const here = node.slides;

    if (!isSharedTop(node)) await share(id, new Set([here, ...wanted]));

    const now = deck.getNodeAsTree(id);

    if (!now || !isSharedTop(now)) return;
    if (wanted.length === 1 && wanted[0] === here) return unshare(id);

    const on = slidesOf(now);
    const added = wanted.filter((s) => !on.includes(s));
    const removed = on.filter((s) => !wanted.includes(s));

    if (added.length) show(now.reference!, added);
    if (removed.length) hide(now.reference!, removed);
  }

  function unshare(id: string) {
    const node = deck.getNodeAsTree(id);
    const was = node && history.readSlide(node.slides);

    if (!node?.reference || !was || !sideOf(node) || loading([node])) return;

    const gone = new Set([node.reference]);

    history.transact("Keep on This Slide Only", () => {
      deck.writeSlides([
        {
          id: node.slides,
          state: unlinkSubtree(markShared(was, id, undefined), id),
        },
        ...others().flatMap(({ id, state }) => {
          const next = dropShared(state, gone);

          return next === state ? [] : [{ id, state: next }];
        }),
      ]);
      announceOnly();
    });
  }

  // Gives every copy a new reference. Returns why it can't.
  function rename(node: Tree, reference: string) {
    if (!deck.allSlidesLoaded) return DECK_LOADING;
    if ([...deck.nodeIndex.values()].some((n) => n.reference === reference))
      return `Another node is already linked as “${reference}”.`;

    const copies = [node, ...deck.peersOf(node.id).map((peer) => peer.node)];

    history.transact("Rename Reference", () => {
      for (const { id } of copies) deck.updateNode(id, { reference });
    });
  }

  // After a drag in the hierarchy. Shared nodes sit behind or in front of all
  // the slide's own, so where one lands picks its side.
  function dropped(id: string) {
    const siblings = deck.currentTree?.children ?? [];
    const at = siblings.findIndex((n) => n.id === id);
    const node = siblings[at];
    const own = (n: Tree) => !sideOf(n);

    if (!node || own(node) || !deck.allSlidesLoaded) return deck.reorderNodes();

    const beside = siblings[at - 1] ?? siblings[at + 1];
    const side = siblings.slice(0, at).some(own)
      ? "front"
      : siblings.slice(at).some(own)
        ? "back"
        : beside && sideOf(beside);

    history.transact("Reorder", () => {
      if (side) setSide(node, side);

      deck.reorderNodes();
    });
  }

  function setSide(node: Tree, side: SharedSide) {
    const base = deck.getComponent(node.id, "core.base");

    if (base && sideOf(node) !== side)
      deck.updateStored(withData(base, { shared: side }));
  }

  // Its copies would be refused by the server, so it stays as it is.
  const holdsLocked = (node: Tree) =>
    flattenTree(node).some((n) =>
      [n, ...deck.componentsOf(n.id)].some((c) => !isTypeUnlocked(c.type)),
    );

  function fixed(node: Tree) {
    if (!holdsLocked(node)) return loading([node]);

    offerPro();

    return true;
  }

  function hide(reference: string, slides: string[]) {
    const entry = list.value.find((e) => e.reference === reference);
    const from = entry?.slides.filter((id) => slides.includes(id)) ?? [];

    if (!entry || !from.length || from.length === entry.slides.length) return;
    if (fixed(entry.node)) return;

    history.transact("Hide", () => {
      deck.writeSlides(
        from.map((id) => ({
          id,
          state: dropShared(history.readSlide(id)!, new Set([reference])),
        })),
      );
    });
  }

  function show(reference: string, slides: string[]) {
    const entry = list.value.find((e) => e.reference === reference);

    if (!entry || fixed(entry.node)) return;

    const order = deck.slides.map((s) => s.id);
    const nearest = (id: string) => {
      const at = order.indexOf(id);
      const holds = (s: string) => entry.slides.includes(s);

      return (
        order.slice(0, at).findLast(holds) ?? order.slice(at + 1).find(holds)
      );
    };

    history.transact("Show", () => {
      deck.writeSlides(
        slides.flatMap((id) => {
          const from = !entry.slides.includes(id) && nearest(id);
          const source = from && history.readSlide(from);
          const was = history.readSlide(id);

          if (!source || !was) return [];

          const state = addShared(source, was, id, new Set([reference]));

          return [{ id, state }];
        }),
      );
    });
  }

  function copiesFrom(from: string, slide: string) {
    const state = history.readSlide(from);

    if (!state) return;

    const allowed = sharedWithout(state, (type) => !isTypeUnlocked(type));

    return copyShared(state, slide, allowed);
  }

  // Part of adding the slide, not an edit of its own.
  function carry(from: string, slide: string, copies: SlideState) {
    const source = history.readSlide(from);
    const state = history.readSlide(slide);

    if (!source || !state || sharedTops(state).length) return;

    history.untracked(() =>
      deck.writeSlides([
        {
          id: slide,
          state: matchShared(source, {
            nodes: [...state.nodes, ...copies.nodes],
            components: [...state.components, ...copies.components],
          }),
        },
      ]),
    );
  }

  // A slide copied a while ago gets the shared nodes as they are now.
  function refreshed(state: SlideState) {
    const sources = new Set(list.value.map((e) => e.node.slides));

    return [...sources].reduce((out, id) => {
      const source = history.readSlide(id);

      return source ? matchShared(source, out) : out;
    }, state);
  }

  return {
    list,
    hidden,
    entryOf,
    slidesOf,
    isShared,
    isSharedTop,
    sideOf,
    topsOf,
    loading,
    settle,
    holdsLocked,
    share,
    unshare,
    setSlides,
    rename,
    dropped,
    setSide,
    placed,
    withContent,
    jumps,
    makeGlide,
    hide,
    show,
    copiesFrom,
    carry,
    refreshed,
  };
});
