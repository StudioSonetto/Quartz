<template>
  <div
    class="component-list-entry"
    :class="{ 'component-list-entry-selected': selected }"
    @click="list?.select(props.index)"
  >
    <div
      class="component-list-entry-header"
      :draggable="props.movable"
      @dragstart="emit('drag', $event)"
      @dblclick="expandable && list?.toggle(props.index)"
    >
      <button
        v-if="expandable"
        type="button"
        class="component-list-entry-toggle"
        :aria-label="props.name || 'unnamed'"
        :aria-expanded="open"
        @click="list?.toggle(props.index)"
        @dblclick.stop
      >
        <div
          class="component-list-entry-caret i-carbon-caret-right"
          :class="{ 'component-list-entry-caret-open': open }"
        ></div>
      </button>
      <span
        class="component-list-entry-name"
        :class="{ 'component-list-entry-name-active': props.active }"
      >
        {{ props.name || "unnamed" }}
      </span>
      <span
        v-if="props.issue && !open"
        class="component-list-entry-issue"
        :data-tooltip="props.issue"
      >
        {{ props.issue }}
      </span>
      <span
        v-else-if="!props.issue && (props.preview || props.swatch)"
        class="component-list-entry-preview"
      >
        <span
          v-if="props.swatch"
          class="component-list-entry-swatch"
          :style="{ background: props.swatch }"
        ></span>
        {{ props.preview }}
      </span>
    </div>
    <div v-if="expandable && open" class="component-list-entry-rows">
      <slot />
      <p v-if="props.issue" class="component-list-entry-reason">
        {{ props.issue }}
      </p>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.component-list-entry {
  @apply w-full px-2 border-solid border border-transparent border-rd;
  @apply transition-colors;

  &.component-list-entry-selected {
    @apply border-accent-light;
  }

  .component-list-entry-header {
    @apply flex items-center gap-1 h-6.5 cursor-pointer select-none;

    .component-list-entry-toggle {
      @apply flex flex-none items-center h-full -ml-1 cursor-pointer;

      .component-list-entry-caret {
        @apply transition-transform;

        &.component-list-entry-caret-open {
          @apply rotate-90;
        }
      }
    }

    .component-list-entry-name {
      @apply flex-1 w-0 truncate transition-colors;

      &.component-list-entry-name-active {
        @apply text-accent-light;
      }
    }

    .component-list-entry-preview {
      @apply text-light-200/60 truncate max-w-1/2;
    }

    .component-list-entry-swatch {
      @apply w-3 h-3 mr-1 inline-block align-middle;
      @apply border-solid border border-dark-200;
    }

    .component-list-entry-issue {
      @apply text-red-400 truncate max-w-1/2;
    }
  }

  .component-list-entry-rows {
    @apply pt-1 pb-3;

    .component-list-entry-reason {
      @apply m-0 mt-3 leading-4 text-red-400;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  index: number;
  name: string;
  preview?: string;
  issue?: string;
  swatch?: string;
  active?: boolean;
  movable?: boolean;
}>();

const emit = defineEmits<{ drag: [event: DragEvent] }>();

const list = useComponentList();

const expandable = !!useSlots().default;

const selected = computed(() => list?.selected.value === props.index);
const open = computed(() => !!list?.open.value.has(props.index));
</script>
