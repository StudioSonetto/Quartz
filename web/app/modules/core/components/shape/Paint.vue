<template>
  <svg
    class="element-paint"
    :viewBox="props.viewBox"
    preserveAspectRatio="none"
  >
    <path
      :d="props.d"
      :fill="props.fill"
      :stroke="props.stroke"
      :stroke-width="props.strokeWidth"
      :fill-rule="props.fillRule"
    />
  </svg>
</template>

<style scoped lang="postcss">
.element-paint {
  @apply absolute inset-0 w-full h-full overflow-visible pointer-events-none;
}
</style>

<script setup lang="ts">
const props = defineProps<{
  d: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  viewBox: string;
  fillRule?: FillRule;
}>();
</script>
