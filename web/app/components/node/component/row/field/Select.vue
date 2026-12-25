<template>
  <div ref="field" class="field select-field">
    <button
      ref="trigger"
      type="button"
      class="select-trigger"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :disabled="props.disabled"
      @click="toggle"
    >
      <span :class="{ 'select-empty': !label || props.value === undefined }">
        {{ label || "None" }}
      </span>
      <div class="select-caret i-carbon-chevron-down"></div>
    </button>
    <div
      ref="list"
      popover="manual"
      role="listbox"
      tabindex="-1"
      class="select-list"
      :aria-activedescendant="`${id}-${active}`"
      @keydown="onKeydown"
    >
      <template v-if="mounted">
        <div
          v-for="(option, i) in items"
          :id="`${id}-${i}`"
          :key="option.value"
          role="option"
          class="select-option"
          :class="{ 'select-option-active': i === active }"
          :aria-selected="option.value === props.value"
          @pointermove="active = i"
          @click="choose(i)"
        >
          {{ option.label || "None" }}
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.select-field {
  @apply ui-well;

  .select-trigger {
    @apply flex items-center gap-1 px-2 py-1 text-3 text-left;

    span {
      @apply flex-1 truncate;

      &.select-empty {
        @apply text-neutral-500;
      }
    }

    .select-caret {
      @apply shrink-0 text-neutral-400;
    }

    &:disabled {
      @apply cursor-not-allowed;
    }
  }

  .select-list {
    @apply fixed inset-auto w-max max-w-80 max-h-64 p-1 ui-scroll overscroll-contain;
    @apply bg-dark-900 border-rd border-solid border-1 border-dark-200;

    .select-option {
      @apply px-2 py-1.5 text-3 text-neutral-400 truncate border-rd-sm;
      @apply cursor-pointer select-none;

      &.select-option-active {
        @apply bg-dark-200 text-light-200;
      }

      &[aria-selected="true"] {
        @apply text-accent-light;
      }
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string;
  options: readonly (string | { value: string; label: string })[];
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:value": [value: string];
}>();

const id = useId();
const field = useTemplateRef<HTMLElement>("field");
const trigger = useTemplateRef<HTMLElement>("trigger");
const list = useTemplateRef<HTMLElement>("list");
const active = ref(-1);

const { open, mounted, show, close, dismiss } = useFieldPopover(
  field,
  trigger,
  list,
  "translateY(-0.25rem)",
  placeBelow,
);

const items = computed(() =>
  props.options.map((o) =>
    typeof o === "string" ? { value: o, label: o } : o,
  ),
);

const selected = computed(() =>
  items.value.findIndex((item) => item.value === props.value),
);

const label = computed(
  () => items.value[selected.value]?.label ?? props.value ?? "Mixed",
);

async function toggle() {
  if (open.value) return close();

  await show();

  list.value?.focus({ preventScroll: true });
  activate(Math.max(0, selected.value));
}

function activate(index: number) {
  active.value = index;
  list.value?.children[index]?.scrollIntoView({ block: "nearest" });
}

function choose(index: number) {
  const option = items.value[index];

  dismiss();

  if (option && option.value !== props.value)
    emit("update:value", option.value);
}

function findFrom(letter: string) {
  const { length } = items.value;

  for (let step = 1; step <= length; step++) {
    const i = (active.value + step) % length;

    if (items.value[i]!.label.toLowerCase().startsWith(letter)) return i;
  }

  return active.value;
}

function onKeydown(event: KeyboardEvent) {
  const { key } = event;

  if (key === "Tab") return void dismiss();

  if (key === "Escape" || event.ctrlKey || event.metaKey || event.altKey)
    return;

  event.preventDefault();

  const last = items.value.length - 1;

  if (key === "Enter" || key === " ") choose(active.value);
  else if (key === "ArrowDown") activate(Math.min(last, active.value + 1));
  else if (key === "ArrowUp") activate(Math.max(0, active.value - 1));
  else if (key === "Home") activate(0);
  else if (key === "End") activate(last);
  else if (key.length === 1) activate(findFrom(key.toLowerCase()));
}
</script>
