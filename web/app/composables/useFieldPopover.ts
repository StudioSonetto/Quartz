export function useFieldPopover(
  field: Readonly<Ref<HTMLElement | null>>,
  trigger: Readonly<Ref<HTMLElement | null>>,
  popover: Readonly<Ref<HTMLElement | null>>,
  away: string,
  place: (popover: HTMLElement, field: HTMLElement) => void,
) {
  const open = ref(false);
  const mounted = ref(false);

  const hidden = { opacity: 0, transform: away };

  function fade(frames: Keyframe[]) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    return popover.value?.animate(frames, {
      duration: still ? 0 : 150,
      easing: "ease-out",
    }).finished;
  }

  async function show() {
    open.value = mounted.value = true;
    await nextTick();

    if (!popover.value || !field.value) return;

    popover.value.togglePopover(true);
    place(popover.value, field.value);
    fade([hidden, {}]);
  }

  async function close() {
    if (!open.value) return;

    open.value = false;
    await fade([{}, hidden]);

    if (open.value) return;

    popover.value?.togglePopover(false);
    mounted.value = false;
  }

  function dismiss() {
    trigger.value?.focus();
    close();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;

    event.preventDefault();
    dismiss();
  }

  function onScroll(event: Event) {
    if ((event.target as Node).contains(field.value)) close();
  }

  watch(open, (isOpen, _, onCleanup) => {
    if (!isOpen) return;

    const stops = [
      onClickOutside(field, close),
      useEventListener(field, "keydown", onKeydown),
      useEventListener("scroll", onScroll, { capture: true, passive: true }),
      useEventListener("resize", close),
      useResizeObserver(popover, () => {
        if (popover.value && field.value) place(popover.value, field.value);
      }).stop,
    ];

    onCleanup(() => stops.forEach((stop) => stop()));
  });

  return { open, mounted, show, close, dismiss };
}
