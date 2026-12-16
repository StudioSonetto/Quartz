<template>
  <AtelierDopesheetLaneRow
    :class="['dopesheet-lane', props.summary && 'is-summary']"
  >
    <template #label><slot /></template>
    <div ref="lane" class="dopesheet-lane-time">
      <div
        v-if="props.keys.length > 1"
        class="dopesheet-lane-span"
        :style="spanStyle(props.keys[0]!.t, props.keys.at(-1)!.t, view)"
      />
      <div
        v-for="key in props.keys.filter((k) => inView(k.t, view))"
        :key="key.t"
        :class="[
          'dopesheet-lane-key',
          key.easing && key.easing !== 'linear' && 'is-eased',
          key.t === props.current && 'is-current',
        ]"
        :style="{ left: timePercent(key.t, view) }"
        @pointerdown="onPress($event, key)"
        @dblclick="emit('remove', key.t)"
        @contextmenu.prevent="!props.summary && openMenu($event, key)"
      />
    </div>
  </AtelierDopesheetLaneRow>
</template>

<style scoped lang="postcss">
.dopesheet-lane {
  &.is-summary {
    @apply bg-light-200/3 hover:bg-light-200/5;
  }

  .dopesheet-lane-time {
    @apply absolute inset-0;
  }

  .dopesheet-lane-span {
    @apply absolute top-1/2 -translate-y-1/2;
    @apply h-0.5 bg-light-200/15;
  }

  .dopesheet-lane-key {
    @apply absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45;
    @apply w-2.5 h-2.5;
    @apply border-solid border-1 border-dark-900 bg-light-200;
    @apply cursor-ew-resize hover:scale-125;
    @apply transition-[background-color,transform] duration-150;

    &.is-eased {
      @apply border-rd-full;
    }

    &.is-current {
      @apply bg-accent;
    }
  }

  &.is-summary .dopesheet-lane-key {
    @apply w-2 h-2 bg-light-200/50 cursor-pointer;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  keys: { t: number; easing?: string }[];
  current?: number;
  summary?: boolean;
}>();

const emit = defineEmits<{
  move: [from: number, to: number];
  remove: [t: number];
  ease: [t: number, easing: string];
}>();

const { view, seek } = usePlayhead();
const openKeyMenu = useKeyMenu();
const { release } = useHistoryStore();

function openMenu(event: MouseEvent, key: { t: number; easing?: string }) {
  openKeyMenu(event, {
    easings: TRACK_EASINGS,
    easing: key.easing ?? "linear",
    onEase: (easing) => emit("ease", key.t, easing),
    onJump: () => seek(key.t),
    onRemove: () => emit("remove", key.t),
  });
}

const lane = useTemplateRef<HTMLElement>("lane");

const startDrag = useKeyDrag(
  () => lane.value,
  () => props.keys,
  emit,
);

// A summary key stands for several, so it only jumps the playhead.
function onPress(event: PointerEvent, key: { t: number }) {
  if (!props.summary) return startDrag(event, key);
  if (event.button !== 0) return;

  release();
  seek(key.t);
}
</script>
