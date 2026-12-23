<template>
  <div
    ref="field"
    class="field colour-field"
    data-tooltip=""
    @keydown.escape="onEscape"
  >
    <button
      ref="trigger"
      type="button"
      class="colour-trigger"
      aria-label="Pick a colour"
      :aria-expanded="open"
      @click="open ? close() : show()"
    >
      <span v-if="props.value === undefined" class="colour-mixed">Mixed</span>
      <span
        v-else
        class="colour-swatch"
        :style="{ backgroundColor: props.value }"
      ></span>
    </button>
    <div ref="popover" popover="manual" tabindex="-1" class="colour-popover">
      <NodeComponentRowFieldColourPicker
        v-if="mounted"
        :value="props.value"
        @update:value="(hex) => $emit('update:value', hex)"
      />
    </div>
  </div>
</template>

<style scoped lang="postcss">
.colour-field {
  @apply ui-well;

  .colour-trigger {
    @apply flex h-6.5 p-1;

    .colour-swatch {
      @apply flex-1 border-solid border-1 border-neutral-600 border-rd-sm;
    }

    .colour-mixed {
      @apply px-1 text-3 leading-4 text-neutral-500;
    }
  }

  .colour-popover {
    @apply fixed inset-auto w-72! p-3 border-rd text-light-200;
    @apply bg-dark-800 border-solid border-2 border-dark-200;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string;
}>();

defineEmits<{
  "update:value": [value: string];
}>();

const field = useTemplateRef<HTMLElement>("field");
const trigger = useTemplateRef<HTMLElement>("trigger");
const popover = useTemplateRef<HTMLElement>("popover");

const open = ref(false);
const mounted = ref(false);

const AWAY = { opacity: 0, transform: "translateX(-0.5rem)" };

function fade(frames: Keyframe[]) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  return popover.value!.animate(frames, {
    duration: still ? 0 : 150,
    easing: "ease-out",
  }).finished;
}

async function show() {
  open.value = mounted.value = true;
  await nextTick();

  const el = popover.value;
  const panel = el?.closest(".inspector");

  if (!el || !panel) return;

  el.togglePopover(true);
  placeBeside(el, field.value!, panel);
  fade([AWAY, {}]);
}

async function close() {
  if (!open.value) return;

  open.value = false;
  await fade([{}, AWAY]);

  if (open.value) return;

  popover.value?.togglePopover(false);
  mounted.value = false;
}

function onEscape(event: KeyboardEvent) {
  if (!open.value) return;

  event.preventDefault();
  trigger.value?.focus();
  close();
}

function onScroll(event: Event) {
  if ((event.target as Node).contains(field.value)) close();
}

onClickOutside(field, close);
useEventListener("scroll", onScroll, { capture: true, passive: true });
useEventListener("resize", close);
</script>
