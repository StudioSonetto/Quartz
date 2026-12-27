<template>
  <AtelierInspectorView name="Hierarchy">
    <ul
      class="tree"
      role="tree"
      tabindex="0"
      :aria-activedescendant="
        highlightedNodeId ? `node-${highlightedNodeId}` : undefined
      "
      @keydown="onKeydown"
      @focusin="onFocusin"
      @focusout="onFocusout"
      @pointerdown="onPointerdown"
    >
      <template v-if="currentTree && !isEmptyTree(currentTree)">
        <SharedSection :root="currentTree" />
        <Node
          :id="currentTree.id"
          data-path="root"
          data-type="core.group"
          :node="currentTree"
          class="tree-appear"
        />
      </template>
      <template v-else>
        <li
          v-for="bar in [
            'w-3/5',
            'w-[45%] animate-delay-150',
            'w-[70%] animate-delay-300',
            'w-[35%] animate-delay-450',
          ]"
          :key="bar"
          class="tree-skeleton"
        >
          <div class="animate-pulse" :class="bar" />
        </li>
      </template>
    </ul>
  </AtelierInspectorView>
</template>

<style scoped lang="postcss">
.tree {
  @apply list-none flex-1 min-h-0 ui-scroll;

  &:focus-visible {
    @apply outline-none;
  }

  .tree-appear {
    @apply animate-fade-in animate-duration-150;
  }

  .tree-skeleton {
    @apply p-2;

    div {
      @apply h-3 rounded bg-light-200/10;
    }
  }
}
</style>

<script setup lang="ts">
import SharedSection from "./SharedSection.vue";

const { currentTree } = storeToRefs(useDeckStore());
const { highlightedNodeId } = storeToRefs(useAtelierStore());
const { onKeydown, onFocusin, onFocusout, onPointerdown } = useTreeKeyboard();
</script>
