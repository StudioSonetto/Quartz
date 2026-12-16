<template>
  <div :class="{ 'opacity-100!': isOpen }" class="component">
    <button
      type="button"
      class="header"
      :tabindex="isOpen ? -1 : undefined"
      @click="toggleComponent"
      @contextmenu.prevent="openMenu"
    >
      <h4>
        <div class="icon" :class="props.icon"></div>
        {{ props.name.toUpperCase() }}
      </h4>
      <div
        :class="isOpen ? 'i-carbon-caret-down' : 'i-carbon-caret-right'"
        class="arrow"
      ></div>
    </button>
    <Transition name="rows">
      <div v-if="isOpen" class="rows">
        <div class="rows-content">
          <slot />
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="postcss">
.component {
  @apply w-full bg-dark-900 relative;
  @apply border-solid border-0 border-b-2 border-dark-200;
  @apply opacity-60 hover:opacity-100 focus-within:opacity-100;
  @apply transition-opacity duration-150;

  &:has(.rows) {
    @apply opacity-100;

    &::before {
      @apply absolute left-0 top-0 bottom-0 w-0.5;
      @apply bg-accent content-[''];
    }
  }

  .header {
    @apply w-full bg-transparent border-none text-left text-light-200;
    @apply flex items-center justify-between p-6 cursor-pointer;

    &:focus-visible {
      @apply outline-none;
    }

    h4 {
      @apply ui-text-3;
      @apply font-300 opacity-80;
      @apply flex items-center gap-3;

      .icon {
        @apply ui-text-4 transition-colors;
      }
    }

    .arrow {
      @apply ui-text-5 opacity-80;
    }
  }

  .rows {
    @apply grid grid-rows-[1fr] px-6 pb-6;

    &.rows-enter-active,
    &.rows-leave-active {
      @apply overflow-hidden transition;
      @apply [transition-property:grid-template-rows,padding-bottom];
    }

    &.rows-enter-from,
    &.rows-leave-to {
      @apply grid-rows-[0fr] pb-0;
    }

    .rows-content {
      @apply min-h-0 min-w-0;
    }

    &:deep(.row) {
      @apply flex ui-text-3;

      &:not(:last-child) {
        @apply mb-6;
      }

      label {
        @apply w-1/3;
      }

      .fields {
        @apply flex flex-1 gap-6;

        .field {
          @apply w-full flex;

          > * {
            @apply w-0 p-0 flex-1;
          }
        }
      }
    }
  }
}
</style>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    name: string;
    components: ComponentModel[];
    icon?: string;
  }>(),
  { icon: "i-carbon-help" },
);

provide(
  bindContextKey,
  computed(() => props.components),
);

const atelier = useAtelierStore();
const deck = useDeckStore();
const { soleSelected, selectedNodes } = storeToRefs(deck);

const removable = computed(() => {
  const anchor = props.components[0];
  const nodeType = selectedNodes.value[0]?.type;

  return (
    !!anchor &&
    !!nodeType &&
    !isGuaranteed(nodeType, anchor.type) &&
    !!getComponentType(anchor.type)?.optional
  );
});

function openMenu(event: MouseEvent) {
  if (!removable.value) return;

  useContextMenu().open(event, [
    {
      label: "Remove",
      icon: "i-carbon-trash-can",
      danger: true,
      action: () => {
        for (const c of props.components) deck.removeComponent(c.node, c.type);
      },
    },
  ]);
}

const nodeId = computed(() => soleSelected.value?.id ?? "");
const isOpen = computed(() =>
  atelier.isComponentOpen(nodeId.value, props.name),
);

function toggleComponent() {
  atelier.toggleComponentOpen(nodeId.value, props.name);
}
</script>
