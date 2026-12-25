<template>
  <div ref="slot" class="bind-slot">
    <label>
      <button
        ref="trigger"
        type="button"
        class="bind-trigger"
        :class="{ 'bind-linked': source }"
        :data-tooltip="source ? '' : action"
        :aria-label="`${name}: ${action}`"
        :aria-expanded="open"
        @click="toggle"
      >
        {{ name }}
      </button>
    </label>
    <button
      v-if="source"
      type="button"
      class="bind-chip"
      :class="{ 'bind-broken': error }"
      :data-tooltip="error"
      @click="toggle"
    >
      <span
        v-if="colourOf(value)"
        class="bind-swatch"
        :style="{ backgroundColor: colourOf(value) }"
      ></span>
      <span class="bind-name">{{ label }}</span>
      <span v-if="!colourOf(value)" class="bind-value">{{ value }}</span>
    </button>
    <div ref="popover" popover="manual" class="bind-popover">
      <template v-if="mounted">
        <input
          ref="input"
          v-model="text"
          class="bind-input"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="!!options.length"
          :aria-controls="`${id}-list`"
          :aria-activedescendant="
            options[active] ? `${id}-${active}` : undefined
          "
          :aria-label="placeholder"
          :placeholder="placeholder"
          @keydown="onKeydown"
          @input="track"
          @keyup="track"
          @click="track"
        />
        <div
          v-show="options.length"
          :id="`${id}-list`"
          ref="list"
          role="listbox"
          class="bind-options"
        >
          <div
            v-for="(option, i) in options"
            :id="`${id}-${i}`"
            :key="option.key"
            role="option"
            class="bind-option"
            :class="{ 'bind-option-active': i === active }"
            :aria-selected="option.key === source"
            @pointermove="active = i"
            @pointerdown.prevent
            @click="option.run()"
          >
            <div v-if="option.icon" :class="option.icon"></div>
            <span
              v-if="colourOf(option.value)"
              class="bind-swatch"
              :style="{ backgroundColor: colourOf(option.value) }"
            ></span>
            <span class="bind-name">{{ option.label }}</span>
            <span v-if="option.value !== undefined" class="bind-value">{{
              option.value
            }}</span>
          </div>
        </div>
        <p v-if="refused ?? error" class="bind-error">{{ refused ?? error }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.bind-slot {
  @apply contents;

  .bind-trigger {
    @apply text-left leading-4 text-neutral-400;
    @apply cursor-pointer transition-colors;

    &.bind-linked {
      @apply text-accent-light;
    }

    &:hover,
    &:focus-visible,
    &[aria-expanded="true"] {
      @apply text-light-200 underline underline-dotted underline-offset-4;
    }
  }

  .bind-swatch {
    @apply shrink-0 w-3 h-3;
    @apply border-solid border-1 border-neutral-600 border-rd-sm;
  }

  .bind-name {
    @apply truncate;
  }

  .bind-value {
    @apply ml-auto pl-2 max-w-1/2 shrink-0 truncate text-neutral-500;
  }

  .bind-chip {
    @apply ui-well flex-1 self-center min-w-0 gap-2 px-2 text-left;
    @apply border-accent text-accent-light;

    &.bind-broken {
      @apply border-red-400 text-red-400;
    }
  }

  .bind-popover {
    @apply fixed inset-auto w-60 p-1 text-3 text-light-200;
    @apply bg-dark-900 border-rd border-solid border-1 border-dark-200;

    .bind-input {
      @apply ui-well w-full px-2 py-1;
    }

    .bind-options {
      @apply max-h-44 mt-1 ui-scroll overscroll-contain;

      .bind-option {
        @apply flex items-center gap-2 px-2 py-1.5 text-neutral-400;
        @apply border-rd-sm cursor-pointer select-none;

        &.bind-option-active {
          @apply bg-dark-200 text-light-200;
        }

        &[aria-selected="true"] {
          @apply text-accent-light;
        }
      }
    }

    .bind-error {
      @apply px-2 py-1.5 text-red-400;
    }
  }
}
</style>

<script setup lang="ts">
type Option = {
  key: string;
  label: string;
  value?: Value;
  icon?: string;
  run: () => void;
};

const PLACEHOLDERS = {
  pick: "Search",
  name: "Name",
  formula: "slides.count * 2",
};

const props = defineProps<{
  name: string;
  path: string;
  kind?: VariableKind;
}>();

const id = useId();
const slot = useTemplateRef<HTMLElement>("slot");
const trigger = useTemplateRef<HTMLElement>("trigger");
const popover = useTemplateRef<HTMLElement>("popover");
const input = useTemplateRef<HTMLInputElement>("input");
const list = useTemplateRef<HTMLElement>("list");

const mode = ref<keyof typeof PLACEHOLDERS>("pick");
const text = ref("");
const active = ref(0);
const refused = ref<string | null>(null);

const { source, candidates, value, canSave, error, bind, unlink, save } =
  useBinding(
    () => props.path,
    () => props.kind,
  );

const { open, mounted, show, close, dismiss } = useFieldPopover(
  slot,
  trigger,
  popover,
  "translateY(-0.25rem)",
  (el, anchor) => placeBelow(el, anchor.parentElement!),
);

const placeholder = computed(() => {
  const text = PLACEHOLDERS[mode.value];

  if (mode.value !== "formula") return text;

  return `eg: ${takesBare(props.kind) ? text : hole(text)}`;
});

const action = computed(() =>
  source.value ? "Change variable" : "Use a variable",
);

const label = computed(() => source.value && holeName(source.value));

const colourOf = (shown?: Value) =>
  props.kind === "colour" &&
  typeof shown === "string" &&
  !kindProblem(shown, "colour")
    ? shown
    : undefined;

const { word, matches, track, insert } = useFunctionList(
  () => input.value,
  () => props.kind,
);

const options = computed<Option[]>(() => {
  if (mode.value === "name") return [];
  if (mode.value === "formula")
    return matches.value.map((name) => ({
      key: name,
      label: functionUsage(name),
      run: () => insert(name),
    }));

  const query = text.value.trim();
  const found: Option[] = fuzzyFilter(
    candidates.value,
    query,
    ({ name }) => name,
  ).map(({ name, value }) => ({
    key: hole(name),
    label: name,
    value,
    run: () => finish(bind(hole(name))),
  }));

  if (canSave.value && !candidates.value.some(({ name }) => name === query))
    found.push({
      key: "new",
      label: query ? `Save as "${query}"` : "Custom",
      icon: "i-carbon-add",
      run: () => (query ? finish(save(query)) : enter("name")),
    });

  if (query) return found;

  found.push({
    key: "formula",
    label: source.value ? "Edit syntax" : "Syntax",
    icon: "i-carbon-code",
    run: () => enter("formula", source.value),
  });

  if (source.value)
    found.push({
      key: "unlink",
      label: "Unlink",
      icon: "i-carbon-unlink",
      run: () => {
        dismiss();
        unlink();
      },
    });

  return found;
});

watch(text, track, { flush: "post" });
watch([text, word], reset);

const first = computed(() => (mode.value === "formula" ? -1 : 0));

function reset() {
  active.value = first.value;
  refused.value = null;
}

function enter(next: keyof typeof PLACEHOLDERS, start = "") {
  mode.value = next;
  text.value = start;
  reset();
  input.value?.focus();
}

async function toggle() {
  if (open.value) return close();

  enter("pick");
  await show();

  input.value?.focus({ preventScroll: true });
}

function finish(result: ReturnType<typeof bind>) {
  if (result.ok) dismiss();
  else refused.value = result.error;
}

function submit() {
  const entry = text.value.trim();

  const option = options.value[active.value];

  if (option) option.run();
  else if (entry && mode.value !== "pick")
    finish(
      mode.value === "name"
        ? save(entry)
        : bind(typedSource(text.value, props.kind)),
    );
}

function move(step: number) {
  const last = options.value.length - 1;

  active.value = Math.max(first.value, Math.min(last, active.value + step));
  list.value?.children[active.value]?.scrollIntoView({ block: "nearest" });
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Tab") return void dismiss();

  if (event.key === "Enter") submit();
  else if (event.key === "ArrowDown") move(1);
  else if (event.key === "ArrowUp") move(-1);
  else return;

  event.preventDefault();
}
</script>
