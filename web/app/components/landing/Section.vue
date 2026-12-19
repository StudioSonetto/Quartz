<template>
  <section ref="root">
    <div v-if="props.description || $slots.description" class="info">
      <h2 data-reveal class="title">{{ props.title }}/</h2>
      <p data-reveal class="description">
        <slot name="description">{{ props.description }}</slot>
      </p>
    </div>
    <slot />
  </section>
</template>

<style scoped lang="postcss">
section {
  @apply ui-section;

  .info {
    @apply mb-10 lg:mb-16;

    .title {
      @apply uppercase font-300 ui-text-6;
    }

    .description {
      @apply mt-4 text-light-200/60 ui-text-4 leading-relaxed;

      :slotted(a) {
        @apply underline underline-offset-4 transition-colors;
        @apply hover:text-light-200/80;
      }
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  title: string;
  description?: string;
}>();

useReveal(useTemplateRef<HTMLElement>("root"));
</script>
