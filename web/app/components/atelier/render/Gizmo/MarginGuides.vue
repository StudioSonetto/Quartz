<template>
  <template v-if="editing && activeTool === 'select'">
    <div
      v-for="line in lines"
      :key="line.side"
      data-snapshot-ignore
      class="margin-guide-grip"
      :class="line.axis"
      :style="linePosition(line, canvasSize)"
      @pointerdown="onPointerDown($event, line)"
    ></div>
  </template>
  <Transition name="fade-fast">
    <div v-if="visible" data-snapshot-ignore class="margin-guide-lines">
      <div
        v-for="line in lines"
        :key="line.side"
        class="margin-guide-line"
        :class="[
          line.axis,
          { 'margin-guide-snapped': snappedSides.includes(line.side) },
        ]"
        :style="linePosition(line, canvasSize)"
      >
        <span v-if="dragged === line.side" class="margin-guide-label">
          {{ margins[line.side] }}
        </span>
      </div>
    </div>
  </Transition>
</template>

<style scoped lang="postcss">
.margin-guide-grip {
  @apply absolute touch-none;

  &.x {
    @apply inset-y-0 w-2 -translate-x-1/2 cursor-ew-resize;
  }

  &.y {
    @apply inset-x-0 h-2 -translate-y-1/2 cursor-ns-resize;
  }
}

.margin-guide-lines {
  @apply absolute inset-0 z-40 pointer-events-none;

  .margin-guide-line {
    @apply absolute border-0 border-solid border-accent/60;
  }

  .margin-guide-line.margin-guide-snapped {
    @apply border-accent;
  }

  .margin-guide-line.x {
    @apply inset-y-0 border-l-2 -translate-x-1/2;
  }

  .margin-guide-line.y {
    @apply inset-x-0 border-t-2 -translate-y-1/2;
  }

  .margin-guide-label {
    @apply absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2;
    @apply px-1 border-rd bg-accent text-light-200 ui-text-3;
  }
}
</style>

<script setup lang="ts">
const atelier = useAtelierStore();
const { canvasSize, activeTool, activeTab } = storeToRefs(atelier);
const { soleSelected } = storeToRefs(useDeckStore());
const { margins, lines, setMargin } = useMarginGuides();
const { scale } = useCanvasScale();
const { start } = usePointerDrag();
const { snappedSides, gesture } = inject(snappingKey)!;

const editing = computed(
  () =>
    activeTab.value === "editor" &&
    soleSelected.value?.path === ROOT_PATH &&
    atelier.isComponentOpen(soleSelected.value.id, "layout"),
);

const visible = computed(
  () => margins.value.show && (!!gesture.value || editing.value),
);

const dragged = ref<MarginSide | null>(null);

function onPointerDown(event: PointerEvent, { side, axis, pos }: MarginLine) {
  if (event.button) return;

  event.preventDefault();
  dragged.value = side;

  start(
    "Move Guide",
    (ev) => {
      const moved =
        axis === "x"
          ? (ev.clientX - event.clientX) * scale().x
          : (ev.clientY - event.clientY) * scale().y;

      setMargin(side, marginAt(side, pos + moved, canvasSize.value));
    },
    () => (dragged.value = null),
  );
}
</script>
