<template>
  <div v-if="canPlay" class="mode-label">
    <span v-if="resting" class="mode-label-default">Default</span>
    <button
      v-else
      class="mode-label-animate"
      aria-label="Back to Default"
      @click="reset"
    >
      Animate
      <span class="mode-label-time">
        {{ overrun ? "looping" : formatSeconds(shownTime) }}
      </span>
    </button>
  </div>
</template>

<style scoped lang="postcss">
.mode-label {
  @apply ml-auto ui-text-3;

  .mode-label-default {
    @apply py-1 opacity-60;
  }

  .mode-label-animate {
    @apply flex gap-1.5 px-2 py-1 border-none border-rd;
    @apply bg-accent text-light-200 cursor-pointer;
    @apply ui-text-3 hover:opacity-80 transition-opacity;
  }

  .mode-label-time {
    @apply tabular-nums;
  }
}
</style>

<script setup lang="ts">
const { resting, canPlay } = usePlayhead();
const { reset } = useAnimationState();
const rows = useDopesheetRows();
const { shownTime, overrun } = usePlayheadDisplay(() => rows.value);
</script>
