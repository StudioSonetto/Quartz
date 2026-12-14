<template>
  <div data-snapshot-ignore class="guides">
    <span
      v-for="(g, i) in guides"
      :key="i"
      class="guide"
      :class="g.axis === 'x' ? 'v' : 'h'"
      :style="lineStyle(g)"
    ></span>

    <span
      v-for="(g, i) in gaps"
      :key="`gap-${i}`"
      class="guide-gap"
      :class="g.axis"
      :style="gapStyle(g)"
    >
      <span class="guide-gap-label">{{ Math.round(g.to - g.from) }}</span>
    </span>
  </div>
</template>

<style scoped lang="postcss">
.guides {
  @apply absolute inset-0 z-99 pointer-events-none;

  .guide {
    @apply absolute bg-accent;
  }

  .guide.v {
    @apply w-px;
  }

  .guide.h {
    @apply h-px;
  }

  .guide-gap {
    @apply absolute bg-accent;
  }

  .guide-gap.x {
    @apply h-px;
  }

  .guide-gap.y {
    @apply w-px;
  }

  .guide-gap-label {
    @apply absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2;
    @apply px-1 border-rd bg-accent text-light-200 ui-text-3;
  }
}
</style>

<script setup lang="ts">
import type { GapMark, SnapLine } from "~/utils/snapping";

const { guides, gaps } = inject(snappingKey)!;
const { canvasSize } = storeToRefs(useAtelierStore());

// Guide positions are in canvas units; convert to % of the canvas box. When a
// line carries a `from`/`to` span (element-to-element) it is drawn only across
// that range; otherwise (canvas edges/centre) it spans the whole canvas.
function lineStyle(g: SnapLine) {
  const { width, height } = canvasSize.value;
  const upright = g.axis === "x";
  const length = upright ? height : width;
  const { from = 0, to = length } = g;
  const start = `${(from / length) * 100}%`;
  const size = `${((to - from) / length) * 100}%`;

  return {
    ...linePosition(g, canvasSize.value),
    ...(upright ? { top: start, height: size } : { left: start, width: size }),
  };
}

function gapStyle(g: GapMark) {
  const { width, height } = canvasSize.value;
  const alongX = g.axis === "x";
  const along = alongX ? width : height;
  const across = alongX ? height : width;
  const from = `${(g.from / along) * 100}%`;
  const length = `${((g.to - g.from) / along) * 100}%`;
  const at = `${(g.at / across) * 100}%`;

  return alongX
    ? { left: from, width: length, top: at }
    : { top: from, height: length, left: at };
}
</script>
