<template>
  <div
    ref="field"
    class="field formula-field"
    @keydown.capture="onKeydown"
    @input="refresh"
    @click="refresh"
    @keyup="onKeyup"
    @focusout="hide"
  >
    <NodeComponentRowFieldText
      ref="textField"
      lazy
      grow
      class="formula-text"
      :maxlength="props.maxlength"
      :value="props.value"
      :input-attrs="{
        role: 'combobox',
        'aria-label': props.label,
        'aria-autocomplete': 'list',
        'aria-expanded': open,
        'aria-controls': `${id}-list`,
        'aria-activedescendant': options[active]
          ? `${id}-${active}`
          : undefined,
      }"
      @focusin="refresh"
      @update:value="(v: string) => emit('update:value', v)"
    />
    <button
      type="button"
      class="formula-functions"
      aria-label="Insert a function"
      data-tooltip="Insert a function"
      @pointerdown.prevent
      @click.stop="toggleFunctions"
    >
      <div class="i-carbon-function-math"></div>
    </button>
    <div ref="popover" popover="manual" class="formula-popover">
      <div v-if="mounted" :id="`${id}-list`" ref="list" role="listbox">
        <div
          v-for="(option, i) in options"
          :id="`${id}-${i}`"
          :key="option.label"
          role="option"
          class="formula-option"
          :class="{ 'formula-option-active': i === active }"
          :aria-selected="i === active"
          @pointermove="active = i"
          @pointerdown.prevent
          @click.stop="choose(option)"
        >
          {{ option.label }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.formula-field {
  @apply ui-well items-start;

  .formula-text {
    @apply min-h-6.5 border-none bg-transparent;
  }

  .formula-functions {
    @apply flex flex-none! items-center justify-center w-7! h-6.5;
    @apply text-neutral-400 cursor-pointer transition-colors;

    &:hover,
    &:focus-visible {
      @apply text-light-200;
    }
  }

  .formula-popover {
    @apply fixed inset-auto max-h-44 p-1 ui-scroll overscroll-contain;
    @apply bg-dark-900 border-rd border-solid border-1 border-dark-200;

    .formula-option {
      @apply px-2 py-1.5 text-3 text-neutral-400 truncate border-rd-sm;
      @apply cursor-pointer select-none;

      &.formula-option-active {
        @apply bg-dark-200 text-light-200;
      }
    }
  }
}
</style>

<script setup lang="ts">
type Option = { label: string; run: () => void };

const props = defineProps<{
  value: string;
  label: string;
  maxlength?: number;
  kind: VariableKind;
  suggestions?: string[];
}>();

const emit = defineEmits<{ "update:value": [value: string] }>();

const id = useId();
const field = useTemplateRef<HTMLElement>("field");
const popover = useTemplateRef<HTMLElement>("popover");
const list = useTemplateRef<HTMLElement>("list");
const textField = useTemplateRef<{ input: HTMLTextAreaElement | null }>(
  "textField",
);
const box = computed(() => textField.value?.input ?? null);

const active = ref(-1);
const browsing = ref(false);
const text = ref("");

const { names, before, word, inside, matches, track, insert } = useFunctionList(
  () => box.value,
  () => props.kind,
);

const { open, mounted, show, close } = useFieldPopover(
  field,
  box,
  popover,
  "translateY(-0.25rem)",
  placeBelow,
);

const literal = computed(() => isLiteral(text.value));

const replaces = computed(
  () =>
    props.kind !== "string" &&
    literal.value &&
    !kindProblem(literalValue(text.value), props.kind),
);

const options = computed<Option[]>(() => {
  if (browsing.value)
    return names.map((name) => ({
      label: functionUsage(name),
      run: () =>
        replaces.value
          ? insert(name, 0, text.value.length)
          : insert(name, before.value.length),
    }));

  if (inside.value)
    return word.value || /\{\{\s*$/.test(before.value)
      ? matches.value.map((name) => ({
          label: functionUsage(name),
          run: () => insert(name),
        }))
      : [];

  if (!props.suggestions || !literal.value) return [];

  const query = text.value === props.value ? "" : text.value.trim();

  return fuzzyFilter(props.suggestions, query, (name) => name).map((name) => ({
    label: name,
    run: () => fill(name),
  }));
});

let choosing = false;

function refresh() {
  if (choosing) return;

  browsing.value = false;
  update();
}

function update() {
  text.value = box.value?.value ?? "";
  track();
  active.value = -1;

  if (!options.value.length) close();
  else if (!open.value) show();
}

function onKeyup() {
  const was = before.value;

  track();

  if (before.value !== was) refresh();
}

function hide() {
  browsing.value = false;
  close();
}

function toggleFunctions() {
  if (browsing.value) return hide();

  box.value?.focus();
  browsing.value = true;
  update();
}

function fill(value: string) {
  if (!box.value) return;

  box.value.value = value;
  box.value.dispatchEvent(new Event("input", { bubbles: true }));
  box.value.blur();
}

function choose(option: Option) {
  choosing = true;
  option.run();
  choosing = false;
  hide();
}

function move(step: number) {
  const last = options.value.length - 1;

  active.value = Math.max(-1, Math.min(last, active.value + step));
  list.value?.children[active.value]?.scrollIntoView({ block: "nearest" });
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value || event.isComposing) return;

  const option = options.value[active.value];

  if (event.key === "Escape") hide();
  else if (event.key === "ArrowDown") move(1);
  else if (event.key === "ArrowUp") move(-1);
  else if (event.key === "Enter" && option) choose(option);
  else return;

  event.preventDefault();
  event.stopPropagation();
}
</script>
