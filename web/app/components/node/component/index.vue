<template>
  <div class="component">
    <button
      type="button"
      class="header"
      :tabindex="isOpen ? -1 : undefined"
      :aria-expanded="isOpen"
      :data-tooltip="isOpen ? 'Collapse' : 'Expand'"
      @click="toggleComponent"
      @contextmenu.prevent="openMenu"
    >
      <h4>
        <div class="icon" :class="props.icon"></div>
        {{ props.name.toUpperCase() }}
      </h4>
      <span v-if="!isOpen && props.summary" class="component-summary">
        {{ props.summary }}
      </span>
      <div
        class="arrow i-carbon-caret-right"
        :class="{ 'arrow-open': isOpen }"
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
      @apply absolute left-0 top-0 bottom-0 w-0.5 z-6;
      @apply bg-accent content-[''];
    }
  }

  .header {
    @apply w-full text-left;
    @apply flex items-center justify-between gap-3 p-6;
    @apply sticky top-0 z-5 bg-dark-900;

    h4 {
      @apply ui-text-3;
      @apply font-300 opacity-80;
      @apply flex items-center gap-3;

      .icon {
        @apply ui-text-4;
      }
    }

    .component-summary {
      @apply flex-1 min-w-0 truncate text-right ui-text-3 opacity-60;
    }

    .arrow {
      @apply ui-text-5 opacity-80 transition-transform;

      &.arrow-open {
        @apply rotate-90;
      }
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
      @apply flex text-3;

      &:not(:last-child) {
        @apply mb-3;
      }

      label {
        @apply w-1/3 shrink-0 pr-2 py-1.5 leading-4 text-neutral-400;
      }

      .fields {
        @apply flex flex-1 items-center min-w-0 min-h-7 gap-2;

        .field {
          @apply w-full min-w-0;

          > :not(.field-prefix) {
            @apply w-0 flex-1;
          }
        }
      }
    }

    &:has(.bind-slot) {
      :deep(.row:not(:has(> .bind-slot)) > .fields:has(> .field)) {
        @apply mr-6;
      }
    }

    &:deep(.component-section:not(:last-child)) {
      @apply mb-3;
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
    summary?: string;
  }>(),
  { icon: "i-carbon-help" },
);

provide(
  bindContextKey,
  computed(() => props.components),
);

const atelier = useAtelierStore();
const deck = useDeckStore();
const { selectedNodes } = storeToRefs(deck);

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

const key = computed(() => props.components[0]?.type ?? props.name);
const isOpen = computed(() => atelier.isComponentOpen(key.value));

function toggleComponent() {
  atelier.toggleComponentOpen(key.value);
}
</script>
