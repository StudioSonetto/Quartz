export interface SharedEntry {
  reference: string;
  // The copy on this slide, or on the nearest one that has it.
  node: Tree;
  here: boolean;
  side: SharedSide;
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

const LOADING = "Still loading the deck — try again in a moment.";

const onSlides = (count: number) =>
  count === 1 ? "1 slide" : `${count} slides`;

// Shared nodes are linked copies, one at the top level of each slide that
// shows them. This keeps the copies alike.
export const useSharedStore = defineStore("shared", () => {
  const deck = useDeckStore();
  const history = useHistoryStore();
  const atelier = useAtelierStore();

  const sideOf = (node: Tree) => {
    const rows = toRaw(deck.components.get(node.slides)) ?? [];

    return sharedSide(
      rows.find((c) => c.node === node.id && c.type === "core.base")?.data,
    );
  };

  const topOf = (node: Tree) =>
    [...ancestors(node)].find((n) => n.parent?.path === ROOT_PATH);

  function isShared(node: Tree) {
    const top = topOf(node);

    return !!top && !!sideOf(top);
  }

  const topsOf = (nodes: Tree[]) =>
    nodes.flatMap((n) =>
      n.reference && n.parent?.path === ROOT_PATH && sideOf(n)
        ? [n.reference]
        : [],
    );

  function loading(nodes: Tree[]) {
    if (deck.allSlidesLoaded) return false;
    // The drag library may have moved a shared node into a group already.
    if (!nodes.some((n) => isShared(n) || sideOf(n))) return false;

    atelier.showNotice(LOADING);

    return true;
  }

  const currentId = () => deck.currentSlides?.id;

  const others = () =>
    deck.slides.flatMap(({ id }) => {
      const state = id === currentId() ? null : history.readSlide(id);

      return state ? [{ id, state }] : [];
    });

  const list = computed<SharedEntry[]>(() => {
    const at = deck.currentSlidesIndex;
    const found = new Map<string, SharedEntry & { away: number }>();

    deck.slides.forEach(({ id }, index) => {
      for (const node of deck.trees.get(id)?.children ?? []) {
        const side = node.reference && sideOf(node);

        if (!side) continue;

        const entry = found.get(node.reference!);
        // Slides before this one win a tie.
        const away = Math.abs(index - at) + (index > at ? 0.5 : 0);

        found.set(node.reference!, {
          reference: node.reference!,
          side,
          slides: [...(entry?.slides ?? []), id],
          here: !!entry?.here || index === at,
          ...(entry && entry.away <= away
            ? { node: entry.node, away: entry.away }
            : { node, away }),
        });
      }
    });

    return [...found.values()];
  });

  const entryOf = (node: Tree) =>
    list.value.find((e) => e.reference === topOf(node)?.reference);

  // Runs after every change to which nodes the current slide has. `gone` are
  // shared nodes just deleted from it.
  function settle(gone: string[] = []) {
    const slide = currentId();
    const was = slide && history.readSlide(slide);

    if (!was) return;

    const marked = was.components.some(
      (c) => c.type === "core.base" && sharedSide(c.data),
    );

    if (!marked && !gone.length && !list.value.length) return;

    const { now, unshared, changed } = settleSlides(was, others(), gone);

    if (now !== was) deck.writeSlide(slide, now);

    const known = new Set(was.nodes.map((n) => n.reference));

    if (fresh.edit !== history.edit())
      fresh = { edit: history.edit(), references: new Set() };

    for (const { reference } of now.nodes)
      if (reference && !known.has(reference)) fresh.references.add(reference);

    for (const { id, state } of changed) deck.writeSlide(id, state);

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
  let spreading = false;

  function placed(component: ComponentModel, node: Tree) {
    if (spreading || !node.reference || !isShared(node)) return;

    if (fresh.edit === history.edit() && fresh.references.has(node.reference))
      return spreadPose(component);

    if (quiet || told === deck.openedDeck) return;

    told = deck.openedDeck;
    atelier.showNotice("Moved on this slide only.", {
      label: "Apply to all",
      run: () => applyPose(node.id, component.type),
    });
  }

  function spreadPose({ node, type, data }: ComponentModel) {
    spreading = true;

    try {
      for (const peer of deck.peersOf(node))
        deck.updateStored({
          node: peer.node.id,
          type,
          data: JSON.parse(JSON.stringify(data)),
        } as ComponentModel);
    } finally {
      spreading = false;
    }
  }

  // A size that belongs to shared content, such as a path's, is shared too.
  function withContent({ node, type }: ComponentModel, write: () => void) {
    const stored = () =>
      deck.getComponent(node, type)?.data as Record<string, any> | undefined;
    const before = stored();

    quiet = true;

    try {
      write();
    } finally {
      quiet = false;
    }

    const after = stored();
    const tree = deck.getNodeAsTree(node);

    if (!componentData(type)?.pose || !before || !after || before === after)
      return;
    if (!tree || !isShared(tree)) return;

    const changed = Object.keys(after).filter(
      (key) => key !== "position" && !deepEqual(before[key], after[key]),
    );

    if (!changed.length || changed.includes(BIND_KEY)) return;

    spreading = true;

    try {
      for (const { node: peer } of deck.peersOf(node)) {
        const own = deck.getComponent(peer.id, type);

        if (own)
          deck.updateStored(
            withData(
              own,
              Object.fromEntries(
                changed.map((key) => [key, structuredClone(toRaw(after[key]))]),
              ),
            ) as ComponentModel,
          );
      }
    } finally {
      spreading = false;
    }
  }

  function applyPose(id: string, type: ComponentType) {
    const component = deck.getComponent(id, type);

    if (!component || !deck.allSlidesLoaded)
      return void (component && atelier.showNotice(LOADING));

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
    const last = deck.slides[deck.currentSlidesIndex - 1]?.id ?? "";
    const tree = deck.trees.get(last);
    const twin =
      tree && flattenTree(tree).find((n) => linkKey(n) === linkKey(node));

    if (!root || !twin) return false;

    const before = toRaw(deck.components.get(last))?.find(
      (c) => c.node === twin.id && c.type === type,
    );

    const { kind } = deck.getComponent(root.id, "core.transition")?.data ?? {};

    return (
      kind !== "magic" &&
      !deepEqual(deck.getComponent(node.id, type)?.data, before?.data)
    );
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
    if (!deck.allSlidesLoaded) return LOADING;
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

  async function share(id: string): Promise<boolean> {
    const node = deck.getNodeAsTree(id);
    const was = node && history.readSlide(node.slides);

    if (!node || !was || node.slides !== currentId()) return false;
    if (node.parent?.path === ROOT_PATH && sideOf(node)) return true;

    if (holdsLocked(node)) {
      offerPro();

      return false;
    }

    const reason = refusal(node);

    if (reason) {
      atelier.showNotice(reason);

      return false;
    }

    const nested = isShared(node);
    const reference = (!nested && node.reference) || crypto.randomUUID();
    const backmost =
      node.parent?.path === ROOT_PATH && node.parent.children[0] === node;
    const side: SharedSide = backmost ? "back" : "front";
    const path = childPath(ROOT_PATH, id);
    const transform = boxOnSlide(node);
    const moved = markShared(
      {
        nodes: was.nodes.map((n) =>
          isSelfOrDescendantPath(n.path, node.path)
            ? {
                ...n,
                path: path + n.path.slice(node.path.length),
                ...(nested && { reference: null, unsynced: null }),
                ...(n.id === id && {
                  reference,
                  sort_order: backmost ? -1 : was.nodes.length,
                }),
              }
            : n,
        ),
        components: was.components.map((c) =>
          c.node === id && c.type === "core.transform" && transform
            ? { ...c, data: transform }
            : c,
        ),
      },
      id,
      side,
    );
    const rest = others().map(({ id, state }) => {
      const twin = state.nodes.find(
        (n) => n.reference === reference && n.type === node.type,
      );

      return {
        id,
        twin: !!twin,
        state: twin ? markShared(state, twin.id, side) : state,
      };
    });
    const taken = new Set(rest.flatMap(({ state }) => looseReferences(state)));
    const source = settleSource(moved, taken);
    const plans = rest.map(({ id, twin, state }) => {
      const next = addShared(source, state, id, new Set([reference]));
      const { deletes, components, componentDeletes } = diffSlideState(
        state,
        next,
      );

      return {
        id,
        next,
        replaces:
          twin &&
          !!(deletes.length + components.length + componentDeletes.length),
      };
    });
    const replaced = plans.filter((p) => p.replaces).length;

    const apply = () =>
      history.transact("Share on Every Slide", () => {
        deck.writeSlide(node.slides, source);

        for (const plan of plans) deck.writeSlide(plan.id, plan.next);

        history.announce(`Now on all ${onSlides(deck.slides.length)}.`);
      });

    if (replaced) {
      const deckNow = () =>
        JSON.stringify([history.readSlide(node.slides), others()]);
      const before = deckNow();

      if (!(await askReplace(replaced))) return false;
      // The deck may have changed under the question.
      if (deckNow() !== before) return share(id);
    }

    apply();

    return true;
  }

  function unshare(id: string) {
    const node = deck.getNodeAsTree(id);
    const was = node && history.readSlide(node.slides);

    if (!node?.reference || !was || !sideOf(node) || loading([node])) return;

    const gone = new Set([node.reference]);

    history.transact("Move to This Slide", () => {
      for (const { id, state } of others()) {
        const next = dropShared(state, gone);

        if (next !== state) deck.writeSlide(id, next);
      }

      deck.writeSlide(
        node.slides,
        unlinkSubtree(markShared(was, id, undefined), id),
      );
      announceOnly();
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
      for (const id of from)
        deck.writeSlide(
          id,
          dropShared(history.readSlide(id)!, new Set([reference])),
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
      for (const id of slides) {
        const from = !entry.slides.includes(id) && nearest(id);
        const source = from && history.readSlide(from);
        const state = history.readSlide(id);

        if (source && state)
          deck.writeSlide(
            id,
            addShared(source, state, id, new Set([reference])),
          );
      }
    });
  }

  function copiesFrom(from: string, slide: string) {
    const state = history.readSlide(from);

    if (!state) return;

    const locked = [...state.nodes, ...state.components]
      .map(({ type }) => type)
      .filter((type) => !isTypeUnlocked(type));

    return copyShared(state, slide, sharedWithout(state, locked));
  }

  // Part of adding the slide, not an edit of its own.
  function carry(from: string, slide: string, copies: SlideState) {
    const source = history.readSlide(from);
    const state = history.readSlide(slide);

    if (!source || !state || sharedTops(state).length) return;

    history.untracked(() =>
      deck.writeSlide(
        slide,
        matchShared(source, {
          nodes: [...state.nodes, ...copies.nodes],
          components: [...state.components, ...copies.components],
        }),
      ),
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
    entryOf,
    isShared,
    sideOf,
    topsOf,
    loading,
    settle,
    holdsLocked,
    share,
    unshare,
    setSide,
    placed,
    withContent,
    applyPose,
    jumps,
    makeGlide,
    hide,
    show,
    copiesFrom,
    carry,
    refreshed,
  };
});
