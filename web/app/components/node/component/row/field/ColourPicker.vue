<template>
  <div class="colour-picker">
    <div
      v-if="used.length"
      class="colour-used"
      role="group"
      aria-label="Colours in this deck"
    >
      <button
        v-for="hex in used"
        :key="hex"
        type="button"
        :aria-label="hex"
        :aria-pressed="hex === current"
        :class="{ 'colour-used-current': hex === current }"
        :style="{ backgroundColor: hex }"
        @click="pickHex(hex)"
      ></button>
    </div>
    <div
      class="colour-area"
      role="slider"
      tabindex="0"
      aria-label="Saturation and brightness"
      :aria-valuenow="Math.round(hsv.s * 100)"
      :aria-valuetext="areaText"
      :style="{ backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }"
      @pointerdown="onAreaDown"
      @keydown="onAreaKey"
    >
      <span
        v-if="current"
        class="colour-area-thumb"
        :style="{
          left: `${hsv.s * 100}%`,
          top: `${(1 - hsv.v) * 100}%`,
          backgroundColor: hsvToHex(hsv),
        }"
      ></span>
    </div>
    <div class="colour-hue-row">
      <UIButton
        v-if="canSample"
        variant="icon"
        class="colour-sample"
        aria-label="Pick from the screen"
        @click="sample"
      >
        <div class="i-carbon-eyedropper"></div>
      </UIButton>
      <input
        type="range"
        class="colour-hue"
        aria-label="Hue"
        min="0"
        max="360"
        :value="hsv.h"
        @pointerdown="start('Change colour', () => {})"
        @input="pick({ h: +($event.target as HTMLInputElement).value })"
      />
    </div>
    <div class="colour-values">
      <NodeComponentRowFieldSelect
        class="colour-format"
        :options="FORMATS"
        :value="format"
        @update:value="(v) => (format = v as Format)"
      />
      <input
        v-if="!model"
        type="text"
        class="colour-hex"
        aria-label="Hex code"
        spellcheck="false"
        maxlength="7"
        placeholder="Mixed"
        :value="props.value"
        @change="onHex"
        @keydown.escape="resetHex"
      />
      <template v-else>
        <NodeComponentRowFieldNumber
          v-for="(label, i) in model.labels"
          :key="format + label"
          class="colour-channel"
          :label="label"
          :min="0"
          :max="model.max[i]"
          :value="current && Math.round(model.read(hsv)[i]!)"
          @update:value="(n) => setChannel(i, n)"
        />
      </template>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.colour-picker {
  @apply flex flex-col gap-3;

  .colour-used {
    @apply grid grid-cols-8 gap-1.5;

    button {
      @apply h-6 border-solid border-1 border-neutral-600 border-rd-sm;
      @apply hover:border-light-200;

      &:focus-visible,
      &.colour-used-current {
        @apply outline outline-1 outline-offset-1 outline-accent-light;
      }
    }
  }

  .colour-area {
    @apply relative h-36 border-rd-sm cursor-crosshair touch-none;
    background-image:
      linear-gradient(to top, #000, transparent),
      linear-gradient(to right, #fff, transparent);

    &:focus-visible {
      @apply outline outline-1 outline-offset-2 outline-accent-light;
    }

    .colour-area-thumb {
      @apply absolute w-3 h-3 -translate-1/2 rounded-full;
      @apply border-solid border-2 border-white pointer-events-none;
      @apply shadow-[0_0_0_1px_#0008];
    }
  }

  .colour-hue-row {
    @apply flex items-center gap-3 -my-1.5;

    .colour-sample:focus-visible {
      @apply outline outline-1 outline-offset-2 outline-accent-light;
    }

    .colour-hue {
      @apply appearance-none flex-1 min-w-0 h-6 p-0 border-none cursor-pointer;
      --hues: linear-gradient(
        to right,
        #f00,
        #ff0,
        #0f0,
        #0ff,
        #00f,
        #f0f,
        #f00
      );

      &::-webkit-slider-runnable-track {
        @apply h-3 rounded-full [background:var(--hues)];
      }

      &::-moz-range-track {
        @apply h-3 rounded-full [background:var(--hues)];
      }

      &::-webkit-slider-thumb {
        @apply appearance-none w-3 h-3 box-border rounded-full bg-transparent;
        @apply border-solid border-2 border-white shadow-[0_0_0_1px_#0008];
      }

      &::-moz-range-thumb {
        @apply w-3 h-3 box-border rounded-full bg-transparent;
        @apply border-solid border-2 border-white shadow-[0_0_0_1px_#0008];
      }

      &:focus-visible {
        @apply outline outline-1 outline-accent-light;
      }
    }
  }

  .colour-values {
    @apply flex gap-1.5;

    .colour-format {
      @apply flex-none w-16!;
    }

    .colour-channel :deep(input::placeholder) {
      @apply text-transparent;
    }

    .colour-hex {
      @apply ui-well flex-1 min-w-0 px-2 py-1;
    }
  }
}
</style>

<script setup lang="ts">
import { clamp } from "@vueuse/core";

type Format = "hex" | keyof typeof COLOUR_MODELS;

type Sampler = { open: () => Promise<{ sRGBHex: string }> };

const FORMATS = [
  { value: "hex", label: "Hex" },
  { value: "rgb", label: "RGB" },
  { value: "hsb", label: "HSB" },
  { value: "hsl", label: "HSL" },
];

const MAX_USED = 16;

const props = defineProps<{
  value?: string;
}>();

const emit = defineEmits<{
  "update:value": [value: string];
}>();

const deck = useDeckStore();
const { start } = usePointerDrag();

const format = useLocalStorage<Format>("colour-format", "hex");
const model = computed(() =>
  format.value === "hex" ? undefined : COLOUR_MODELS[format.value],
);

const hsv = ref<Hsv>({ h: 0, s: 0, v: 0 });
const current = computed(() => parseHex(props.value ?? ""));

const areaText = computed(
  () =>
    `Saturation ${Math.round(hsv.value.s * 100)}%, ` +
    `brightness ${Math.round(hsv.value.v * 100)}%`,
);

watch(
  current,
  (hex) => {
    if (hex && hex !== hsvToHex(hsv.value))
      hsv.value = hexToHsv(hex, hsv.value);
  },
  { immediate: true },
);

const used = deckColours().slice(0, MAX_USED);

function deckColours() {
  const types = new Map(
    [...deck.trees.values()].flatMap((tree) =>
      flattenTree(tree).map((node) => [node.id, node.type] as const),
    ),
  );

  return coloursIn(
    [...deck.components.values()].flat().map(({ node, type, data }) => ({
      data,
      defaults: types.has(node)
        ? effectiveDefaults(types.get(node)!, type)
        : {},
    })),
  );
}

function pick(change: Partial<Hsv>) {
  hsv.value = { ...hsv.value, ...change };

  const hex = hsvToHex(hsv.value);

  if (hex !== current.value) emit("update:value", hex);
}

function pickHex(text: string) {
  const hex = parseHex(text);

  if (hex) pick(hexToHsv(hex, hsv.value));
}

function setChannel(index: number, value: number) {
  const channels = model.value!.read(hsv.value);

  channels[index] = value;
  pick(model.value!.write(channels, hsv.value));
}

const { EyeDropper } = window as { EyeDropper?: new () => Sampler };
const canSample = !!EyeDropper;

async function sample() {
  const result = await new EyeDropper!().open().catch(() => null);

  if (result) pickHex(result.sRGBHex);
}

function onAreaDown(event: PointerEvent) {
  if (event.button) return;

  const area = event.currentTarget as HTMLElement;
  const { left, top, width, height } = area.getBoundingClientRect();

  const move = (ev: PointerEvent) =>
    pick({
      s: clamp((ev.clientX - left) / width, 0, 1),
      v: 1 - clamp((ev.clientY - top) / height, 0, 1),
    });

  event.preventDefault();
  area.focus({ focusVisible: false } as FocusOptions);
  start("Change colour", move);
  move(event);
}

const ARROWS: Record<string, [s: number, v: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function onAreaKey(event: KeyboardEvent) {
  const by = ARROWS[event.key];

  if (!by) return;

  // The panel moves focus on up and down even when the key is claimed.
  event.stopPropagation();
  event.preventDefault();

  const step = event.shiftKey ? 0.1 : 0.01;

  pick({
    s: clamp(hsv.value.s + by[0] * step, 0, 1),
    v: clamp(hsv.value.v + by[1] * step, 0, 1),
  });
}

function onHex(event: Event) {
  pickHex((event.target as HTMLInputElement).value);
  nextTick(() => resetHex(event));
}

function resetHex(event: Event) {
  (event.target as HTMLInputElement).value = props.value ?? "";
}
</script>
