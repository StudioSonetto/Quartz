<template>
  <div ref="slot" class="bind-slot">
    <button
      type="button"
      class="bind-indicator"
      :class="{ 'bind-indicator-active': !!source }"
      :title="source ? `Uses ${source}` : 'Use a variable'"
      :aria-label="source ? `Uses ${source}` : 'Use a variable'"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="bind-mark"></span>
    </button>
    <div v-if="open" class="bind-popover">
      <button
        v-for="entry in candidates"
        :key="entry.name"
        type="button"
        class="bind-option"
        @click="commit(hole(entry.name))"
      >
        {{ entry.name }}
      </button>
      <input
        class="bind-expression"
        :value="source ?? ''"
        :placeholder="hole('expression')"
        @change="commit(($event.target as HTMLInputElement).value)"
      />
      <p v-if="refused ?? error" class="bind-error">{{ refused ?? error }}</p>
      <button
        v-if="source"
        type="button"
        class="bind-clear"
        @click="commit('')"
      >
        unbind
      </button>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.bind-slot {
  @apply relative shrink-0;

  .bind-indicator {
    @apply w-6 h-7 pl-1 flex items-center justify-center;

    .bind-mark {
      @apply w-1.75 h-1.75 rotate-45 transition-colors;
      @apply border-solid border-1 border-neutral-500;
    }

    &:hover,
    &:focus-visible {
      .bind-mark {
        @apply border-light-200;
      }
    }

    &.bind-indicator-active {
      .bind-mark {
        @apply bg-accent-light border-accent-light;
      }
    }
  }

  .bind-popover {
    @apply absolute right-0 top-full z-10 mt-1 p-2 w-48;
    @apply bg-dark-900 border-solid border-2 border-dark-200;
    @apply flex flex-col gap-1;

    .bind-option,
    .bind-clear {
      @apply text-left;
    }

    .bind-expression {
      @apply ui-well w-full px-2 py-1;
    }

    .bind-error {
      @apply text-red-400;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  path: string;
  kind?: VariableKind;
}>();

const open = ref(false);
const refused = ref<string | null>(null);
const slot = useTemplateRef<HTMLElement>("slot");

onClickOutside(slot, () => {
  open.value = false;
  refused.value = null;
});

const { source, candidates, error, bind } = useBinding(
  () => props.path,
  () => props.kind,
);

// A refused bind keeps the popover open, otherwise the reason vanishes with it.
function commit(expression: string) {
  const result = bind(expression);

  refused.value = result.ok ? null : result.error;

  if (result.ok) open.value = false;
}
</script>
