import type { FetchError } from "ofetch";

export const useDeckSync = defineStore("deck-sync", () => {
  const apiFetch = useRequestFetch();

  // Discord passes can't write, so nothing gets queued inside the activity.
  const readOnly = computed(
    () => inDiscordActivity() || useDeckStore().visitor,
  );

  const dirtyNodes = ref<Set<string>>(new Set());
  const deletedNodes = ref<DeleteNode[]>([]);
  const dirtyComponents = ref<Set<string>>(new Set());
  const deletedComponents = ref<Set<string>>(new Set());

  const inFlight = new Set<string>();
  const echoes = ownWrites();

  const status = ref<SaveStatus>("idle");
  const flushing = ref(false);

  let backoff = 0;
  let again = false;

  const hasPending = computed(
    () =>
      dirtyNodes.value.size > 0 ||
      deletedNodes.value.length > 0 ||
      dirtyComponents.value.size > 0 ||
      deletedComponents.value.size > 0,
  );

  function isBusy(key: string): boolean {
    return (
      dirtyNodes.value.has(key) ||
      dirtyComponents.value.has(key) ||
      deletedComponents.value.has(key) ||
      inFlight.has(key)
    );
  }

  function staleSlideOf(node: string) {
    const slide = useDeckStore().nodeIndex.get(node)?.slides;

    if (slide) useStaleSnapshots().slides.add(slide);
  }

  function enqueueNode(id: string) {
    if (readOnly.value) return;

    staleSlideOf(id);
    dirtyNodes.value.add(id);

    scheduleFlush();
  }

  function enqueueComponent(node: string, type: string) {
    if (readOnly.value) return;

    const key = componentKey(node, type);

    staleSlideOf(node);
    deletedComponents.value.delete(key);
    dirtyComponents.value.add(key);

    scheduleFlush();
  }

  function enqueueComponentDelete(node: string, type: string) {
    if (readOnly.value) return;

    const key = componentKey(node, type);

    staleSlideOf(node);
    dirtyComponents.value.delete(key);
    deletedComponents.value.add(key);

    scheduleFlush();
  }

  function dropNode(id: string) {
    dirtyNodes.value.delete(id);

    for (const keys of [dirtyComponents.value, deletedComponents.value])
      for (const key of [...keys])
        if (key.startsWith(`${id}:`)) keys.delete(key);
  }

  function dropSlide(slideId: string) {
    deletedNodes.value = deletedNodes.value.filter((d) => d.slides !== slideId);
  }

  function enqueueDelete(del: DeleteNode, nodeId: string) {
    if (readOnly.value) return;

    dropNode(nodeId);
    echoes.sent([nodeId]);

    useStaleSnapshots().slides.add(del.slides);
    deletedNodes.value.push({ ...del, id: nodeId });

    scheduleFlush();
  }

  // Call once the new state is in the store.
  function enqueueChanges(ops: OutboxOps) {
    for (const { id, ...del } of ops.deletes) enqueueDelete(del, id);
    for (const id of ops.nodes) enqueueNode(id);
    for (const c of ops.components) enqueueComponent(c.node, c.type);
    for (const c of ops.componentDeletes)
      enqueueComponentDelete(c.node, c.type);
  }

  const scheduleFlush = useDebounceFn(() => flush(), 1500);

  function currentSnapshot(): OutboxSnapshot {
    return {
      dirtyNodes: [...dirtyNodes.value],
      deletedNodes: [...deletedNodes.value],
      dirtyComponents: [...dirtyComponents.value],
      deletedComponents: [...deletedComponents.value],
    };
  }

  function buildPayloadFor(snapshot: OutboxSnapshot) {
    const store = useDeckStore();
    const rows = indexComponents([...store.components.values()].flat());

    return buildSavePayload(
      snapshot,
      (id) => store.getNodeById(id),
      (key) => rows.get(key),
    );
  }

  async function flush(): Promise<void> {
    if (flushing.value) {
      again = true;

      return;
    }

    if (!hasPending.value) return;

    again = false;

    const snapshot = currentSnapshot();
    const payload = buildPayloadFor(snapshot);

    clearFlushed(snapshot);

    if (isEmptyPayload(payload)) {
      status.value = hasPending.value ? "saving" : "saved";

      return;
    }

    for (const keys of [
      snapshot.dirtyNodes,
      snapshot.dirtyComponents,
      snapshot.deletedComponents,
    ]) {
      for (const key of keys) inFlight.add(key);

      echoes.sent(keys);
    }

    flushing.value = true;
    status.value = "saving";

    const unsent = splitPayload(
      payload,
      (id) => !!useDeckStore().nodeIndex.get(id)?.reference,
    );

    try {
      while (unsent.length) {
        await apiFetch("/api/nodes/save", { method: "POST", body: unsent[0] });
        unsent.shift();
      }

      backoff = 0;

      status.value = hasPending.value ? "saving" : "saved";

      if (again) setTimeout(flush);
      else if (hasPending.value) scheduleFlush();
    } catch (err) {
      const code =
        (err as FetchError)?.statusCode ??
        (err as FetchError)?.response?.status;

      const retryable = !code || code >= 500 || [401, 408, 429].includes(code);

      if (!retryable) {
        status.value = "error";

        restoreSnapshot(payloadKeys(unsent.slice(1)));
        useAtelierStore().showNotice("Some changes couldn't be saved");

        if (hasPending.value) scheduleFlush();

        return;
      }

      restoreSnapshot(payloadKeys(unsent));

      status.value =
        typeof navigator !== "undefined" && navigator.onLine === false
          ? "offline"
          : "error";

      backoff = Math.min(backoff ? backoff * 2 : 2000, 30000);

      setTimeout(() => flush(), backoff);
    } finally {
      inFlight.clear();
      flushing.value = false;
    }
  }

  // Saves everything now and waits; false if something couldn't be saved.
  async function settle() {
    while (flushing.value || hasPending.value) {
      if (flushing.value) await until(flushing).toBe(false);
      else await flush();

      if (status.value === "error" || status.value === "offline") return false;
    }

    return true;
  }

  function flushBeacon(): boolean {
    if (!hasPending.value) return true;

    const payload = buildPayloadFor(currentSnapshot());

    if (isEmptyPayload(payload)) return true;

    const blob = new Blob([JSON.stringify(payload)], {
      type: "application/json",
    });

    return navigator.sendBeacon("/api/nodes/save", blob);
  }

  function clearFlushed(snapshot: OutboxSnapshot) {
    for (const id of snapshot.dirtyNodes) dirtyNodes.value.delete(id);
    for (const key of snapshot.dirtyComponents)
      dirtyComponents.value.delete(key);

    for (const key of snapshot.deletedComponents)
      deletedComponents.value.delete(key);

    deletedNodes.value = deletedNodes.value.filter(
      (d) => !snapshot.deletedNodes.includes(d),
    );
  }

  function restoreSnapshot(snapshot: OutboxSnapshot) {
    for (const id of snapshot.dirtyNodes) dirtyNodes.value.add(id);

    for (const key of snapshot.dirtyComponents) {
      if (!deletedComponents.value.has(key)) dirtyComponents.value.add(key);
    }
    for (const key of snapshot.deletedComponents) {
      if (!dirtyComponents.value.has(key)) deletedComponents.value.add(key);
    }

    for (const d of snapshot.deletedNodes) {
      if (!deletedNodes.value.includes(d)) deletedNodes.value.push(d);
    }
  }

  return {
    readOnly,
    status,
    flushing,
    hasPending,
    isBusy,
    isOwnEcho: echoes.take,
    enqueueNode,
    enqueueComponent,
    enqueueComponentDelete,
    enqueueDelete,
    enqueueChanges,
    dropNode,
    dropSlide,
    flush,
    flushBeacon,
    settle,
  };
});
