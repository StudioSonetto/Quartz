<template>
  <TransitionGroup name="fade-fast">
    <div
      v-for="[id, box] in rects"
      :key="id"
      data-snapshot-ignore
      class="node-outline"
      :class="{ 'node-outline-shared': shared.has(id) }"
      :style="{
        left: `${box.left + box.width / 2}px`,
        top: `${box.top + box.height / 2}px`,
        width: `${box.size.width}px`,
        height: `${box.size.height}px`,
        borderRadius: `${box.radius}px`,
        transform: `translate(-50%, -50%) rotate(${box.angle}deg)`,
      }"
    >
      <span v-if="shared.has(id)" class="node-outline-label">Every slide</span>
    </div>
  </TransitionGroup>
</template>

<style scoped lang="postcss">
.node-outline {
  @apply absolute z-40 pointer-events-none;
  @apply outline outline-2 outline-accent;

  &.node-outline-shared {
    @apply outline-accent-light;
  }

  .node-outline-label {
    @apply absolute left-0 bottom-full mb-1 px-1 border-rd-sm;
    @apply ui-text-3 bg-accent-light text-dark-900;
  }
}
</style>

<script setup lang="ts">
const { rects } = inject(nodeRectsKey)!;

const deck = useDeckStore();
const { isShared } = useSharedStore();

const shared = computed(
  () =>
    new Set(
      [...rects.value.keys()].filter((id) => {
        const node = deck.getNodeAsTree(id);

        return !!node && isShared(node);
      }),
    ),
);
</script>
