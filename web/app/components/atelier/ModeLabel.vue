<template>
  <Transition name="fade-fast">
    <div v-if="canPlay || shownState" class="mode-label">
      <Transition name="mode-label-swap" mode="out-in">
        <span v-if="resting && !shownState" class="mode-label-default">
          {{ DEFAULT_NAME }}
        </span>
        <button
          v-else
          :key="shownState"
          class="mode-label-animate"
          aria-label="Back to Default"
          @click="toDefault"
        >
          <template v-if="shownState">{{ stateLabel(shownState) }}</template>
          <template v-else>
            Animate
            <span class="mode-label-time">
              {{ overrun ? "looping" : formatSeconds(shownTime) }}
            </span>
          </template>
        </button>
      </Transition>
    </div>
  </Transition>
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

  .mode-label-swap-enter-active,
  .mode-label-swap-leave-active {
    @apply transition-opacity duration-100;
  }

  .mode-label-swap-enter-from,
  .mode-label-swap-leave-to {
    @apply opacity-0!;
  }
}
</style>

<script setup lang="ts">
const { resting, canPlay } = usePlayhead();
const { toDefault, shownState } = useAnimationState();
const rows = useDopesheetRows();
const { shownTime, overrun } = usePlayheadDisplay(() => rows.value);
</script>
