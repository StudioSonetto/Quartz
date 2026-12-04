export function useSnapshotScheduler() {
  const snapshots = useSnapshotsStore();
  const { slides: stale } = useStaleSnapshots();
  const { currentSlides, currentTree } = storeToRefs(useDeckStore());
  const { hasPending } = storeToRefs(useDeckSync());
  const { isDragging } = storeToRefs(useAtelierStore());

  const stops: (() => void)[] = [];
  let idleHandle: number | null = null;
  let running: Promise<void> | null = null;

  const shownStale = () => {
    const id = currentSlides.value?.id;

    return id && stale.has(id) ? id : null;
  };

  // Waits for edits to reach the save queue, and never captures mid-gesture.
  const due = computed(
    () => !!shownStale() && !hasPending.value && !isDragging.value,
  );

  // A slide with no snapshot yet, such as one made by the Claude connector.
  const unsnapped = computed(() => {
    const slides = currentSlides.value;
    const tree = currentTree.value;

    return slides &&
      tree &&
      !isEmptyTree(tree) &&
      snapshots.listed(slides.deck) &&
      !snapshots.snapshotUrl(slides.id)
      ? slides.id
      : null;
  });

  function run(force = false) {
    cancel();

    const id = shownStale();

    if (running || !id || !(force || due.value)) return running;

    stale.delete(id);

    running = useSnapshot()
      .capture()
      .then(
        // Re-marked only if the slide was left, so a failing slide can't loop.
        (done) => {
          if (!done && currentSlides.value?.id !== id) stale.add(id);
        },
        (error) => console.warn("Snapshot failed", error),
      )
      .finally(() => {
        running = null;

        if (due.value) schedule();
      });

    return running;
  }

  function schedule() {
    if (idleHandle !== null) return;

    idleHandle =
      "requestIdleCallback" in window
        ? (requestIdleCallback(() => run(), {
            timeout: 5000,
          }) as unknown as number)
        : (setTimeout(() => run(), 3000) as unknown as number);
  }

  function cancel() {
    if (idleHandle === null) return;

    if ("cancelIdleCallback" in window) cancelIdleCallback(idleHandle);
    else clearTimeout(idleHandle);

    idleHandle = null;
  }

  function start() {
    stops.push(
      watch(due, (now) => now && schedule(), { immediate: true }),
      watch(unsnapped, (id) => id && stale.add(id), {
        immediate: true,
      }),
    );
  }

  function stop() {
    stops.splice(0).forEach((stop) => stop());
    cancel();
  }

  // Leaving: capture the shown slide now, but don't hold the route for long.
  function settle() {
    const pending = run(true);

    if (!pending) return;

    return Promise.race([
      pending,
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  }

  return { start, stop, settle };
}
