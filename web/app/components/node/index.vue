<template>
  <li
    class="node"
    :class="{ 'node-locked': locked }"
    role="none"
    :data-node-type="props.node.type"
    :data-node-id="props.node.id"
  >
    <div
      class="node-item"
      :id="`node-${props.node.id}`"
      role="treeitem"
      :aria-selected="isSelected"
      :aria-expanded="props.node.children.length ? isOpen : undefined"
      :class="{ selected: isSelected, hovering: isHovering }"
      @click="onSelect(props.node, $event)"
      @dblclick="toggleGroup"
      @contextmenu="onContextMenu"
    >
      <div class="flex items-center w-full">
        <div
          :class="[nodeIcon, { '-rotate-90': isGroup && !isOpen }]"
          class="node-icon"
        ></div>
        <input
          maxlength="30"
          @keydown.enter.esc.prevent="
            ($event.target as HTMLInputElement).blur()
          "
          v-model.lazy="nodeName"
          :style="isSelected ? 'width: 100%' : `width: ${nodeName.length}ch`"
          :class="{ 'text-dark-900': isSelected }"
          class="name"
        />
      </div>
      <div
        v-if="link"
        class="reference"
        role="img"
        :title="link.title"
        :aria-label="link.title"
      >
        <div class="i-carbon-link"></div>
        {{ link.count }}
      </div>
      <button
        v-if="!isRoot"
        class="node-lock"
        :title="lockTitle"
        :aria-label="lockTitle"
        @click.stop="toggleLock"
      >
        <div :class="locked ? 'i-carbon-locked' : 'i-carbon-unlocked'"></div>
      </button>
      <NodeSharedEye v-if="entry" :entry="entry" />
    </div>
    <ul
      ref="nested"
      v-if="node.children"
      v-show="isOpen"
      role="group"
      :data-type="node.type"
    >
      <Node
        v-for="child in children"
        :key="child.id"
        :node="child"
        @keydown.delete.stop="handleDelete"
      />
    </ul>
    <ul v-if="away.length" v-show="isOpen" role="group">
      <li v-for="item in away" :key="item.reference" class="node-away">
        <span>{{ item.node.name }}</span>
        <NodeSharedEye :entry="item" />
      </li>
    </ul>
  </li>
</template>

<style scoped lang="postcss">
.node {
  > .node-item {
    @apply flex items-center justify-between;
    @apply w-full px-2 py-2 mb-3 border-rd relative;
    @apply ui-text-3 text-light-200 transition-colors cursor-pointer;

    .node-icon {
      @apply flex-shrink-0 ui-text-4 mr-2.5;
      @apply pointer-events-none transition-transform;
    }

    .name {
      @apply p-0 border-none bg-transparent cursor-pointer;
      @apply text-nowrap;
    }

    .reference {
      @apply flex items-center gap-1 flex-shrink-0 mx-2;
      @apply ui-text-3 opacity-60;
    }

    &:hover:not(.selected),
    &.hovering:not(.selected) {
      @apply bg-light-200/5;
    }

    &.selected {
      @apply bg-light-200 text-dark-900;

      .name,
      .node-lock {
        @apply text-dark-900;
      }
    }
  }

  .node-lock {
    @apply text-light-200 opacity-0 cursor-pointer;
    @apply [transition-property:color,opacity] duration-150;

    div {
      @apply ui-text-4;
    }
  }

  > .node-item:hover .node-lock,
  > .node-item.selected .node-lock,
  .node-lock:focus-visible {
    @apply opacity-100;
  }

  &.node-locked > .node-item {
    > :not(.node-lock) {
      @apply opacity-60;
    }

    > .node-lock {
      @apply opacity-100;
    }
  }

  .node-away {
    @apply flex items-center justify-between px-2 py-2 mb-3;
    @apply ui-text-3 text-light-200;

    span {
      @apply opacity-40 truncate;
    }
  }

  ul {
    @apply list-none ml-6;
  }
}
</style>

<script setup lang="ts">
const deck = useDeckStore();
const { updateNode } = deck;
const shared = useSharedStore();
const { run } = useCommands();
const { isSelected: isNodeSelected } = useDeckStore();
const atelier = useAtelierStore();
const { highlightedNodeId } = storeToRefs(atelier);
const { select, toggle, range } = useNodeSelection();

const props = defineProps<{
  node: Tree;
}>();

const nodeName = computed({
  get() {
    return props.node.name;
  },
  set(value) {
    if (value.length > 30 || !value.length) return;

    updateNode(props.node.id, { name: value });
  },
});

const nodeIcon = computed(
  () => getNodeType(props.node.type)?.icon ?? "i-carbon-help",
);

const isSelected = computed(() => isNodeSelected(props.node.id));
const isRoot = computed(() => props.node.path === ROOT_PATH);

const locked = computed(() => isNodeLocked(props.node));

const lockTitle = computed(() => (locked.value ? "Unlock" : "Lock"));

function toggleLock() {
  updateNode(props.node.id, { locked: !locked.value });
}

const isGroup = computed(() => {
  return props.node.type === "core.group";
});
const isOpen = computed(() => !atelier.isCollapsed(props.node.id));
const isHovering = computed(() => highlightedNodeId.value === props.node.id);

const nested = ref<HTMLUListElement>();

const children = useNodeList(nested, () => props.node);

const entry = computed(() =>
  shared.isSharedTop(props.node) ? shared.entryOf(props.node) : undefined,
);

// Nodes other slides show and this one hides.
const away = computed(() =>
  isRoot.value ? shared.list.filter((e) => !e.here) : [],
);

const link = computed(() => {
  const { reference } = props.node;
  const total = deck.slides.length;

  if (isRoot.value || !reference) return;

  if (entry.value) {
    const shown = entry.value.slides.length;

    return {
      count: shown === total ? "all" : `${shown}/${total}`,
      title: `Linked as ${reference}, on ${shown} of ${total} slides`,
    };
  }

  // What is inside a node on every slide follows it, so only the top says so.
  if (shared.isShared(props.node)) return;

  const count = shared.linkCount(props.node);

  return {
    count,
    title: `Linked as ${reference}, on ${count} of ${total} slides`,
  };
});

function onSelect(node: Tree, event: MouseEvent) {
  if (event.shiftKey) return range(node);
  if (event.metaKey || event.ctrlKey) return toggle(node);

  select(node, { handOffFocus: !isEditableTarget(event.target) });
}

function onContextMenu(event: MouseEvent) {
  if (!isSelected.value) {
    select(props.node, { handOffFocus: !isEditableTarget(event.target) });
  }

  openCommandMenu(event, "node");
}

function toggleGroup() {
  if (!props.node.children.length) return;

  atelier.toggleCollapsed(props.node.id);
}

function handleDelete(event: KeyboardEvent) {
  if (event.key === "Backspace") return;

  run("core.node.delete");
}
</script>
