<template>
  <p v-if="jumps" class="shared-place">
    Jumps here.
    <button @click="shared.makeGlide">Make it glide</button>
  </p>
</template>

<style scoped lang="postcss">
.shared-place {
  @apply mb-3 text-3 text-neutral-400;

  button {
    @apply text-accent-light underline cursor-pointer;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ type: ComponentType }>();

const deck = useDeckStore();
const shared = useSharedStore();

const jumps = computed(() => {
  const node = deck.soleSelected;

  return (
    !!node &&
    componentData(props.type)?.pose &&
    shared.isShared(node) &&
    shared.jumps(node, props.type)
  );
});
</script>
