export const useClipboardStore = defineStore("clipboard", () => {
  const deck = useDeckStore();
  const sync = useDeckSync();
  const history = useHistoryStore();

  interface ClipboardEntry {
    nodes: NodeModel[];
    components: ComponentModel[];
    rootId: string;
    // Came out of a shared node, so a copy of it stands alone.
    shared: boolean;
  }
  const nodeClipboard = shallowRef<ClipboardEntry[] | null>(null);
  const clipboardToken = ref<string | null>(null);

  const pasteSlots = new Map<string, number>();
  let cutPending = false;

  const CLONE_OFFSET = { x: 24, y: 24 };

  const ownCopy = <T extends SlideState & { rootId: string }>(copy: T): T => ({
    ...copy,
    ...markShared(copy, copy.rootId, undefined),
    nodes: copy.nodes.map((n) => ({ ...n, reference: null, unsynced: null })),
  });

  function duplicateSelection() {
    const roots = deck.selectionRoots(deck.selectedNodes);

    if (!roots.length) return;

    const flat = stripTree(deck.currentFlat());
    const slideComps = toRaw(deck.currentComponents ?? []);
    const clones = roots.map((r) => {
      const clone = ownCopy(
        cloneSubtree(flat, slideComps, r.id, { offset: CLONE_OFFSET }),
      );

      return { ...withoutLockedTypes(clone), at: parentPath(r.path) };
    });

    deck.selectNodes(deck.insertClones(clones));
  }

  function copySelection(nodes: Tree[] = deck.selectedNodes) {
    const roots = deck.selectionRoots(nodes);

    if (!roots.length) return;

    const flat = stripTree(deck.currentFlat());
    const slideComps = toRaw(deck.currentComponents ?? []);

    pasteSlots.clear();
    cutPending = false;

    // A refused write (unfocused page, iframe policy) leaves no marker, and
    // paste then falls back to these held nodes.
    const token = `quartz-clipboard-${crypto.randomUUID()}`;
    const names = roots.map((r) => r.name).join("\n");

    clipboardToken.value = token;
    writeClipboardMarker(token, names).catch(() => {
      if (clipboardToken.value === token) clipboardToken.value = null;
    });

    nodeClipboard.value = roots.map((r) => {
      const sub = flat.filter((n) => isSelfOrDescendantPath(n.path, r.path));
      const subIds = new Set(sub.map((n) => n.id));
      const comps = slideComps.filter((c) => subIds.has(c.node));

      return {
        nodes: JSON.parse(JSON.stringify(sub)) as NodeModel[],
        components: JSON.parse(JSON.stringify(comps)) as ComponentModel[],
        rootId: r.id,
        shared: useSharedStore().isShared(r),
      };
    });
  }

  function cutSelection() {
    copySelection(deck.unlockedSelection);
    cutPending = true;
    deck.deleteSelectedNodes();
  }

  function paste() {
    if (!nodeClipboard.value?.length || !deck.currentSlides) return;

    const { id: slideId } = deck.currentSlides;
    const clones: Parameters<typeof deck.insertClones>[0] = [];
    const taken = new Set(deck.currentFlat().map((n) => n.reference));
    let linked = false;

    const destination = (type: NodeType) => {
      const parent = nearestAccepting(deck.soleSelected, type);

      if (parent) return parent.path;

      return canContain("core.group", type) ? ROOT_PATH : undefined;
    };

    const sameDeck = deck.slides.some(
      (s) => s.id === nodeClipboard.value![0]!.nodes[0]?.slides,
    );
    // Undoing the cut brings the original back, so this would be a copy.
    const moving =
      cutPending &&
      sameDeck &&
      !nodeClipboard.value.some((e) => deck.nodeIndex.has(e.rootId));

    for (const entry of nodeClipboard.value) {
      const source = entry.nodes.find((n) => n.id === entry.rootId);

      if (!source) continue;

      const destPath = destination(source.type);

      if (!destPath) continue;

      const wouldDuplicatePeer = entry.nodes.some(
        (n) => n.reference && taken.has(n.reference),
      );

      const sameSlide = source.slides === slideId;
      const detach = entry.shared || sameSlide || wouldDuplicatePeer;

      linked ||= !detach;

      const slotKey = `${entry.rootId}:${slideId}`;
      const steps = pasteSlots.get(slotKey) ?? (detach ? 1 : 0);
      pasteSlots.set(slotKey, steps + 1);

      const src = withoutLockedTypes(
        detach ? ownCopy(entry) : deck.withLivePeers(entry),
        moving ? entry : undefined,
      );

      const clone = cloneSubtree(src.nodes, src.components, entry.rootId, {
        offset: detach
          ? { x: CLONE_OFFSET.x * steps, y: CLONE_OFFSET.y * steps }
          : undefined,
      });

      for (const n of clone.nodes) taken.add(n.reference);

      clones.push({ ...clone, at: destPath });
    }

    if (clones.length) cutPending = false;

    deck.selectNodes(deck.insertClones(clones));

    // Otherwise the server's adoption overwrites an edit batched with it.
    if (linked) sync.flush();
  }

  type CopiedSlide = SlideState & { deck: string; assets: string[] };

  const slideClipboard = shallowRef<CopiedSlide | null>(null);

  async function copySlide(id: string) {
    const copied = await readSlide(id);

    if (copied) slideClipboard.value = copied;
  }

  async function readSlide(id: string): Promise<CopiedSlide | undefined> {
    const index = deck.slides.findIndex((s) => s.id === id);
    const deckId = deck.slides[index]?.deck;

    if (!deckId) return;

    if (!deck.trees.get(id)?.id) await deck.fetchAllNodes(index);

    const state = history.readSlide(id);

    if (!state) return;

    const { assets, fonts } = useAssetsStore();
    const families = new Set(fontsInComponents(state.components));
    const otherFonts = new Set(
      fonts.filter((f) => !families.has(f.family)).map((f) => f.name),
    );

    return {
      deck: deckId,
      ...state,
      assets: usedAssets(
        assets.map((a) => a.name),
        state.components,
      ).filter((name) => !otherFonts.has(name)),
    };
  }

  async function pasteSlide(afterIndex: number) {
    if (slideClipboard.value)
      await insertSlide(slideClipboard.value, afterIndex, "Paste Slide");
  }

  async function duplicateSlide(id: string) {
    const copied = await readSlide(id);
    const index = deck.slides.findIndex((s) => s.id === id);

    if (copied && index !== -1)
      await insertSlide(copied, index, "Duplicate Slide");
  }

  async function insertSlide(
    copied: CopiedSlide,
    afterIndex: number,
    label: string,
  ) {
    const deckId = deck.slides[0]?.deck;
    const root = copied.nodes.find((n) => n.path === ROOT_PATH);

    if (!deckId || !root) return;

    const record = history.pushLater();
    const id = crypto.randomUUID();
    const from = deck.currentSlideId;

    const renamed = await useAssetsStore().copyAssets(
      copied.deck,
      deckId,
      copied.assets,
    );

    const clone = cloneSubtree(copied.nodes, copied.components, root.id, {
      newSlides: id,
    });

    // Roots are linked deck-wide, so the source's background would
    // overwrite the target deck's.
    const { nodes, components } = withoutLockedTypes(
      deck.withLivePeers({
        ...clone,
        components: clone.components.map((c) => ({
          ...c,
          data: JSON.parse(JSON.stringify(c.data), (_, v) =>
            typeof v === "string" ? (renamed.get(v) ?? v) : v,
          ),
        })),
      }),
    );

    const fresh = useSharedStore().refreshed({ nodes, components });
    const order = deck.slides.map((s) => s.id);

    order.splice(afterIndex + 1, 0, id);

    const snapshot = { deck: deckId, order, ...fresh };

    ensureFonts(fontsInComponents(components));

    await deck.restoreSlide(id, snapshot);

    record({
      label,
      undo: async () => {
        if (deck.slides.some((s) => s.id === from)) deck.currentSlideId = from;

        if (!(await deck.deleteSlides(id)))
          throw new Error(`${label} undo did not remove the slide`);
      },
      redo: () => deck.restoreSlide(id, snapshot),
    });
  }

  return {
    nodeClipboard,
    clipboardToken,
    slideClipboard,
    duplicateSelection,
    copySelection,
    cutSelection,
    paste,
    copySlide,
    pasteSlide,
    duplicateSlide,
  };
});
