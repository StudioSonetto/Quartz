<template>
  <li class="shared-section" role="none">
    <h4>Shared</h4>
    <ul ref="rows" role="group" class="shared-rows">
      <Node v-for="node in present" :key="node.id" :node="node" />
    </ul>
    <p v-if="!list.length" class="shared-hint">
      Drag something here to show it on every slide.
    </p>
    <div
      v-for="entry in list.filter((e) => !e.here)"
      :key="entry.reference"
      class="shared-away"
    >
      <span>{{ entry.node.name }}</span>
      <NodeSharedEye :entry="entry" />
    </div>
  </li>
</template>

<style scoped lang="postcss">
.shared-section {
  @apply relative list-none pb-3 mb-3;
  @apply border-solid border-0 border-b-1 border-dark-200;

  h4 {
    @apply ui-text-3 font-300 opacity-60 px-2 pb-2;
  }

  .shared-rows {
    @apply list-none min-h-8;
  }

  .shared-hint {
    @apply absolute inset-x-2 top-6 ui-text-3 opacity-60 pointer-events-none;
  }

  .shared-away {
    @apply flex items-center justify-between w-full px-2 py-2 mb-3;
    @apply ui-text-3 text-light-200;

    span {
      @apply opacity-40 truncate;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ root: Tree }>();

const { list } = storeToRefs(useSharedStore());
const rows = ref<HTMLElement>();
const present = useNodeList(rows, () => props.root, true);
</script>
