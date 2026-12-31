<template>
  <Transition name="unfold">
    <div v-if="props.show" class="unfold">
      <div>
        <p class="poll-hint" :class="{ 'poll-hint-issue': props.issue }">
          <slot />
        </p>
      </div>
    </div>
  </Transition>
</template>

<style scoped lang="postcss">
.poll-hint {
  @apply mb-3 text-3 leading-4 text-neutral-400;

  &.poll-hint-issue {
    @apply text-red-400;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ show: boolean; issue?: boolean }>();
</script>
