<template>
  <div class="tooltip">
    <slot />
    <span :class="placement">{{ description }}</span>
  </div>
</template>

<style scoped lang="postcss">
.tooltip {
  @apply relative;

  span {
    @apply ui-tooltip absolute left-1/2 -translate-x-1/2 z-99;
    @apply font-normal text-center opacity-0 invisible transition-opacity;

    &.up {
      @apply bottom-full mb-3;
    }

    &.down {
      @apply top-full mt-3;
    }
  }

  &:hover span {
    @apply opacity-100 visible;
  }
}
</style>

<script setup lang="ts">
const { description, placement = "up" } = defineProps<{
  description: string;
  placement?: "up" | "down";
}>();
</script>
