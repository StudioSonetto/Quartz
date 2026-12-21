export const useClipboardStore = defineStore("clipboard", () => {
  const deck = useDeckStore();
  const sync = useDeckSync();
  const history = useHistoryStore();

  interface ClipboardEntry {
    nodes: NodeModel[];
    components: ComponentModel[];
    rootId: string;
  }
  const nodeClipboard = shallowRef<ClipboardEntry[] | null>(null);
  const clipboardToken = ref<string | null>(null);

  const pasteSlots = new Map<string, number>();
  let cutPending = false;

  const CLONE_OFFSET = { x: 24, y: 24 };

  function duplicateSelection() {
    const roots = deck.selectionRoots(deck.selectedNodes);

    if (!roots.length) return;

    const flat = stripTree(deck.currentFlat());
    const slideComps = deck.currentComponents ?? [];
    const newIds: string[] = [];

    for (const r of roots) {
      const clone = withoutLockedModules(
        cloneSubtree(flat, slideComps, r.id, { offset: CLONE_OFFSET }),
      );

      for (const n of clone.nodes) n.reference = null;

      const id = deck.insertClone(clone, parentPath(r.path));

      if (id) newIds.push(id);
    }

    deck.selectNodes(newIds);
  }

  function copySelection(nodes: Tree[] = deck.selectedNodes) {
    const roots = deck.selectionRoots(nodes);

    if (!roots.length) return;

    const flat = stripTree(deck.currentFlat());
    const slideComps = deck.currentComponents ?? [];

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

    const newIds: string[] = [];
    let linked = false;

    const destination = (type: NodeType) => {
      const parent = nearestAccepting(deck.soleSelected, type);

      if (parent) return parent.path;

      return canContain("core.group", type) ? ROOT_PATH : undefined;
    };

    const sameDeck = deck.slides.some(
      (s) => s.id === nodeClipboard.value![0]!.nodes[0]?.slides,
    );
    const strip =
      cutPending && sameDeck ? <T>(e: T) => e : withoutLockedModules;

    for (const entry of nodeClipboard.value) {
      const source = entry.nodes.find((n) => n.id === entry.rootId);

      if (!source) continue;

      const destPath = destination(source.type);

      if (!destPath) continue;

      const destKeys = new Set(
        deck
          .currentFlat()
          .map((n) => n.reference)
          .filter((r): r is string => !!r),
      );
      const wouldDuplicatePeer = entry.nodes.some(
        (n) => n.reference && destKeys.has(n.reference),
      );

      const sameSlide = source.slides === deck.currentSlides.id;
      const detach = sameSlide || wouldDuplicatePeer;

      linked ||= !detach;

      const slotKey = `${entry.rootId}:${deck.currentSlides.id}`;
      const steps = pasteSlots.get(slotKey) ?? (detach ? 1 : 0);
      pasteSlots.set(slotKey, steps + 1);

      const src = detach ? entry : deck.withLivePeers(entry);

      const clone = strip(
        cloneSubtree(src.nodes, src.components, entry.rootId, {
          offset: detach
            ? { x: CLONE_OFFSET.x * steps, y: CLONE_OFFSET.y * steps }
            : undefined,
        }),
      );

      if (detach) for (const n of clone.nodes) n.reference = null;

      const id = deck.insertClone(clone, destPath);

      if (id) newIds.push(id);
    }

    cutPending = false;

    deck.selectNodes(newIds);

    // Otherwise the server's adoption overwrites an edit batched with it.
    if (linked) sync.flush();
  }

  const slideClipboard = shallowRef<
    (SlideState & { deck: string; assets: string[] }) | null
  >(null);

  async function copySlide(id: string) {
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

    slideClipboard.value = {
      deck: deckId,
      ...state,
      assets: usedAssets(
        assets.map((a) => a.name),
        state.components,
      ).filter((name) => !otherFonts.has(name)),
    };
  }

  async function pasteSlide(afterIndex: number) {
    const copied = slideClipboard.value;
    const deckId = deck.slides[0]?.deck;
    const root = copied?.nodes.find((n) => n.path === ROOT_PATH);

    if (!copied || !deckId || !root) return;

    const record = history.pushLater();
    const id = crypto.randomUUID();

    const renamed = await useAssetsStore().copyAssets(
      copied.deck,
      deckId,
      copied.assets,
    );

    const clone = withoutLockedModules(
      cloneSubtree(copied.nodes, copied.components, root.id, {
        newSlides: id,
      }),
    );

    // Roots are linked deck-wide, so the source's background would
    // overwrite the target deck's.
    const { nodes, components } = deck.withLivePeers({
      ...clone,
      components: clone.components.map((c) => ({
        ...c,
        data: JSON.parse(JSON.stringify(c.data), (_, v) =>
          typeof v === "string" ? (renamed.get(v) ?? v) : v,
        ),
      })),
    });

    const order = deck.slides.map((s) => s.id);

    order.splice(afterIndex + 1, 0, id);

    const snapshot = { deck: deckId, order, nodes, components };

    ensureFonts(fontsInComponents(components));

    await deck.restoreSlide(id, snapshot);

    record({
      label: "Paste Slide",
      undo: async () => {
        if (!(await deck.deleteSlides(id)))
          throw new Error("Paste Slide undo did not remove the slide");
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
  };
});
