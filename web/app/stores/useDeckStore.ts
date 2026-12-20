import type { FetchError } from "ofetch";

// Too big but don't know really how to split it up cleanly lmao.

const TODAY = new Date().toISOString().slice(0, 10);

export const useDeckStore = defineStore("deck", () => {
  const apiFetch = useRequestFetch();
  const sync = useDeckSync();
  const history = useHistoryStore();

  const slides = ref<SlidesModel[]>([]);

  const deckTitle = ref("");
  const isDeckPublic = ref(false);
  const visitor = ref(false);
  const openedDeck = ref<string | null>(null);

  const currentSlideId = ref<string | null>(null);

  const currentSlides = computed(
    () =>
      slides.value.find((s) => s.id === currentSlideId.value) ??
      slides.value[0],
  );

  const currentSlidesIndex = computed<number>({
    get: () => {
      const i = slides.value.findIndex((s) => s.id === currentSlideId.value);
      return i === -1 ? 0 : i;
    },
    set: (i) => goToSlide(i),
  });

  const trees = ref<Map<string, Tree>>(new Map());
  const components = ref<Map<string, ComponentModel[]>>(new Map());

  function setSlideNodes(slideId: string, models: NodeModel[]) {
    history.capture(slideId);
    trees.value.set(slideId, buildTree(models));
  }

  function setSlideComponents(slideId: string, list: ComponentModel[]) {
    history.capture(slideId);
    components.value.set(slideId, list);
    animationVersion.value++;
  }

  function forgetSlide(id: string) {
    const tree = trees.value.get(id);

    if (tree?.id) for (const node of flattenTree(tree)) releaseNode(node);

    trees.value.delete(id);
    components.value.delete(id);
    slidesInLoading.value.delete(id);
  }

  function releaseNode(node: { id: string; type: NodeType }) {
    getNodeType(node.type)?.onDelete?.(node.id);
  }

  function cutSubtrees<T extends NodeModel>(
    flat: T[],
    list: ComponentModel[],
    roots: { path: string }[],
  ) {
    const removed = flat.filter((n) =>
      roots.some((r) => isSelfOrDescendantPath(n.path, r.path)),
    );
    const ids = new Set(removed.map((n) => n.id));

    for (const n of removed) {
      sync.dropNode(n.id);
      releaseNode(n);
    }

    return {
      ids,
      nodes: flat.filter((n) => !ids.has(n.id)),
      components: list.filter((c) => !ids.has(c.node)),
    };
  }

  const treeAt = (i: number) => {
    const id = slides.value[i]?.id;
    return id ? trees.value.get(id) : undefined;
  };
  const componentsAt = (i: number) => {
    const id = slides.value[i]?.id;
    return id ? components.value.get(id) : undefined;
  };
  const componentAt = (slideIndex: number, node: string, type: string) =>
    componentsAt(slideIndex)?.find((c) => c.node === node && c.type === type);

  const currentTree = computed(() => treeAt(currentSlidesIndex.value));
  const currentComponents = computed(() =>
    componentsAt(currentSlidesIndex.value),
  );

  const slideOfNode = computed(() => {
    const index = new Map<string, string>();

    for (const [slideId, tree] of trees.value) {
      if (tree?.id)
        for (const node of flattenTree(tree)) index.set(node.id, slideId);
    }

    return index;
  });

  const componentIndex = computed(() => {
    const index = new Map<string, ComponentModel>();

    for (const component of currentComponents.value ?? []) {
      const key = componentKey(component.node, component.type);

      if (!index.has(key)) index.set(key, component);
    }

    return index;
  });

  const animationVersion = ref(0);
  const baseVersion = ref(0);

  const animatedComponents = computed(() => {
    animationVersion.value;

    // Keyless ones count too: without the dopesheet there is no way off t=0.
    return toRaw(currentComponents.value ?? []).filter(
      (component) => component.type === "core.animation",
    );
  });

  const baseData = computed(() => {
    animationVersion.value;
    baseVersion.value;

    return new Map(
      toRaw(currentComponents.value ?? [])
        .filter((component) => component.type === "core.base")
        .map((component) => [component.node, component.data]),
    );
  });

  const slideDuration = computed(() =>
    animatedComponents.value.reduce(
      (longest, component) =>
        Math.max(longest, animationDuration(component.data)),
      0,
    ),
  );

  const spanOf = (component?: ComponentModel) =>
    component && getComponentType(component.type)?.clock?.(component.data);

  // Opacity drags on media must not rebuild the slide clock every frame.
  function movesClock(before?: ComponentModel, after?: ComponentModel) {
    if ((before ?? after)?.type === "core.animation") return true;

    const a = spanOf(before);
    const b = spanOf(after);

    return a?.end !== b?.end || a?.loops !== b?.loops;
  }

  function trackChange(before?: ComponentModel, after?: ComponentModel) {
    if ((before ?? after)?.type === "core.base") baseVersion.value++;
    else if (movesClock(before, after)) animationVersion.value++;
  }

  const clockSpans = computed(() => {
    animationVersion.value;

    return toRaw(currentComponents.value ?? []).flatMap((component) => {
      const span = getComponentType(component.type)?.clock?.(component.data);

      return span ? [{ ...span, node: component.node }] : [];
    });
  });

  watch(
    [
      () =>
        Math.max(slideDuration.value, ...clockSpans.value.map((s) => s.end)),
      () => animatedComponents.value.length > 0 || clockSpans.value.length > 0,
      () =>
        animatedComponents.value.some(
          (component) => component.data.loop && keyRange(component.data),
        ) || clockSpans.value.some((s) => s.loops),
    ],
    ([ms, armed, loops]) =>
      usePlayhead().setLength(ms as number, armed as boolean, loops as boolean),
    { immediate: true, flush: "sync" },
  );

  const variablesByNode = computed(() => {
    const map = new Map<string, VariableDef[]>();

    for (const component of currentComponents.value ?? []) {
      if (component.type !== "core.base") continue;

      const list = component.data?.variables;

      if (Array.isArray(list) && list.length) map.set(component.node, list);
    }

    return map;
  });

  const builtins = computed<Record<BuiltinName, Value>>(() => ({
    "slides.index": currentSlidesIndex.value,
    "slides.count": slides.value.length,
    "deck.title": deckTitle.value,
    date: TODAY,
  }));

  const selectedNodeIds = ref<string[]>([]);

  const anchorId = ref<string | null>(null);

  interface ClipboardEntry {
    nodes: NodeModel[];
    components: ComponentModel[];
    rootId: string;
  }
  const clipboard = ref<ClipboardEntry[] | null>(null);
  const clipboardToken = ref<string | null>(null);

  const pasteSlots = new Map<string, number>();
  let cutPending = false;

  const selectedIdSet = computed(() => new Set(selectedNodeIds.value));

  function isSelected(id: string): boolean {
    return selectedIdSet.value.has(id);
  }

  const selectedNodes = computed<Tree[]>(() => {
    const tree = currentTree.value;

    if (!tree) return [];

    const byId = new Map(flattenTree(tree).map((n) => [n.id, n]));

    return selectedNodeIds.value
      .map((id) => byId.get(id))
      .filter((n): n is Tree => n !== undefined);
  });

  const unlockedSelection = computed<Tree[]>(() =>
    unlockedOnly(selectedNodes.value),
  );

  const soleSelected = computed<Tree | null>(() => {
    if (selectedNodeIds.value.length !== 1) return null;

    const tree = currentTree.value;

    return tree
      ? (flattenTree(tree).find((n) => n.id === selectedNodeIds.value[0]) ??
          null)
      : null;
  });

  const slidesInLoading = ref<Set<string>>(new Set());

  const allSlidesLoaded = computed(() =>
    slides.value.every((s) => !!trees.value.get(s.id)?.id),
  );

  watch(
    () => currentSlides.value?.id,
    async (id) => {
      if (
        !id ||
        visitor.value ||
        currentTree.value?.id ||
        slidesInLoading.value.has(id)
      )
        return;

      await Promise.all([
        fetchAllNodes(currentSlidesIndex.value),
        parallelLoad(),
      ]);
    },
    { immediate: true },
  );

  const slideEnterHooks = new Set<(tree: Tree) => void>();

  function onSlideEnter(hook: (tree: Tree) => void) {
    slideEnterHooks.add(hook);

    return () => slideEnterHooks.delete(hook);
  }

  type LeaveHook = () => Promise<unknown> | null | undefined;

  const slideLeaveHooks = new Set<LeaveHook>();

  function onSlideLeave(hook: LeaveHook) {
    slideLeaveHooks.add(hook);

    return () => slideLeaveHooks.delete(hook);
  }

  let entering = 0;
  let entered = Promise.resolve();

  const slideTransitions = ref(false);
  let arrived: Promise<unknown> = Promise.resolve();
  let navigating = 0;

  function goToSlide(index: number) {
    const target = slides.value[index];

    if (!target) return arrived;

    const turn = ++navigating;

    if (target.id === currentSlideId.value) return arrived;

    const held = [...slideLeaveHooks].flatMap((hook) => hook() ?? []);

    if (held.length)
      arrived = Promise.all(held).then(() => {
        if (turn === navigating) return showSlide(target.id, turn);
      });
    else showSlide(target.id, turn);

    return arrived;
  }

  function showSlide(id: string, turn: number): Promise<unknown> | undefined {
    const index = slides.value.findIndex((s) => s.id === id);

    if (index === -1) return;

    const next = treeAt(index);
    const plan =
      slideTransitions.value &&
      next?.id &&
      slidePlan(
        { tree: currentTree.value, components: currentComponents.value },
        { tree: next, components: componentsAt(index) },
      );
    const change = () => {
      if (turn === navigating) currentSlideId.value = id;
    };

    if (plan && "startViewTransition" in document)
      return (arrived = playSlideTransition(
        plan,
        index < currentSlidesIndex.value,
        change,
      ).catch((err) => {
        if (err?.name !== "AbortError") console.error(err);
        change();
      }));

    change();
  }

  function enterSlide() {
    const turn = ++entering;

    useAnimationState().reset();

    entered = (async () => {
      const tree = await until(currentTree).toMatch((t) => !!t?.id);

      await nextTick();
      await arrived;

      if (turn !== entering) return;

      for (const hook of [...slideEnterHooks]) {
        try {
          hook(tree!);
        } catch (err) {
          console.error(err);
        }
      }
    })();

    return entered;
  }

  const whenEntered = () => entered;

  watch(
    () => currentSlides.value?.id,
    (id) => {
      if (!id) return;

      if (!history.replaying) {
        selectedNodeIds.value = [];
        anchorId.value = null;
      }

      enterSlide();

      sync.flush();
    },
  );

  function currentFlat(): Tree[] {
    const tree = currentTree.value;
    return tree ? flattenTree(tree) : [];
  }

  // ---- Selectors used by the sync layer ----

  // `parallelLoad` resolves out of order, so mid-load these maps hold gaps.

  function getNodeById(id: string): NodeModel | undefined {
    for (const tree of trees.value.values()) {
      if (!tree?.id) continue;
      const found = flattenTree(tree).find((n) => n.id === id);
      if (found) {
        const { children, parent, ...node } = found;
        return node;
      }
    }
    return undefined;
  }

  function getComponent(
    node: string,
    type: string,
  ): ComponentModel | undefined {
    for (const slideComponents of components.value.values()) {
      if (!slideComponents) continue;
      const found = slideComponents.find(
        (c) => c.node === node && c.type === type,
      );
      if (found) return found;
    }
    return undefined;
  }

  type Located = { node: Tree; slideIndex: number };

  function locateNode(id: string): Located | null {
    const findIn = (i: number) => {
      const tree = treeAt(i);
      if (!tree?.id) return null;

      const found = flattenTree(tree).find((n) => n.id === id);
      return found ? { node: found, slideIndex: i } : null;
    };

    const current = findIn(currentSlidesIndex.value);
    if (current) return current;

    for (let i = 0; i < slides.value.length; i++) {
      if (i === currentSlidesIndex.value) continue;

      const found = findIn(i);
      if (found) return found;
    }
    return null;
  }

  function slideIndexOf(nodeId: string): number | null {
    return locateNode(nodeId)?.slideIndex ?? null;
  }

  function componentsOf(nodeId: string): ComponentModel[] {
    for (const slideComponents of components.value.values()) {
      if (!slideComponents) continue;
      const found = slideComponents.filter((c) => c.node === nodeId);
      if (found.length) return found;
    }
    return [];
  }

  function peersOf(
    id: string,
    channel: SyncChannel | null = null,
    located: Located | null = locateNode(id),
  ): Located[] {
    if (!located) return [];

    const { reference: key, type } = located.node;
    if (!key || (channel && !syncs(located.node, channel))) return [];

    const out: Located[] = [];
    slides.value.forEach((_, slideIndex) => {
      if (slideIndex === located.slideIndex) return;

      const tree = treeAt(slideIndex);
      if (!tree?.id) return;

      for (const n of flattenTree(tree)) {
        const linked = n.reference === key && n.type === type;

        if (linked && (!channel || syncs(n, channel)))
          out.push({ node: n, slideIndex });
      }
    });
    return out;
  }

  // ---- Deck / slide CRUD (thin API passthroughs) ----

  async function fetchAllDecks() {
    return apiFetch("/api/decks");
  }

  async function fetchDeck(id: string) {
    const deck = await apiFetch<DeckModel>(`/api/decks/${id}`);

    if (openedDeck.value !== id) return deck;

    visitor.value = false;

    deckTitle.value = deck?.title ?? "";
    isDeckPublic.value = deck?.is_public ?? false;

    return deck;
  }

  function deckLimitReached(err: FetchError) {
    if (err.statusCode !== 403) throw err;
    if (err.data?.data?.code === "storage-full")
      return useAssetsStore().storageFull();

    if (confirm("Basic includes 10 decks. Upgrade to Pro for unlimited?"))
      window.location.assign("/api/billing/checkout");
  }

  async function insertNewDeck() {
    const data = await apiFetch<{ id: string }>("/api/decks", {
      method: "POST",
    }).catch(deckLimitReached);

    if (!data) return;

    navigateTo(`/atelier/${data.id}`);
  }

  function fetchTemplates() {
    return apiFetch<{ id: string; title: string }[]>("/api/templates");
  }

  async function insertFromTemplate(id: string) {
    const root = document.documentElement.classList;

    root.add("copying-template");

    const data = await apiFetch<{ id: string }>(`/api/templates/${id}`, {
      method: "POST",
    })
      .catch((err: FetchError) => {
        if (err.statusCode !== 404) deckLimitReached(err);
      })
      .finally(() => root.remove("copying-template"));

    return data?.id;
  }

  async function updateDeckTitle(title: string) {
    const previous = deckTitle.value;

    if (previous === title) return;

    const id = useRoute().params.id?.toString() ?? "";
    const record = history.pushLater();

    await writeDeckTitle(id, title);

    record({
      label: "Rename Deck",
      mergeKey: "deck:title",
      undo: () => writeDeckTitle(id, previous),
      redo: () => writeDeckTitle(id, title),
    });
  }

  const patchDeck = (
    id: string,
    body: Partial<Pick<DeckModel, "title" | "is_public">>,
  ) => apiFetch(`/api/decks/${id}`, { method: "PATCH", body });

  async function writeDeckTitle(id: string, title: string) {
    await patchDeck(id, { title });

    deckTitle.value = title;
  }

  async function setDeckPublic(id: string, value: boolean) {
    await patchDeck(id, { is_public: value });

    isDeckPublic.value = value;
  }

  async function duplicateDeck(id: string) {
    await apiFetch(`/api/decks/${id}/copy`, { method: "POST" }).catch(
      deckLimitReached,
    );
    await refreshNuxtData("decks");
  }

  async function deleteDeck(id: string) {
    await apiFetch(`/api/decks/${id}`, { method: "DELETE" });
    await refreshNuxtData("decks");
  }

  async function fetchAllSlides(deck: string) {
    const data = await apiFetch<SlidesModel[]>("/api/slides", {
      query: { deck },
    });
    if (data && openedDeck.value === deck) setSlides(data);

    return data;
  }

  function setSlides(data: SlidesModel[], keepPending = true) {
    const live = new Set(data.map((s) => s.id));
    const pending = slides.value.filter(
      (s) => keepPending && pendingCreates.has(s.id) && !live.has(s.id),
    );

    slides.value = pending.length ? reindex([...data, ...pending]) : data;

    for (const s of pending) live.add(s.id);

    const known = [
      ...trees.value.keys(),
      ...components.value.keys(),
      ...slidesInLoading.value,
    ];

    for (const id of known) if (!live.has(id)) forgetSlide(id);
  }

  function clearDeck(id: string | null) {
    const atelier = useAtelierStore();

    openedDeck.value = id;
    visitor.value = false;
    setSlides([], false);
    converted = [];
    currentSlideId.value = null;
    selectedNodeIds.value = [];
    anchorId.value = null;
    deckTitle.value = "";
    isDeckPublic.value = false;
    atelier.setActiveTool("select");
    atelier.editingNodeId = null;
  }

  // The owner's copy, else the public one; resolves to whether it's the owner's.
  async function openDeck(id: string, pass?: string) {
    if (openedDeck.value !== id) clearDeck(id);

    try {
      await Promise.all([fetchDeck(id), fetchAllSlides(id)]);

      return true;
    } catch (err) {
      if (![401, 403, 404].includes((err as FetchError).statusCode ?? 0))
        throw err;

      await loadPublicDeck(id, pass);

      return false;
    }
  }

  async function fetchSlides(deck: string, index: number) {
    return apiFetch<SlidesModel>("/api/slides", { query: { deck, index } });
  }

  type CreatedSlide = SlidesModel & { root?: string };

  const pendingCreates = new Map<string, Promise<unknown>>();

  let createsDone: Promise<unknown> = Promise.resolve();

  const reindex = (list: SlidesModel[]) =>
    list.map((s, index) => ({ ...s, index }));

  function dropLocalSlide(id: string) {
    const index = slides.value.findIndex((s) => s.id === id);

    slides.value = reindex(slides.value.filter((s) => s.id !== id));

    if (currentSlideId.value === id)
      currentSlideId.value =
        slides.value[Math.min(index, slides.value.length - 1)]?.id ?? null;
  }

  async function createSlide(
    deck: string,
    id: string = crypto.randomUUID(),
    root: string = crypto.randomUUID(),
  ) {
    const added = !slides.value.some((s) => s.id === id);

    if (added)
      slides.value = [
        ...slides.value,
        { id, deck, index: slides.value.length },
      ];

    const created = createsDone.then(() => {
      const index = slides.value.findIndex((s) => s.id === id);

      return apiFetch<CreatedSlide>("/api/slides", {
        method: "POST",
        body: {
          deck,
          index: index === -1 ? slides.value.length : index,
          id,
          root,
        },
      });
    });

    pendingCreates.set(id, created);
    createsDone = created.catch(() => {});

    try {
      return await created;
    } catch (err) {
      if (added) dropLocalSlide(id);

      throw err;
    } finally {
      pendingCreates.delete(id);
    }
  }

  async function insertNewSlides(deck: string, id?: string, root?: string) {
    const record = history.pushLater();

    const slide = await createSlide(deck, id, root);

    record({
      label: "Add Slide",
      undo: async () => {
        if (slides.value.length <= 1)
          throw new HistoryUnreachable(
            "Add Slide undo cannot remove the only slide",
          );

        if (!(await deleteSlides(slide.id)))
          throw new Error("Add Slide undo did not remove the slide");
      },
      redo: async () => {
        if (!slide.root)
          throw new Error("Add Slide redo does not know the slide root");

        const again = await insertNewSlides(deck, slide.id, slide.root);

        if (again.root !== slide.root)
          throw new Error("Add Slide redo did not restore the slide root");

        await fetchAllNodes(slides.value.findIndex((s) => s.id === again.id));
      },
    });

    return slide;
  }

  async function deleteSlides(id: string): Promise<boolean> {
    const index = slides.value.findIndex((s) => s.id === id);

    if (index === -1) return true;

    if (slides.value.length <= 1) return false;

    const deck = slides.value[index]!.deck;
    const previousSlideId = currentSlideId.value;
    const record = history.pushLater();

    const recording = !history.replaying;

    if (recording && !trees.value.get(id)?.id)
      await fetchAllNodes(index).catch(() => {});

    const loaded = recording ? history.readSlide(id) : null;

    const snapshot: SlideSnapshot | null = loaded && {
      deck,
      order: slides.value.map((s) => s.id),
      ...loaded,
    };

    const tree = trees.value.get(id);

    if (tree?.id) for (const n of flattenTree(tree)) sync.dropNode(n.id);

    sync.dropSlide(id);
    forgetSlide(id);

    dropLocalSlide(id);

    try {
      if (pendingCreates.size) await createsDone;
      await apiFetch(`/api/slides/${id}`, { method: "DELETE" });

      if (snapshot)
        record({
          label: "Delete Slide",
          undo: () => restoreSlide(id, snapshot),
          redo: async () => {
            if (slides.value.length <= 1)
              throw new HistoryUnreachable(
                "Delete Slide redo cannot remove the only slide",
              );

            if (!(await deleteSlides(id)))
              throw new Error("Delete Slide redo did not remove the slide");
          },
        });

      return true;
    } catch {
      currentSlideId.value = previousSlideId;

      await fetchAllSlides(deck).catch(() => {});
      await parallelLoad().catch(() => {});

      return false;
    }
  }

  type SlideSnapshot = SlideState & { deck: string; order: string[] };

  async function restoreSlide(id: string, snap: SlideSnapshot) {
    const oldRoot = snap.nodes.find((n) => n.path === ROOT_PATH);

    if (!oldRoot) throw new Error("The snapshot has no root node");

    const slide = await createSlide(snap.deck, id, oldRoot.id);

    if (slide.root !== oldRoot.id)
      throw new Error("Restored slide did not keep its root");

    history.applySlides(new Map([[id, snap]]));

    await sync.flush();
    await applySlideOrder(snap.order);

    currentSlideId.value = id;
  }

  const slideClipboard = ref<
    (SlideState & { deck: string; assets: string[] }) | null
  >(null);

  async function copySlide(id: string) {
    const index = slides.value.findIndex((s) => s.id === id);
    const deck = slides.value[index]?.deck;

    if (!deck) return;

    if (!trees.value.get(id)?.id) await fetchAllNodes(index);

    const state = history.readSlide(id);

    if (!state) return;

    const { assets, fonts } = useAssetsStore();
    const families = new Set(fontsInComponents(state.components));
    const otherFonts = new Set(
      fonts.filter((f) => !families.has(f.family)).map((f) => f.name),
    );

    slideClipboard.value = {
      deck,
      ...state,
      assets: usedAssets(
        assets.map((a) => a.name),
        state.components,
      ).filter((name) => !otherFonts.has(name)),
    };
  }

  async function pasteSlide(afterIndex: number) {
    const copied = slideClipboard.value;
    const deck = slides.value[0]?.deck;
    const root = copied?.nodes.find((n) => n.path === ROOT_PATH);

    if (!copied || !deck || !root) return;

    const record = history.pushLater();
    const id = crypto.randomUUID();

    const renamed = await useAssetsStore().copyAssets(
      copied.deck,
      deck,
      copied.assets,
    );

    const clone = withoutLockedModules(
      cloneSubtree(copied.nodes, copied.components, root.id, {
        newSlides: id,
      }),
    );

    // Roots are linked deck-wide; the source background would overwrite the target deck's.
    const { nodes, components } = withLivePeers({
      ...clone,
      components: clone.components.map((c) => ({
        ...c,
        data: JSON.parse(JSON.stringify(c.data), (_, v) =>
          typeof v === "string" ? (renamed.get(v) ?? v) : v,
        ),
      })),
    });

    const order = slides.value.map((s) => s.id);

    order.splice(afterIndex + 1, 0, id);

    const snapshot: SlideSnapshot = { deck, order, nodes, components };

    ensureFonts(fontsInComponents(components));

    await restoreSlide(id, snapshot);

    record({
      label: "Paste Slide",
      undo: async () => {
        if (!(await deleteSlides(id)))
          throw new Error("Paste Slide undo did not remove the slide");
      },
      redo: () => restoreSlide(id, snapshot),
    });
  }

  const reorderingSlides = ref(false);
  let resaveWanted = false;
  let inFlightReorder: Promise<void> | null = null;

  function reorderSlides(previousOrder?: string[]): Promise<void> {
    const deck = slides.value[0]?.deck;

    if (!deck) return Promise.resolve();

    const record = history.pushLater();

    slides.value = reindex(slides.value);

    const next = slides.value.map((s) => s.id);

    if (previousOrder && previousOrder.join() !== next.join())
      record({
        label: "Reorder Slides",
        undo: () => applySlideOrder(previousOrder),
        redo: () => applySlideOrder(next),
      });

    if (reorderingSlides.value) {
      resaveWanted = true;

      return inFlightReorder ?? Promise.resolve();
    }

    inFlightReorder = runReorder(deck).finally(() => {
      inFlightReorder = null;
    });

    return inFlightReorder;
  }

  async function runReorder(deck: string) {
    reorderingSlides.value = true;

    try {
      do {
        resaveWanted = false;

        if (pendingCreates.size) await createsDone;
        await apiFetch(`/api/decks/${deck}/slides`, {
          method: "PATCH",
          body: { order: slides.value.map((s) => s.id) },
        });
      } while (resaveWanted);
    } catch (err) {
      await fetchAllSlides(deck).catch(() => {});

      throw err;
    } finally {
      reorderingSlides.value = false;
    }
  }

  function applySlideOrder(order: string[]) {
    const byId = new Map(slides.value.map((s) => [s.id, s]));
    const known = new Set(order);

    slides.value = [
      ...order.map((id) => byId.get(id)).filter((s): s is SlidesModel => !!s),
      ...slides.value.filter((s) => !known.has(s.id)),
    ];

    reorderSlides().catch(() => {});
  }

  let loads = 0;
  let converted: ComponentModel[] = [];

  // Saving a converted node marks its linked copies converted too, so every
  // slide being loaded has to arrive first.
  async function fetchAllNodes(
    index: number = currentSlidesIndex.value,
    deck?: string,
  ) {
    loads++;

    try {
      return await loadNodes(index, deck);
    } finally {
      if (!--loads) {
        for (const c of converted) sync.enqueueComponent(c.node, c.type);

        converted = [];
      }
    }
  }

  async function loadNodes(index: number, deck?: string) {
    const id = deck
      ? (await fetchSlides(deck, index))?.id
      : slides.value?.[index]?.id;

    if (!id) return [];

    await pendingCreates.get(id)?.catch(() => {});

    if (!slides.value.some((s) => s.id === id)) return [];

    const [data, fetchedComponents] = await Promise.all([
      apiFetch<NodeModel[]>("/api/nodes", { query: { slides: id } }),
      apiFetch<ComponentModel[]>("/api/components", { query: { slides: id } }),
    ]);

    if (data) {
      if (!slides.value.some((s) => s.id === id)) return [];

      const { tree, relocated } = storeSlide(id, data, fetchedComponents ?? []);

      // Nothing else rewrites a migrated row, so an unsaved migration is lost
      // on the next load.
      converted.push(...relocated);

      return tree.children;
    }
    return [];
  }

  function storeSlide(id: string, data: NodeModel[], raw: ComponentModel[]) {
    const relocated: ComponentModel[] = [];
    const slideComponents = normaliseComponents(data, raw, relocated);
    const tree = buildTree(data);

    components.value.set(id, slideComponents);
    trees.value.set(id, tree);

    ensureFonts(fontsInComponents(slideComponents));

    return { tree, relocated };
  }

  // Visitors can't save, so nothing is queued.
  async function loadPublicDeck(id: string, pass?: string) {
    const deck = await apiFetch(`/api/public/decks/${id}`, {
      headers: pass ? { Authorization: `Bearer ${pass}` } : undefined,
    });

    if (openedDeck.value !== id) return;

    const nodesBySlide = Map.groupBy(deck.nodes, (n) => n.slides);
    const componentsBySlide = Map.groupBy(deck.components, (c) => c.slide);

    visitor.value = true;

    setSlides(deck.slides);

    for (const { id: slide } of deck.slides)
      storeSlide(
        slide,
        nodesBySlide.get(slide) ?? [],
        componentsBySlide.get(slide) ?? [],
      );

    deckTitle.value = deck.title;
    isDeckPublic.value = true;

    await useAssetsStore().setSignedUrls(id, deck.assets);
  }

  async function fetchNodeComponents(node: string) {
    return apiFetch<ComponentModel[]>(`/api/components/${node}`);
  }

  async function parallelLoad() {
    if (slidesInLoading.value.size >= slides.value.length) return;
    const slidesToLoad = slides.value
      .map((_, index) => index)
      .filter(
        (index) =>
          index !== currentSlidesIndex.value &&
          !trees.value.get(slides.value[index]!.id)?.id &&
          !slidesInLoading.value.has(slides.value[index]!.id),
      );
    await Promise.all(
      slidesToLoad.map(async (index) => {
        const id = slides.value[index]?.id;
        if (!id) return;

        slidesInLoading.value.add(id);
        try {
          await fetchAllNodes(index);
        } finally {
          slidesInLoading.value.delete(id);
        }
      }),
    );
  }

  function nextSiblingOrder(parent: string): number {
    const siblings = currentFlat().filter((n) => parentPath(n.path) === parent);
    return siblings.reduce((max, n) => Math.max(max, n.sort_order), -1) + 1;
  }

  function flatModels(): NodeModel[] {
    return stripTree(currentFlat());
  }

  function buildDefaultComponents(
    nodeId: string,
    type: NodeType,
  ): ComponentModel[] {
    return (getNodeType(type)?.defaultComponents ?? []).map((entry) => {
      const componentType = entryType(entry);
      return {
        node: nodeId,
        type: componentType,
        data: effectiveDefaults(type, componentType),
      } as ComponentModel;
    });
  }

  function createNode(
    name: string,
    type: NodeType,
    opts: {
      parentId?: string;
      position?: { x: number; y: number };
      seed?: boolean;
    } = {},
  ) {
    if (!isModuleUnlocked(type)) {
      window.location.assign("/api/billing/checkout");
      return;
    }

    if (!currentSlides.value) return;

    const id = crypto.randomUUID();
    const explicitParent = opts.parentId
      ? getNodeAsTree(opts.parentId)
      : undefined;
    if (opts.parentId && !explicitParent) return;

    const parent = explicitParent ?? nearestAccepting(soleSelected.value, type);
    const at = parent?.path ?? ROOT_PATH;
    const parentType: NodeType = parent?.type ?? "core.group";

    if (!canContain(parentType, type)) {
      throw new Error(`A ${type} cannot be placed inside a ${parentType} node`);
    }
    const path = childPath(at, id);

    const node: NodeModel = {
      id,
      slides: currentSlides.value.id,
      name,
      path,
      type,
      reference: null,
      unsynced: null,
      locked: false,
      sort_order: nextSiblingOrder(at),
    };

    const defaultComponents = buildDefaultComponents(id, type);

    if (opts.position) {
      const transform = defaultComponents.find(
        (c) => c.type === "core.transform",
      );

      if (transform)
        transform.data.position = {
          ...transform.data.position,
          x: opts.position.x,
          y: opts.position.y,
        };
    }

    const slideId = currentSlides.value.id;

    setSlideNodes(slideId, [...flatModels(), node]);
    const slideComponents = components.value.get(slideId) ?? [];
    slideComponents.push(...defaultComponents);
    setSlideComponents(slideId, slideComponents);

    sync.enqueueNode(id);
    for (const c of defaultComponents) sync.enqueueComponent(c.node, c.type);

    selectedNodeIds.value = [id];
    anchorId.value = id;

    if (!opts.seed) getNodeType(type)?.onCreate?.(id);

    return id;
  }

  function importPlan(
    plan: ImportPlan,
    at: { x: number; y: number },
    parentId = currentTree.value?.id,
  ): string | undefined {
    if (!parentId) return;

    const end = history.begin("Import SVG");

    const shapeAt = (item: PlanShape, parent: string) => {
      const id = createNode(item.name, "core.shape", {
        parentId: parent,
        position: { x: at.x + item.box.x, y: at.y + item.box.y },
        seed: true,
      });

      if (!id) return;

      const size = {
        width: Math.max(1, item.box.width),
        height: Math.max(1, item.box.height),
      };
      const placed = getComponent(id, "core.transform");
      const look = getComponent(id, "core.shape");

      if (placed)
        updateComponent(withData(placed, { size, opacity: item.opacity }));
      if (look) updateComponent(withData(look, item.shape));
      if (item.path)
        updateComponent({
          node: id,
          type: "core.path",
          data: item.path,
        } as ComponentModel);
    };

    const groupAt = (group: PlanGroup, parent: string) => {
      const id = createNode(group.name, "core.group", {
        parentId: parent,
        position: { x: 0, y: 0 },
        seed: true,
      });

      if (!id) return;

      for (const child of group.children)
        if (child.kind === "group") groupAt(child, id);
        else shapeAt(child, id);

      return id;
    };

    try {
      const id = groupAt(plan.root, parentId);

      if (id) selectedNodeIds.value = [id];

      return id;
    } finally {
      end();
    }
  }

  function getNodeAsTree(id: string): Tree | null {
    return locateNode(id)?.node ?? null;
  }

  const peerRows = (peers: Located[]) =>
    peers.map(({ node: { id, path, unsynced }, slideIndex }) => ({
      path,
      unsynced,
      rows: componentsAt(slideIndex)?.filter((c) => c.node === id) ?? [],
    }));

  const dataOf = (peers: ReturnType<typeof peerRows>, type: ComponentType) =>
    peers.flatMap(({ path, unsynced, rows }) => {
      const data = rows.find((c) => c.type === type)?.data;

      return data ? [{ path, unsynced, data }] : [];
    });

  function takeShared(located: Located, types: Set<ComponentType>) {
    if (!types.size) return;

    const { node: target, slideIndex } = located;
    const peers = peerRows(peersOf(target.id, null, located));

    for (const type of types) {
      const own = componentAt(slideIndex, target.id, type)?.data;
      const data = adoptedData(type, target, dataOf(peers, type), own);

      if (data) writeComponentAt(slideIndex, { node: target.id, type, data });
    }
  }

  function updateNode(
    id: string,
    patch: Partial<
      Pick<NodeModel, "name" | "reference" | "locked"> & {
        unsynced: string[];
      }
    >,
  ) {
    const located = locateNode(id);

    if (!located || !isModuleUnlocked(located.node.type)) return;

    const target = located.node;

    history.capture(target.slides);

    const was = unsyncedOf(target);

    Object.assign(target, patch);

    sync.enqueueNode(id);

    if (patch.reference !== undefined) return;

    if (patch.unsynced !== undefined) {
      const now = unsyncedOf(target);
      const added = now.filter((c) => !was.includes(c));
      const removed = was.filter((c) => !now.includes(c));
      const spread = [...added, ...removed].filter(
        (c) => !perSlideType(target, c),
      );

      takeShared(
        located,
        new Set(removed.flatMap((c) => perSlideType(target, c) ?? [])),
      );

      if (!spread.length) return;

      // Only the toggled channels spread, or a peer's own unlinks get overwritten.
      for (const { node } of peersOf(id, null, located)) {
        history.capture(node.slides);
        node.unsynced = [
          ...unsyncedOf(node).filter((c) => !spread.includes(c)),
          ...spread.filter((c) => now.includes(c)),
        ];
        sync.enqueueNode(node.id);
      }
      return;
    }

    if (patch.name !== undefined) {
      for (const { node } of peersOf(id, "name")) {
        history.capture(node.slides);
        node.name = patch.name;
        sync.enqueueNode(node.id);
      }
    }

    if (patch.locked !== undefined) {
      for (const { node } of peersOf(id, "locked")) {
        history.capture(node.slides);
        node.locked = patch.locked;
        sync.enqueueNode(node.id);
      }
    }
  }

  function deleteNodes(nodes: Tree[]) {
    if (!nodes.length) return;

    let roots = outermostNodes(nodes.filter((n) => n.path !== ROOT_PATH));

    if (!roots.length) return;

    const slideId = currentSlides.value?.id;

    if (!slideId) return;

    roots = roots.filter((r) => r.slides === slideId);

    if (!roots.length) return;

    const cut = cutSubtrees(
      currentFlat(),
      components.value.get(slideId) ?? [],
      roots,
    );

    setSlideNodes(slideId, stripTree(cut.nodes));
    setSlideComponents(slideId, cut.components);

    for (const r of roots)
      sync.enqueueDelete({ path: r.path, slides: r.slides }, r.id);

    selectedNodeIds.value = [];
    anchorId.value = null;
  }

  function deleteSelectedNodes() {
    deleteNodes(unlockedSelection.value);
  }

  function selectionRoots(nodes: Tree[] = unlockedSelection.value): Tree[] {
    return outermostNodes(nodes).filter((n) => n.path !== ROOT_PATH);
  }

  function selectNodes(ids: string[]) {
    if (!ids.length) return;

    selectedNodeIds.value = ids;
    anchorId.value = ids[ids.length - 1]!;
  }

  function planGroup(): { roots: Tree[]; ancestorPath: string } | null {
    const roots = selectionRoots();

    if (roots.length < 2) return null;

    const ancestorPath = nearestCommonAncestor(roots.map((n) => n.path));
    const ancestor = currentFlat().find((n) => n.path === ancestorPath);
    const ancestorType: NodeType = ancestor?.type ?? "core.group";

    if (!canContain(ancestorType, "core.group")) return null;
    if (!roots.every((r) => canContain("core.group", r.type))) return null;

    return { roots, ancestorPath };
  }

  function groupSelection() {
    const plan = planGroup();
    if (!currentSlides.value || !plan) return;

    const { roots, ancestorPath } = plan;

    const id = crypto.randomUUID();
    const group: NodeModel = {
      id,
      slides: currentSlides.value.id,
      name: "Group",
      path: childPath(ancestorPath, id),
      type: "core.group",
      reference: null,
      unsynced: null,
      locked: false,
      sort_order: nextSiblingOrder(ancestorPath),
    };

    const nextFlat = canonicaliseSortOrder(
      groupNodes(
        flatModels(),
        roots.map((r) => r.path),
        group,
      ),
    );
    const slideId = currentSlides.value.id;
    setSlideNodes(slideId, nextFlat);

    const created = nodeData("core.group")?.createdWith ?? {};
    const groupDefaults = buildDefaultComponents(id, "core.group").map((c) => ({
      ...c,
      data: deepMerge(c.data, created[c.type] ?? {}),
    }));
    const slideComponents = components.value.get(slideId) ?? [];
    slideComponents.push(...groupDefaults);
    setSlideComponents(slideId, slideComponents);

    sync.enqueueNode(id);
    for (const c of groupDefaults) sync.enqueueComponent(c.node, c.type);

    for (const n of nextFlat) {
      if (n.path !== ROOT_PATH && n.id !== id) sync.enqueueNode(n.id);
    }
    selectedNodeIds.value = [id];
    anchorId.value = id;

    getNodeType("core.group")?.onCreate?.(id);
  }

  function ungroupSelection() {
    const groups = unlockedSelection.value.filter(
      (n) => n.type === "core.group" && n.path !== ROOT_PATH,
    );

    if (!groups.length) return;

    const slideId = currentSlides.value?.id;
    if (!slideId) return;

    let flat = flatModels();

    for (const g of groups) {
      flat = ungroupNodes(flat, g.id);
    }

    flat = canonicaliseSortOrder(flat);

    setSlideNodes(slideId, flat);

    const groupIds = new Set(groups.map((g) => g.id));

    setSlideComponents(
      slideId,
      (components.value.get(slideId) ?? []).filter(
        (c) => !groupIds.has(c.node),
      ),
    );

    for (const g of groups) {
      sync.dropNode(g.id);
      sync.enqueueDelete({ path: g.path, slides: g.slides }, g.id);
    }

    for (const n of flat) {
      if (n.path !== ROOT_PATH) sync.enqueueNode(n.id);
    }

    selectedNodeIds.value = [];
    anchorId.value = null;
  }

  function insertClone(
    clone: { nodes: NodeModel[]; components: ComponentModel[]; rootId: string },
    destPath: string,
  ): string {
    const root = clone.nodes.find((n) => n.id === clone.rootId);
    if (!root || !currentSlides.value) return "";

    const newRootPath = childPath(destPath, root.id);
    const oldRootPath = root.path;
    const slidesId = currentSlides.value.id;
    const rebased = clone.nodes.map((n) => {
      if (n.path === oldRootPath)
        return {
          ...n,
          slides: slidesId,
          path: newRootPath,
          sort_order: nextSiblingOrder(destPath),
        };
      return {
        ...n,
        slides: slidesId,
        path: newRootPath + n.path.slice(oldRootPath.length),
      };
    });

    setSlideNodes(slidesId, [...flatModels(), ...rebased]);

    const slideComponents = components.value.get(slidesId) ?? [];

    slideComponents.push(...clone.components);

    setSlideComponents(slidesId, slideComponents);

    for (const n of rebased) sync.enqueueNode(n.id);
    for (const c of clone.components) sync.enqueueComponent(c.node, c.type);

    return root.id;
  }

  const CLONE_OFFSET = { x: 24, y: 24 };

  function duplicateSelection() {
    const roots = selectionRoots(selectedNodes.value);

    if (!roots.length) return;

    const slideId = currentSlides.value?.id;

    if (!slideId) return;

    const flat = flatModels();
    const slideComps = components.value.get(slideId) ?? [];
    const newIds: string[] = [];

    for (const r of roots) {
      const clone = withoutLockedModules(
        cloneSubtree(flat, slideComps, r.id, { offset: CLONE_OFFSET }),
      );

      for (const n of clone.nodes) n.reference = null;

      const id = insertClone(clone, parentPath(r.path));

      if (id) newIds.push(id);
    }

    selectNodes(newIds);
  }

  function copySelection(nodes: Tree[] = selectedNodes.value) {
    const roots = selectionRoots(nodes);

    if (!roots.length) return;

    const slideId = currentSlides.value?.id;

    if (!slideId) return;

    const flat = flatModels();
    const slideComps = components.value.get(slideId) ?? [];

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

    clipboard.value = roots.map((r) => {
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
    copySelection(unlockedSelection.value);
    cutPending = true;
    deleteSelectedNodes();
  }

  // Must pick peers like the server's adoptFromPeers.
  function withLivePeers(entry: ClipboardEntry) {
    const fresh = entry.nodes.map((node) => {
      const peers = node.reference
        ? peersOf(node.id, null, { node: node as Tree, slideIndex: -1 })
        : [];

      return { node, peers, first: peers[0]?.node };
    });

    return {
      nodes: fresh.map(({ node, first }) =>
        first
          ? {
              ...node,
              unsynced: first.unsynced,
              name: syncs(first, "name") ? first.name : node.name,
              locked: syncs(first, "locked") ? first.locked : node.locked,
            }
          : node,
      ),
      components: fresh.flatMap(({ node, peers, first }) => {
        const own = entry.components.filter((c) => c.node === node.id);

        if (!first) return own;

        const theirs = peerRows(peers);
        const types = new Set(
          [...own, ...theirs.flatMap((p) => p.rows)].map((c) => c.type),
        );

        return [...types].flatMap((type) => {
          const mine = own.find((o) => o.type === type);
          const data = adoptedData(
            type,
            first,
            dataOf(theirs, type),
            mine?.data,
          );

          if (data) return [{ type, node: node.id, data }];

          return mine ? [{ ...mine, node: node.id }] : [];
        });
      }),
    };
  }

  function paste() {
    if (!clipboard.value?.length || !currentSlides.value) return;

    const newIds: string[] = [];
    let linked = false;

    const destination = (type: NodeType) => {
      const parent = nearestAccepting(soleSelected.value, type);

      if (parent) return parent.path;

      return canContain("core.group", type) ? ROOT_PATH : undefined;
    };

    const sameDeck = slides.value.some(
      (s) => s.id === clipboard.value![0]!.nodes[0]?.slides,
    );
    const strip =
      cutPending && sameDeck ? <T>(e: T) => e : withoutLockedModules;

    for (const entry of clipboard.value) {
      const source = entry.nodes.find((n) => n.id === entry.rootId);

      if (!source) continue;

      const destPath = destination(source.type);

      if (!destPath) continue;

      const destKeys = new Set(
        currentFlat()
          .map((n) => n.reference)
          .filter((r): r is string => !!r),
      );
      const wouldDuplicatePeer = entry.nodes.some(
        (n) => n.reference && destKeys.has(n.reference),
      );

      const sameSlide = source.slides === currentSlides.value.id;
      const detach = sameSlide || wouldDuplicatePeer;

      linked ||= !detach;

      const slotKey = `${entry.rootId}:${currentSlides.value.id}`;
      const steps = pasteSlots.get(slotKey) ?? (detach ? 1 : 0);
      pasteSlots.set(slotKey, steps + 1);

      const src = detach ? entry : withLivePeers(entry);

      const clone = strip(
        cloneSubtree(src.nodes, src.components, entry.rootId, {
          offset: detach
            ? { x: CLONE_OFFSET.x * steps, y: CLONE_OFFSET.y * steps }
            : undefined,
        }),
      );

      if (detach) for (const n of clone.nodes) n.reference = null;

      const id = insertClone(clone, destPath);

      if (id) newIds.push(id);
    }

    cutPending = false;

    selectNodes(newIds);

    // Otherwise the server's adoption overwrites an edit batched with it.
    if (linked) sync.flush();
  }

  function selectAll() {
    const tree = currentTree.value;

    if (!tree) return;

    selectedNodeIds.value = unlockedOnly(flattenTree(tree))
      .filter((n) => n.path !== ROOT_PATH)
      .map((n) => n.id);
    anchorId.value = selectedNodeIds.value.at(-1) ?? null;
  }

  function reorderNodes() {
    const slideId = currentSlides.value?.id;
    const root = currentTree.value;

    if (!root || !slideId) return;

    history.capture(slideId);

    const changed: string[] = [];

    const walk = (
      node: Tree,
      parent: string,
      index: number,
      isRoot: boolean,
    ) => {
      const newPath = isRoot ? ROOT_PATH : childPath(parent, node.id);
      const newOrder = isRoot ? node.sort_order : index;
      if (node.path !== newPath || node.sort_order !== newOrder) {
        node.path = newPath;
        node.sort_order = newOrder;
        if (!isRoot) changed.push(node.id);
      }
      node.children.forEach((child, i) => walk(child, newPath, i, false));
    };

    walk(root, "", 0, true);

    setSlideNodes(slideId, stripTree(flattenTree(root)));

    for (const id of changed) sync.enqueueNode(id);
  }

  function writeComponentAt(slideIndex: number, component: ComponentModel) {
    const slideComponents = componentsAt(slideIndex);
    if (!slideComponents) return;

    const slideId = slides.value[slideIndex]?.id;

    if (slideId)
      history.capture(slideId, `component:${component.node}:${component.type}`);

    const index = slideComponents.findIndex(
      (c) => c.node === component.node && c.type === component.type,
    );
    const before = slideComponents[index];

    if (index !== -1) slideComponents[index] = component;
    else slideComponents.push(component);

    trackChange(before, component);

    sync.enqueueComponent(component.node, component.type);
  }

  function updateComponent(
    { shown, ...component }: ShownComponent,
    located = locateNode(component.node),
    whole = false,
  ) {
    if (isNodeLocked(located?.node)) return;

    const { node, type } = component;
    const own = (type: ComponentType) =>
      located
        ? componentAt(located.slideIndex, node, type)
        : getComponent(node, type);

    // A component being added has no prior data, and must not key its defaults.
    const stored = isStateless(type) ? undefined : own(type)?.data;

    if (!stored) return updateStored(component, located);

    const base = own("core.base");
    const state = useAnimationState().activeState(node);
    const before = shown ?? stored;

    if (base?.data.states?.[state]) {
      const look = editedFields(type, before, component.data).reduce(
        (data, field) => withFieldOf(data, component.data, field),
        stateLook(type, stored, overridesFor(base.data, state, type)),
      );
      const changes = stateChanges(type, stored, look);

      return updateStored(
        { ...base, data: withOverride(base.data, state, type, changes) },
        located,
      );
    }

    const animated = own("core.animation");
    const { keyTime, poseTime, sampleAt } = usePlayhead();
    const t = animated && keyTime(animated.data);

    if (t === undefined) return updateStored(component, located);

    const anim = animated!.data;
    const posed = splitPoses({
      type,
      base: base?.data,
      names: playingPoses(anim.stateKeys, poseTime(anim)),
      sampled: sampleAt(anim, type, stored),
      before,
      after: component.data,
      whole,
    });
    const inPose = posed.base !== base?.data;

    if (inPose) updateStored({ ...base!, data: posed.base! }, located);

    const keyed: Track[] = anim.tracks ?? [];
    const { tracks, data } = splitEdit({
      tracks: keyed,
      type,
      stored,
      before: posed.before,
      after: posed.after,
      t,
      whole,
    });

    if (tracks !== keyed)
      updateStored(withData(animated!, { tracks }), located);

    const untouched = tracks === keyed && !inPose;

    if (untouched || !deepEqual(data, stored))
      updateStored({ ...component, data }, located);
  }

  const updateWithContent = (component: ShownComponent) =>
    updateComponent(component, undefined, true);

  function updateStored(
    component: ComponentModel,
    located = locateNode(component.node),
  ) {
    if (!isNodeLocked(located?.node)) writeStored(component, located);
  }

  function writeStored(component: ComponentModel, located: Located | null) {
    writeComponentAt(
      located?.slideIndex ?? currentSlidesIndex.value,
      component,
    );

    if (!located) return;

    for (const { slideIndex, node } of peersOf(component.node, null, located)) {
      const data = linkedData(
        component.type,
        located.node,
        node,
        component.data,
        componentAt(slideIndex, node.id, component.type)?.data,
      );

      if (data)
        writeComponentAt(slideIndex, { ...component, node: node.id, data });
    }
  }

  // Reaches locked nodes too: their look stays the same. Returns why it can't.
  function renameVariable(id: string, from: string, to: string) {
    const node = locateNode(id)?.node;

    if (!node || isNodeLocked(node) || from === to) return;
    if (node.reference && !allSlidesLoaded.value)
      return "Still loading the deck — try again in a moment.";

    const plan = planName(
      [...trees.value.values()].flatMap((tree) => flattenTree(tree)),
      [...components.value.values()].flat(),
      node,
      from,
      to,
      (entry) => entry.name,
    );

    if (typeof plan === "string") return plan;

    history.transact("Rename variable", () => {
      for (const row of plan) writeStored(row, locateNode(row.node));
    });
  }

  function patchAnimation(
    nodeId: string,
    mutate: (data: any) => Record<string, any>,
  ) {
    const anim = getComponent(nodeId, "core.animation");

    if (!anim) return;

    updateComponent({ ...anim, data: { ...anim.data, ...mutate(anim.data) } });
  }

  function addComponent(nodeId: string, type: ComponentType) {
    const located = locateNode(nodeId);
    if (!located || !canAttach(located.node.type, type)) return;

    if (componentAt(located.slideIndex, nodeId, type)) return;

    updateComponent({
      node: nodeId,
      type,
      data: effectiveDefaults(located.node.type, type),
    } as ComponentModel);
  }

  function removeComponentAt(
    slideIndex: number,
    nodeId: string,
    type: ComponentType,
  ) {
    const slideComponents = componentsAt(slideIndex);
    if (!slideComponents) return;

    const slideId = slides.value[slideIndex]?.id;
    if (slideId) history.capture(slideId);

    const index = slideComponents.findIndex(
      (c) => c.node === nodeId && c.type === type,
    );
    const [removed] = index !== -1 ? slideComponents.splice(index, 1) : [];

    trackChange(removed);

    sync.enqueueComponentDelete(nodeId, type);
  }

  function removeComponent(nodeId: string, type: ComponentType) {
    const located = locateNode(nodeId);
    if (!located || isGuaranteed(located.node.type, type)) return;
    if (isNodeLocked(located.node)) return;

    removeComponentAt(located.slideIndex, nodeId, type);

    for (const { slideIndex, node } of peersOf(nodeId, type, located)) {
      removeComponentAt(slideIndex, node.id, type);
    }
  }

  function applyRemote(slideId: string, rows: RemoteRow[]): boolean {
    const tree = trees.value.get(slideId);

    if (!tree?.id) return false;

    let models = stripTree(flattenTree(tree));
    let list = [...(components.value.get(slideId) ?? [])];
    let changed = false;

    for (const { table, event, row } of rows) {
      if (table === "nodes") {
        const at = models.findIndex((n) => n.id === row.id);

        if (event === "DELETE") {
          if (at < 0) continue;

          const cut = cutSubtrees(models, list, [models[at]!]);

          models = cut.nodes;
          list = cut.components;
          selectedNodeIds.value = selectedNodeIds.value.filter(
            (s) => !cut.ids.has(s),
          );
          if (anchorId.value && cut.ids.has(anchorId.value))
            anchorId.value = null;
        } else {
          const next = { ...models[at], ...row } as NodeModel;

          if (at >= 0 && deepEqual(models[at], next)) continue;

          if (at >= 0) models[at] = next;
          else models.push(next);
        }
      } else {
        const at = list.findIndex(
          (c) => c.node === row.node && c.type === row.type,
        );

        if (event === "DELETE") {
          if (at < 0) continue;

          list.splice(at, 1);
        } else {
          if (at >= 0 && deepEqual(list[at]!.data, row.data)) continue;

          const next = { node: row.node, type: row.type, data: row.data };

          if (at >= 0) list[at] = next as ComponentModel;
          else list.push(next as ComponentModel);
        }
      }

      changed = true;
    }

    if (!changed) return false;

    storeSlide(slideId, models, list);
    animationVersion.value++;

    if (useHistoryStore().forgetSlide(slideId))
      useAtelierStore().showNotice(
        "Claude edited this slide, undo history cleared.",
      );

    return true;
  }

  function nextSlides() {
    return goToSlide(currentSlidesIndex.value + 1);
  }

  function prevSlides() {
    return goToSlide(currentSlidesIndex.value - 1);
  }

  return {
    enterSlide,
    slideTransitions,
    goToSlide,
    onSlideEnter,
    onSlideLeave,
    whenEntered,
    slides,
    deckTitle,
    isDeckPublic,
    setDeckPublic,
    patchDeck,
    duplicateDeck,
    openDeck,
    clearDeck,
    openedDeck,
    visitor,
    currentSlideId,
    currentSlides,
    currentSlidesIndex,
    trees,
    currentTree,
    components,
    currentComponents,
    animationVersion,
    slideDuration,
    clockSpans,
    variablesByNode,
    builtins,
    selectedNodeIds,
    anchorId,
    clipboard,
    clipboardToken,
    selectedNodes,
    unlockedSelection,
    soleSelected,
    isSelected,
    allSlidesLoaded,
    currentFlat,
    getNodeById,
    getComponent,
    getNodeAsTree,
    slideIndexOf,
    componentsOf,
    peersOf,
    fetchAllDecks,
    fetchDeck,
    insertNewDeck,
    fetchTemplates,
    insertFromTemplate,
    deleteDeck,
    updateDeckTitle,
    fetchAllSlides,
    fetchSlides,
    insertNewSlides,
    applySlideOrder,
    deleteSlides,
    slideClipboard,
    copySlide,
    pasteSlide,
    reorderSlides,
    fetchAllNodes,
    fetchNodeComponents,
    createNode,
    importPlan,
    updateNode,
    deleteNodes,
    deleteSelectedNodes,
    selectNodes,
    duplicateSelection,
    copySelection,
    cutSelection,
    paste,
    groupSelection,
    ungroupSelection,
    selectAll,
    reorderNodes,
    updateComponent,
    updateWithContent,
    updateStored,
    renameVariable,
    addComponent,
    patchAnimation,
    animatedComponents,
    baseData,
    componentIndex,
    removeComponent,
    applyRemote,
    slideOfNode,
    nextSlides,
    prevSlides,
  };
});
