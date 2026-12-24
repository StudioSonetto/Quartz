<template>
  <span ref="tooltip" popover="manual" role="tooltip" class="button-tooltip">
    {{ text }}
  </span>
</template>

<style scoped lang="postcss">
.button-tooltip {
  @apply ui-tooltip fixed inset-auto border-none text-light-200;
  @apply first-letter:uppercase;

  &:popover-open {
    animation: button-tooltip-in 150ms 300ms ease-out backwards;
  }
}

@keyframes button-tooltip-in {
  from {
    opacity: 0;
  }
}
</style>

<script setup lang="ts">
const tooltip = useTemplateRef<HTMLElement>("tooltip");
const view = useParentElement();
const text = ref("");
let hovered: HTMLElement | null = null;

function hide() {
  tooltip.value?.togglePopover(false);
}

async function onPointerOver(event: PointerEvent) {
  const button = (event.target as Element).closest("button");

  if (button === hovered) return;

  hide();
  hovered = button;

  const label =
    button?.closest<HTMLElement>("[data-tooltip]")?.dataset.tooltip ??
    button?.getAttribute("aria-label");

  if (!button || !label) return;

  text.value = label;
  await nextTick();

  const el = tooltip.value;

  if (!el || hovered !== button || !button.isConnected) return;

  el.togglePopover(true);
  placeAbove(el, button);
}

useEventListener(view, "pointerover", onPointerOver);
useEventListener(view, ["pointerdown", "scroll"], hide);
useEventListener(view, "pointerleave", () => {
  hide();
  hovered = null;
});
</script>
