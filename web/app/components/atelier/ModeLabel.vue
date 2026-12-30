<template>
  <Transition name="fade-fast">
    <button
      v-if="shownState"
      class="mode-label"
      aria-label="Back to Default"
      @click="toDefault"
    >
      {{ stateLabel(shownState) }}
    </button>
  </Transition>
</template>

<style scoped lang="postcss">
.mode-label {
  @apply ml-auto px-2 py-1 border-none border-rd;
  @apply bg-accent text-light-200 cursor-pointer;
  @apply ui-text-3 hover:opacity-80 transition-opacity;
}
</style>

<script setup lang="ts">
const { toDefault, shownState } = useAnimationState();
</script>
