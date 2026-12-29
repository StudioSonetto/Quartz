interface Deck {
  seed: Ref<number>;
  slides: Ref<SlidesModel[]>;
  currentSlideId: Ref<string | null>;
  currentSlidesIndex: Ref<number>;
  currentTree: Ref<Tree | undefined>;
  currentComponents: Ref<ComponentModel[] | undefined>;
  treeAt: (index: number) => Tree | undefined;
  componentsAt: (index: number) => ComponentModel[] | undefined;
}

export function useSlideNavigation({
  seed,
  slides,
  currentSlideId,
  currentSlidesIndex,
  currentTree,
  currentComponents,
  treeAt,
  componentsAt,
}: Deck) {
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

  function goToSlide(index: number, drawn?: number) {
    const target = slides.value[index];

    if (!target) return arrived;

    const turn = ++navigating;

    if (target.id === currentSlideId.value) {
      if (drawn !== undefined) seed.value = drawn;

      return arrived;
    }

    const held = [...slideLeaveHooks].flatMap((hook) => hook() ?? []);

    if (held.length)
      arrived = Promise.all(held).then(() => {
        if (turn === navigating) return showSlide(target.id, turn, drawn);
      });
    else showSlide(target.id, turn, drawn);

    return arrived;
  }

  function showSlide(
    id: string,
    turn: number,
    drawn?: number,
  ): Promise<unknown> | undefined {
    const index = slides.value.findIndex((s) => s.id === id);

    if (index === -1) return;

    const next = treeAt(index);
    const sides = (): [SlideSide, SlideSide] => [
      { tree: currentTree.value, components: currentComponents.value },
      { tree: treeAt(index), components: componentsAt(index) },
    ];
    const plan =
      slideTransitions.value &&
      next?.id &&
      "startViewTransition" in document &&
      slidePlan(...sides());
    const change = () => {
      if (turn !== navigating) return;

      if (currentSlideId.value !== id) {
        const { hold, end } = useSlideGlide();

        if (plan && plan.glides.size && currentTree.value)
          hold(plan.glides, currentTree.value, currentComponents.value ?? []);
        else end();

        if (slideTransitions.value && !inDiscordActivity())
          usePlayhead().carryLoops(loopingPairs(...sides()));
      }

      currentSlideId.value = id;

      if (drawn !== undefined) seed.value = drawn;
    };

    if (plan)
      return (arrived = playSlideTransition(
        plan,
        index < currentSlidesIndex.value,
        change,
      ).catch((err) => {
        if (err?.name !== "AbortError") console.error(err);
        change();
        if (currentSlideId.value === id) useSlideGlide().end();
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

  function nextSlides() {
    return goToSlide(currentSlidesIndex.value + 1);
  }

  function prevSlides() {
    return goToSlide(currentSlidesIndex.value - 1);
  }

  return {
    onSlideEnter,
    onSlideLeave,
    slideTransitions,
    goToSlide,
    enterSlide,
    whenEntered,
    nextSlides,
    prevSlides,
  };
}
