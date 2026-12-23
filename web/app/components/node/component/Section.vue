<template>
  <div class="component-section">
    <button
      type="button"
      class="component-section-toggle"
      :aria-expanded="isOpen"
      :data-tooltip="tooltip"
      @click="atelier.toggleComponentOpen(key)"
    >
      <div
        class="component-section-caret i-carbon-chevron-right"
        :class="{ 'component-section-caret-open': isOpen }"
      ></div>
      {{ props.name }}
      <span
        v-if="changed"
        class="component-section-dot"
        role="img"
        aria-label="Has changes"
      ></span>
    </button>
    <Transition name="unfold">
      <div v-if="isOpen" class="unfold">
        <div>
          <div class="component-section-rows">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="postcss">
.component-section {
  .component-section-toggle {
    @apply flex items-center gap-2 h-7 text-3 text-neutral-400;
    @apply hover:text-light-200 focus-visible:text-light-200;
    @apply focus-visible:underline transition-colors;

    .component-section-caret {
      @apply transition-transform;

      &.component-section-caret-open {
        @apply rotate-90;
      }
    }

    .component-section-dot {
      @apply w-1.5 h-1.5 rounded-full bg-accent-light;
    }
  }

  .component-section-rows {
    @apply pt-3;
  }
}
</style>

<script setup lang="ts">
const props = withDefaults(defineProps<{ name?: string; paths: string[] }>(), {
  name: "Misc",
});

const atelier = useAtelierStore();
const deck = useDeckStore();
const components = bindContext();

const key = computed(() => `${components.value[0]?.type}:${props.name}`);
const isOpen = computed(() => atelier.isComponentOpen(key.value));

const changed = computed(() =>
  components.value.some((component) => {
    const node = deck.getNodeAsTree(component.node);

    if (!node) return false;

    const defaults = effectiveDefaults(node.type, component.type);

    return (
      anyBound(component.data, props.paths) ||
      props.paths.some((path) => {
        const keys = path.split(".");

        return !deepEqual(at(component.data, keys), at(defaults, keys));
      })
    );
  }),
);

const tooltip = computed(
  () =>
    (isOpen.value ? "Collapse" : "Expand") +
    (changed.value ? " (has changes)" : ""),
);
</script>
