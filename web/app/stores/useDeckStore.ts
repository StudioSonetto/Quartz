import type { FetchError } from "ofetch";

// Too big but don't know really how to split it up cleanly lmao.

const SLIDES_PER_LOAD = 10;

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

  const seed = ref(0);

  function reseed() {
    seed.value = Math.floor(Math.random() * 2 ** 32);
  }

  watch(() => currentSlides.value?.id, reseed, { flush: "sync" });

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

  const {
    onSlideEnter,
    onSlideLeave,
    slideTransitions,
    goToSlide,
    enterSlide,
    whenEntered,
    nextSlides,
    prevSlides,
  } = useSlideNavigation({
    seed,
    slides,
    currentSlideId,
    currentSlidesIndex,
    currentTree,
    currentComponents,
    treeAt,
    componentsAt,
  });

  const nodeIndex = computed(() => {
    const index = new Map<string, Tree>();

    for (const tree of trees.value.values()) {
      if (tree?.id)
        for (const node of flattenTree(tree)) index.set(node.id, node);
    }

    return index;
  });

  const componentIndex = computed(() =>
    indexComponents(currentComponents.value ?? []),
  );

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

    for (const [node, data] of baseData.value) {
      const list = data?.variables;

      if (Array.isArray(list) && list.length)
        map.set(
          node,
          list.map((entry) => ({ ...entry, node })),
        );
    }

    return map;
  });

  const builtins = computed<Record<BuiltinName, Value>>(() => ({
    "slides.index": currentSlidesIndex.value + 1,
    "slides.count": slides.value.length,
    "deck.title": deckTitle.value,
    date: TODAY,
  }));

  const selectedNodeIds = ref<string[]>([]);

  const anchorId = ref<string | null>(null);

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

  const soleSelected = computed<Tree | null>(() =>
    selectedNodeIds.value.length === 1
      ? (selectedNodes.value[0] ?? null)
      : null,
  );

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

  function getNodeById(id: string): NodeModel | undefined {
    const found = nodeIndex.value.get(id);

    if (!found) return;

    const { children, parent, ...node } = found;

    return node;
  }

  function getComponent(
    node: string,
    type: string,
  ): ComponentModel | undefined {
    for (const list of components.value.values()) {
      const found = list.find((c) => c.node === node && c.type === type);

      if (found) return found;
    }
  }

  type Located = { node: Tree; slideIndex: number };

  function locateNode(id: string): Located | null {
    const node = nodeIndex.value.get(id);
    const slideIndex = slides.value.findIndex((s) => s.id === node?.slides);

    return node && slideIndex !== -1 ? { node, slideIndex } : null;
  }

  function slideIndexOf(nodeId: string): number | null {
    return locateNode(nodeId)?.slideIndex ?? null;
  }

  function componentsOf(nodeId: string): ComponentModel[] {
    for (const list of components.value.values()) {
      const found = list.filter((c) => c.node === nodeId);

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

    offerPro("Basic includes 10 decks. Upgrade to Pro for unlimited?");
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
    at = slides.value.length,
  ) {
    const added = !slides.value.some((s) => s.id === id);

    if (added)
      slides.value = reindex(
        slides.value.toSpliced(at, 0, { id, deck, index: at }),
      );

    const created = createsDone.then(() =>
      apiFetch<CreatedSlide>("/api/slides", {
        method: "POST",
        body: { deck, id, root },
      }),
    );

    pendingCreates.set(id, created);
    createsDone = created.catch(() => {});

    if (added && at < slides.value.length - 1) reorderSlides().catch(() => {});

    try {
      return await created;
    } catch (err) {
      if (added) dropLocalSlide(id);

      throw err;
    } finally {
      pendingCreates.delete(id);
    }
  }

  async function insertNewSlides(
    deck: string,
    id?: string,
    root?: string,
    at = Math.min(currentSlidesIndex.value + 1, slides.value.length),
    copies?: SlideState,
  ) {
    const record = history.pushLater();
    const from = currentSlideId.value;
    const before = slides.value[at - 1]?.id;

    const creating = createSlide(deck, id, root, at);

    goToSlide(at);

    const slide = await creating;

    copies ??= before
      ? useSharedStore().copiesFrom(before, slide.id)
      : undefined;

    if (before && copies?.nodes.length) {
      const index = slides.value.findIndex((s) => s.id === slide.id);

      try {
        await fetchAllNodes(index);
        useSharedStore().carry(before, slide.id, copies);
      } catch (err) {
        console.error("Couldn't add shared nodes to the new slide", err);
      }
    }

    record({
      label: "Add Slide",
      undo: async () => {
        if (slides.value.length <= 1)
          throw new HistoryUnreachable(
            "Add Slide undo cannot remove the only slide",
          );

        if (slides.value.some((s) => s.id === from))
          currentSlideId.value = from;

        if (!(await deleteSlides(slide.id)))
          throw new Error("Add Slide undo did not remove the slide");
      },
      redo: async () => {
        if (!slide.root)
          throw new Error("Add Slide redo does not know the slide root");

        const again = await insertNewSlides(
          deck,
          slide.id,
          slide.root,
          at,
          copies,
        );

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

  async function fetchAllNodes(index = currentSlidesIndex.value) {
    const slide = slides.value[index];

    if (slide) await loadSlides([slide.id]);
  }

  async function loadSlides(ids: string[]) {
    await Promise.all(ids.map((id) => pendingCreates.get(id)?.catch(() => {})));

    const wanted = slides.value.filter((s) => ids.includes(s.id));

    if (!wanted.length) return;

    const { nodes, rows } = await apiFetch(
      `/api/decks/${wanted[0]!.deck}/rows`,
      { query: { slide: wanted.map((s) => s.id) } },
    );
    const missing = slides.value.filter(
      (s) => ids.includes(s.id) && !trees.value.get(s.id)?.id,
    );

    storeSlides(missing, nodes, rows);
  }

  function storeSlides(
    stored: SlidesModel[],
    nodes: NodeModel[],
    rows: (ComponentModel & { slide: string })[],
  ) {
    const nodesBySlide = Map.groupBy(nodes, (n) => n.slides);
    const rowsBySlide = Map.groupBy(rows, (row) => row.slide);

    for (const { id } of stored)
      storeSlide(
        id,
        nodesBySlide.get(id) ?? [],
        rowsBySlide.get(id)?.map(({ slide: _, ...row }) => row) ?? [],
      );
  }

  function storeSlide(id: string, data: NodeModel[], raw: ComponentModel[]) {
    const slideComponents = normaliseComponents(data, raw);

    components.value.set(id, slideComponents);
    trees.value.set(id, buildTree(data));

    ensureFonts(fontsInComponents(slideComponents));
  }

  async function loadPublicDeck(id: string, pass?: string) {
    const deck = await apiFetch(`/api/public/decks/${id}`, {
      headers: pass ? { Authorization: `Bearer ${pass}` } : undefined,
    });

    if (openedDeck.value !== id) return;

    visitor.value = true;

    setSlides(deck.slides);
    storeSlides(deck.slides, deck.nodes, deck.components);

    deckTitle.value = deck.title;
    isDeckPublic.value = true;

    await useAssetsStore().setSignedUrls(id, deck.assets);
  }

  async function parallelLoad() {
    const ids = slides.value
      .map((s) => s.id)
      .filter(
        (id) =>
          id !== currentSlides.value?.id &&
          !trees.value.get(id)?.id &&
          !slidesInLoading.value.has(id),
      );

    await Promise.all(
      chunked(ids, SLIDES_PER_LOAD).map(async (batch) => {
        for (const id of batch) slidesInLoading.value.add(id);

        try {
          await loadSlides(batch);
        } finally {
          for (const id of batch) slidesInLoading.value.delete(id);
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

  function blankNode(
    type: NodeType,
    name: string,
    parent: string,
    sort_order = 0,
  ): NodeModel {
    const id = crypto.randomUUID();

    return {
      id,
      slides: currentSlides.value!.id,
      name,
      path: childPath(parent, id),
      type,
      reference: null,
      unsynced: null,
      locked: false,
      sort_order,
    };
  }

  function freeCentre(size: { width: unknown; height: unknown }) {
    const { width, height } = useAtelierStore().canvasSize;
    const middle = (canvas: number, own: unknown) =>
      Math.round((canvas - (typeof own === "number" ? own : 0)) / 2);
    const at = {
      x: middle(width, size.width),
      y: middle(height, size.height),
    };
    const taken = (currentComponents.value ?? [])
      .filter((c) => c.type === "core.transform")
      .map((c) => c.data.position);

    while (taken.some((p) => p?.x === at.x && p?.y === at.y)) {
      at.x += 24;
      at.y += 24;
    }

    return at;
  }

  function createNode(
    name: string,
    type: NodeType,
    opts: {
      parentId?: string;
      position?: { x: number; y: number };
      size?: { width: number; height: number };
    } = {},
  ) {
    if (!isTypeUnlocked(type)) return offerPro();

    if (!currentSlides.value) return;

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

    const node = blankNode(type, name, at);
    const { id } = node;
    const defaultComponents = buildDefaultComponents(id, type);

    const transform = defaultComponents.find(
      (c) => c.type === "core.transform",
    );

    if (transform) {
      const { data } = transform;

      if (opts.size)
        data.size = {
          width: opts.size.width,
          height: data.size.height === "auto" ? "auto" : opts.size.height,
        };

      data.position = {
        ...data.position,
        ...(opts.position ?? freeCentre(data.size)),
      };
    }

    const added = insertClones([
      { nodes: [node], components: defaultComponents, rootId: id, at },
    ]);

    selectNodes(added);

    return added[0];
  }

  async function addNode(
    type: NodeType,
    opts?: Parameters<typeof createNode>[2],
  ) {
    const def = getNodeType(type);

    if (!def) return;

    const endAdd = history.begin(`Add ${def.label}`);

    try {
      const id = createNode(def.label, type, opts);

      useAtelierStore().setActiveTool("select");

      if (id) await def.onCreate?.(id, opts?.size);
    } finally {
      endAdd();
    }
  }

  function importPlan(
    plan: ImportPlan,
    at: { x: number; y: number },
    parentId = currentTree.value?.id,
  ): string | undefined {
    const parent = parentId && getNodeAsTree(parentId);

    if (!parent || !canContain(parent.type, "core.group")) return;

    const nodes: NodeModel[] = [];
    const rows: ComponentModel[] = [];

    const add = (
      item: PlanGroup | PlanShape,
      path: string,
      sort_order: number,
    ): string => {
      const type = item.kind === "group" ? "core.group" : "core.shape";
      const node = blankNode(type, item.name, path, sort_order);
      const { id } = node;
      const defaults = buildDefaultComponents(id, type);

      nodes.push(node);

      if (item.kind === "group") {
        rows.push(...defaults);
        item.children.forEach((child, i) => add(child, node.path, i));

        return id;
      }

      const { box, opacity, shape } = item;

      for (const row of defaults) {
        if (row.type === "core.transform")
          Object.assign(row.data, {
            position: {
              ...row.data.position,
              x: at.x + box.x,
              y: at.y + box.y,
            },
            size: {
              width: Math.max(1, box.width),
              height: Math.max(1, box.height),
            },
            opacity,
          });
        else if (row.type === "core.shape") Object.assign(row.data, shape);
      }

      rows.push(...defaults);

      if (item.path)
        rows.push({
          node: id,
          type: "core.path",
          data: item.path,
        } as ComponentModel);

      return id;
    };

    const end = history.begin("Import SVG");

    try {
      const rootId = add(plan.root, ROOT_PATH, 0);

      const added = insertClones([
        { nodes, components: rows, rootId, at: parent.path },
      ]);

      selectNodes(added);

      return added[0];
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

  // Must pick peers like the server's adoptFromPeers.
  function withLivePeers(entry: SlideState) {
    const rowsOf = Map.groupBy(entry.components, (c) => c.node);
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
        const own = rowsOf.get(node.id) ?? [];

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

  function updateNode(
    id: string,
    patch: Partial<
      Pick<NodeModel, "name" | "reference" | "locked"> & {
        unsynced: string[];
      }
    >,
  ) {
    const located = locateNode(id);

    if (!located || !isTypeUnlocked(located.node.type)) return;

    const target = located.node;
    const shared = useSharedStore();

    if (patch.unsynced && shared.loading([target])) return;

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

      // What was linked again takes this slide's version.
      if (removed.length && shared.isShared(target)) shared.settle();

      return;
    }

    for (const field of ["name", "locked"] as const) {
      if (patch[field] === undefined) continue;

      for (const { node } of peersOf(id, field)) {
        history.capture(node.slides);
        Object.assign(node, { [field]: patch[field] });
        sync.enqueueNode(node.id);
      }
    }
  }

  // Saves slides as given, working out what changed. All are set before any is
  // queued, or the node index is rebuilt for each.
  function writeSlides(slides: { id: string; state: SlideState }[]) {
    const changes = slides.flatMap(({ id, state }) => {
      const was = history.readSlide(id);

      if (!was) return [];

      const ops = diffSlideState(was, state);
      const removed = new Set(ops.deletes.map((n) => n.id));

      for (const n of was.nodes) if (removed.has(n.id)) releaseNode(n);

      setSlideNodes(id, state.nodes);
      setSlideComponents(id, state.components);

      return [ops];
    });

    for (const ops of changes) sync.enqueueChanges(ops);
  }

  function deleteNodes(nodes: Tree[]) {
    const shared = useSharedStore();

    const slideId = currentSlides.value?.id;
    const roots = outermostNodes(
      nodes.filter((n) => n.path !== ROOT_PATH),
    ).filter((r) => r.slides === slideId);

    if (!slideId || !roots.length || shared.loading(roots)) return;

    const gone = shared.topsOf(roots);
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

    shared.settle(gone);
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

    if (useSharedStore().loading(roots)) return;

    const slideId = currentSlides.value.id;
    const group = blankNode(
      "core.group",
      "Group",
      ancestorPath,
      nextSiblingOrder(ancestorPath),
    );
    const { id } = group;

    const nextFlat = canonicaliseSortOrder(
      groupNodes(
        flatModels(),
        roots.map((r) => r.path),
        group,
      ),
    );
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

    selectNodes([id]);
    useSharedStore().settle();

    getNodeType("core.group")?.onCreate?.(id);
  }

  function ungroupSelection() {
    const groups = unlockedSelection.value.filter(
      (n) => n.type === "core.group" && n.path !== ROOT_PATH,
    );

    if (!groups.length || useSharedStore().loading(groups)) return;

    const slideId = currentSlides.value?.id;
    if (!slideId) return;

    const ungrouped = useSharedStore().topsOf(groups);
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

    for (const g of groups)
      sync.enqueueDelete({ path: g.path, slides: g.slides }, g.id);

    for (const n of flat) {
      if (n.path !== ROOT_PATH) sync.enqueueNode(n.id);
    }

    selectedNodeIds.value = [];
    anchorId.value = null;

    useSharedStore().settle(ungrouped);
  }

  type Clone = SlideState & { rootId: string; at: string };

  function insertClones(clones: Clone[]): string[] {
    const slidesId = currentSlides.value?.id;
    const shared = useSharedStore();
    const into = currentFlat().filter((n) =>
      clones.some((c) => c.at === n.path),
    );

    if (!slidesId || shared.loading(into)) return [];

    const nodes: NodeModel[] = [];
    const rows: ComponentModel[] = [];
    const ids: string[] = [];
    const orders = new Map<string, number>();

    for (const clone of clones) {
      const root = clone.nodes.find((n) => n.id === clone.rootId);

      if (!root) continue;

      const order = orders.get(clone.at) ?? nextSiblingOrder(clone.at);
      const path = childPath(clone.at, root.id);

      orders.set(clone.at, order + 1);
      ids.push(root.id);

      for (const n of reroot(clone.nodes, root.path, path))
        nodes.push({
          ...n,
          slides: slidesId,
          sort_order: n.id === root.id ? order : n.sort_order,
        });

      for (const c of clone.components) rows.push(c);
    }

    if (!ids.length) return ids;

    setSlideNodes(slidesId, [...flatModels(), ...nodes]);
    setSlideComponents(slidesId, [
      ...(components.value.get(slidesId) ?? []),
      ...rows,
    ]);

    for (const n of nodes) sync.enqueueNode(n.id);
    for (const c of rows) sync.enqueueComponent(c.node, c.type);

    shared.settle();

    return ids;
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

    if (useSharedStore().loading(flattenTree(root))) {
      trees.value.set(slideId, buildTree(stripTree(flattenTree(root))));

      return;
    }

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

    useSharedStore().settle();
  }

  function writeComponentAt(slideIndex: number, component: ComponentModel) {
    const slideComponents = componentsAt(slideIndex);
    if (!slideComponents) return;

    const slideId = slides.value[slideIndex]?.id;

    if (slideId)
      history.capture(slideId, `component:${component.node}:${component.type}`);

    const index = toRaw(slideComponents).findIndex(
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
    if (isNodeLocked(located?.node) || !isTypeUnlocked(component.type)) return;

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
    useSharedStore().withContent(component, () =>
      updateComponent(component, undefined, true),
    );

  function updateStored(
    component: ComponentModel,
    located = locateNode(component.node),
  ) {
    if (isNodeLocked(located?.node) || !isTypeUnlocked(component.type)) return;

    writeStored(component, located);
  }

  function writeStored(component: ComponentModel, located: Located | null) {
    writeComponentAt(
      located?.slideIndex ?? currentSlidesIndex.value,
      component,
    );

    if (!located) return;

    if (componentData(component.type)?.pose)
      useSharedStore().placed(component, located.node);

    if (!sharesAny(component.type, located.node)) return;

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
    if (node.reference && !allSlidesLoaded.value) return DECK_LOADING;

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

  return {
    enterSlide,
    slideTransitions,
    goToSlide,
    onSlideEnter,
    onSlideLeave,
    whenEntered,
    seed,
    reseed,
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
    clockSpans,
    variablesByNode,
    builtins,
    selectedNodeIds,
    anchorId,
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
    withLivePeers,
    writeSlides,
    writeComponentAt,
    componentAt,
    fetchAllDecks,
    fetchDeck,
    insertNewDeck,
    fetchTemplates,
    insertFromTemplate,
    deleteDeck,
    updateDeckTitle,
    fetchAllSlides,
    insertNewSlides,
    applySlideOrder,
    deleteSlides,
    restoreSlide,
    reorderSlides,
    fetchAllNodes,
    createNode,
    addNode,
    importPlan,
    updateNode,
    deleteNodes,
    deleteSelectedNodes,
    selectNodes,
    selectionRoots,
    insertClones,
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
    nodeIndex,
    nextSlides,
    prevSlides,
  };
});
