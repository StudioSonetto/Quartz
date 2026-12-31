const SWIPE_PX = 50;

export function usePresentationControls(
  enabled: () => boolean,
  onEscape?: () => void,
) {
  const deck = useDeckStore();

  deck.slideTransitions = true;
  onScopeDispose(() => {
    deck.slideTransitions = false;
    usePlayhead().carryLoops([]);
  });

  const { currentTree, clockSpans } = storeToRefs(deck);
  const { fireTree, hasAction } = useEventDispatch();

  useEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (!enabled()) return;

    const combo = eventToCombo(event);

    if (fireTree(currentTree.value, "key", combo))
      return event.preventDefault();
    if (combo === "escape") return onEscape?.();
    if (combo === "arrowleft") return deck.prevSlides();
    if (["enter", " ", "arrowright"].includes(combo)) return deck.nextSlides();
  });

  onScopeDispose(
    deck.onSlideEnter((tree) => {
      if (!enabled()) return;

      fireTree(tree, "enter");

      // A slide wired to start on a trigger is left to that trigger.
      if (clockSpans.value.length && !hasAction(tree, "animate"))
        usePlayhead().play();
    }),
  );

  let touched = false;
  let swipe: { x: number; y: number } | undefined;

  useEventListener(
    window,
    "pointerdown",
    (event: PointerEvent) => {
      touched = event.pointerType === "touch";
    },
    { capture: true },
  );

  return {
    click: () => enabled() && !touched && deck.prevSlides(),
    touchstart: ({ touches }: TouchEvent) => {
      const [touch] = touches;
      const zoomed = (window.visualViewport?.scale ?? 1) > 1;

      swipe =
        touch && touches.length === 1 && !zoomed
          ? { x: touch.clientX, y: touch.clientY }
          : undefined;
    },
    touchend: ({ changedTouches }: TouchEvent) => {
      const from = swipe;
      const to = changedTouches[0];

      swipe = undefined;

      if (!enabled() || !from || !to) return;

      const x = to.clientX - from.x;
      const y = to.clientY - from.y;

      if (Math.abs(x) < SWIPE_PX || Math.abs(x) <= Math.abs(y)) return;

      if (x < 0) deck.nextSlides();
      else deck.prevSlides();
    },
    contextmenu: (event: MouseEvent) => {
      event.preventDefault();

      if (enabled() && !touched) deck.nextSlides();
    },
  };
}
