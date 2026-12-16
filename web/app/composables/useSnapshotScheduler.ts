const atMostASecond = (...waits: (Promise<void> | null)[]) =>
  Promise.race([
    ...waits.filter((wait) => !!wait),
    new Promise<void>((resolve) => setTimeout(resolve, 1000)),
  ]);

export function useSnapshotScheduler() {
  const snapshots = useSnapshotsStore();
  const { slides: stale } = useStaleSnapshots();
  const { currentSlides, currentTree } = storeToRefs(useDeckStore());
  const { hasPending } = storeToRefs(useDeckSync());
  const { isDragging } = storeToRefs(useAtelierStore());
  const { onSlideLeave } = useDeckStore();
  const { atDefault, reset } = useAnimationState();

  const stops: (() => void)[] = [];
  let idleHandle: number | null = null;
  let running: Promise<void> | null = null;
  let cloned: Promise<void> | null = null;

  const shownStale = () => {
    const id = currentSlides.value?.id;

    return id && stale.has(id) ? id : null;
  };

  // Waits for edits to reach the save queue, and never captures mid-gesture.
  const due = computed(
    () =>
      !!shownStale() &&
      !hasPending.value &&
      !isDragging.value &&
      atDefault.value,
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

    let left = !atDefault.value;
    const unwatch = watch(atDefault, (now) => now || (left = true), {
      flush: "sync",
    });

    const clone = Promise.withResolvers<void>();

    cloned = clone.promise;

    running = useSnapshot()
      .capture(
        () => !left,
        () => {
          unwatch();
          clone.resolve();
        },
      )
      .then(
        // Re-marked only if the slide or Default was left, or failures loop.
        (done) => {
          if (!done && (left || currentSlides.value?.id !== id)) stale.add(id);
        },
        (error) => console.warn("Snapshot failed", error),
      )
      .finally(() => {
        unwatch();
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
      onSlideLeave(leave),
    );
  }

  function stop() {
    stops.splice(0).forEach((stop) => stop());
    cancel();
  }

  // Leaving: capture the shown slide now, but don't hold the route for long.
  function settle() {
    const pending = run(true);

    return pending && atMostASecond(pending);
  }

  function leave() {
    if (atDefault.value || !shownStale()) return;

    reset();

    const pending = run(true);

    return pending && atMostASecond(pending, cloned);
  }

  return { start, stop, settle };
}
