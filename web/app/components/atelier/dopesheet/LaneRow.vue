<template>
  <div class="lane-row">
    <div class="lane-row-label">
      <slot name="label" />
    </div>
    <div class="lane-row-time">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="postcss">
.lane-row {
  @apply flex h-8;
  @apply hover:bg-light-200/5 transition-colors duration-150;

  .lane-row-label {
    @apply flex items-center gap-2 shrink-0 min-w-0;
    @apply w-[var(--dopesheet-label)] px-5;
    @apply ui-text-3;
  }

  .lane-row-time {
    @apply relative flex-1 min-w-0 mx-[var(--dopesheet-pad)];
  }
}
</style>
