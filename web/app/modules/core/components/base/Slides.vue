<template>
  <NodeComponentRow name="slides">
    <NodeComponentRowFieldRadio
      toggle-mode
      :value="value"
      :options="options"
      :disabled="isNodeLocked(props.node)"
      @update:value="commit"
    />
  </NodeComponentRow>
</template>

<script setup lang="ts">
const props = defineProps<{ node: Tree }>();

const ALL = "all";

const deck = useDeckStore();
const shared = useSharedStore();

const options = computed(() => [
  { value: ALL, label: ALL },
  ...deck.slides.map(({ id }, i) => ({ value: id, label: `${i + 1}` })),
]);

const on = computed(() => shared.slidesOf(props.node));

const value = computed(() =>
  on.value.length === deck.slides.length ? [ALL, ...on.value] : on.value,
);

function commit(next: string | string[]) {
  const had = value.value.includes(ALL);
  const has = next.includes(ALL);
  const every = deck.slides.map((s) => s.id);
  const picked = every.filter((id) => next.includes(id));

  void shared.setSlides(
    props.node.id,
    had === has ? picked : has ? every : [props.node.slides],
  );
}
</script>
