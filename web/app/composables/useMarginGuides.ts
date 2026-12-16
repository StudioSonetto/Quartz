import { clamp } from "@vueuse/core";

export function useMarginGuides() {
  const deck = useDeckStore();
  const { canvasSize } = storeToRefs(useAtelierStore());

  const { getStoredComponent } = useNodeComponents();

  const layout = computed(() =>
    getStoredComponent(deck.currentTree?.id ?? "", "core.layout"),
  );

  const margins = computed(() => readMarginGuides(layout.value?.data));
  const lines = computed(() => marginLines(margins.value, canvasSize.value));

  function set(patch: Partial<MarginGuides>) {
    if (!layout.value) return;

    deck.updateStored(
      withData(layout.value, { guides: { ...margins.value, ...patch } }),
    );
  }

  function setMargin(side: MarginSide, value: number) {
    const patch: Partial<MarginGuides> = {};

    for (const s of margins.value.linked ? MARGIN_SIDES : [side])
      patch[s] = clamp(Math.round(value), 0, maxMargin(s, canvasSize.value));

    set(patch);
  }

  return { margins, lines, set, setMargin };
}
