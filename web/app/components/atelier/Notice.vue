<template>
  <Transition name="atelier-notice">
    <div
      v-if="atelier.notice"
      class="atelier-notice"
      :class="{ 'atelier-notice-interactive': atelier.noticeAction }"
      role="status"
    >
      <span>{{ atelier.notice }}</span>
      <button
        v-if="atelier.noticeAction"
        class="atelier-notice-action"
        @click="act"
      >
        {{ atelier.noticeAction.label }}
      </button>
    </div>
  </Transition>
</template>

<style scoped lang="postcss">
.atelier-notice {
  @apply fixed bottom-6 left-1/2 -translate-x-1/2 z-50 ui-text-3;
  @apply flex items-center gap-4;
  @apply px-4 py-2 bg-dark-900 text-light-200 pointer-events-none;
  @apply border-solid border-2 border-dark-200 border-rd;

  .atelier-notice-action {
    @apply text-accent-light underline cursor-pointer;
  }
}

.atelier-notice-interactive {
  @apply pointer-events-auto;
}

.atelier-notice-enter-active,
.atelier-notice-leave-active {
  transition: opacity 0.15s;
}

.atelier-notice-enter-from,
.atelier-notice-leave-to {
  opacity: 0;
}
</style>

<script setup lang="ts">
const atelier = useAtelierStore();

function act() {
  const action = atelier.noticeAction;

  atelier.notice = null;
  atelier.noticeAction = null;
  action?.run();
}
</script>
