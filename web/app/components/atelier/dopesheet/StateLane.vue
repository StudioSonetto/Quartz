<template>
  <div ref="lane" class="state-lane" @dragover="onDragOver" @drop="onDrop">
    <Transition name="state-lane-item">
      <span
        v-if="plan.start && !entrance && inView(0, view)"
        :key="plan.start"
        class="state-lane-start"
        :style="{ left: timePercent(0, view) }"
      >
        {{ plan.start }}
      </span>
    </Transition>
    <TransitionGroup name="state-lane-item">
      <div
        v-for="bar in bars"
        :key="bar.key"
        :class="[
          'state-lane-bar',
          bar.pose && bar.pose === activeState(props.node) && 'is-active',
        ]"
        :style="bar.style"
        :title="stateLabel(bar.pose)"
        @pointerdown="startDrag($event, bar.index)"
        @dblclick="removeBar(bar.index)"
        @contextmenu.prevent="openMenu($event, bar.index)"
      >
        <div
          class="state-lane-edge"
          @pointerdown.stop="startDrag($event, bar.index, 'from')"
        ></div>
        <span class="state-lane-name">{{ stateLabel(bar.pose) }}</span>
        <div
          class="state-lane-edge"
          @pointerdown.stop="startDrag($event, bar.index, 'to')"
        ></div>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped lang="postcss">
.state-lane {
  @apply absolute inset-0;

  .state-lane-start {
    @apply absolute top-1/2 -translate-y-1/2;
    @apply ui-text-3 whitespace-nowrap opacity-60 pointer-events-none;
  }

  .state-lane-bar {
    @apply absolute inset-y-1 flex min-w-1 overflow-hidden;
    @apply border-rd bg-light-200/20 hover:bg-light-200/30;
    @apply cursor-grab active:cursor-grabbing;
    @apply transition-colors duration-150;

    &.is-active {
      @apply bg-accent text-dark-900;
    }
  }

  .state-lane-edge {
    @apply shrink-0 w-1.5 max-w-1/3 cursor-ew-resize;
    @apply hover:bg-light-200/40;
  }

  .state-lane-name {
    @apply flex-1 min-w-0 self-center truncate;
    @apply ui-text-3 leading-none select-none;
  }

  .state-lane-item-enter-active,
  .state-lane-item-leave-active {
    @apply transition-[opacity,transform] duration-200;
  }

  .state-lane-item-leave-active {
    @apply pointer-events-none;
  }

  .state-lane-item-enter-from,
  .state-lane-item-leave-to {
    @apply opacity-0 scale-90;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ node: string; keys: StateKey[] }>();

const { view, seek } = usePlayhead();
const { activeState, editPose } = useAnimationState();
const { save, easeKey, place } = useStatePlan();
const { drop } = useEntrances();
const startTimeDrag = useTimeDrag();
const openKeyMenu = useKeyMenu();

const lane = useTemplateRef<HTMLElement>("lane");

const entrance = computed(() => readMoves(props.keys).enter);

const plan = computed(() => joinEnter(readMoves(props.keys)));

const poseOf = (index: number) =>
  entrance.value && !index ? ENTER_STATE : plan.value.moves[index]!.name;

const bars = computed(() =>
  plan.value.moves.flatMap(({ name, from, to }, index) => {
    const style = spanStyle(from, to, view);

    const nth = plan.value.moves
      .slice(0, index)
      .filter((move) => move.name === name).length;

    const pose = poseOf(index);

    return style ? [{ key: `${pose}:${nth}`, pose, index, style }] : [];
  }),
);

const laneBox = () => lane.value!.getBoundingClientRect();

function startDrag(event: PointerEvent, index: number, edge?: "from" | "to") {
  if (event.button !== 0) return;

  event.preventDefault();

  const pressed = plan.value;
  const move = pressed.moves[index]!;
  const side = edge ?? "from";
  const box = laneBox();
  const grab = timeAtPointer(box, event.clientX, view) - move[side];
  let moved = false;

  startTimeDrag(
    event,
    box,
    (t) => {
      const by = t - move[side];

      if (!by && !moved) return;

      moved = true;

      const next = dragMove(pressed, index, by, edge);

      draggedKeyTime.value = next.moves[index]![side];
      save(props.node, next);
    },
    {
      label: "Move state",
      grab,
      skip: () => {
        const { from, to } = plan.value.moves[index] ?? move;

        return [from, to];
      },
      onEnd: () => {
        draggedKeyTime.value = null;

        if (!moved) editPose(props.node, poseOf(index));
      },
    },
  );
}

function removeBar(index: number) {
  if (poseOf(index) === ENTER_STATE) drop(props.node, ENTER_STATE);
  else save(props.node, removeMove(plan.value, index));
}

function openMenu(event: MouseEvent, index: number) {
  const move = plan.value.moves[index]!;

  openKeyMenu(event, {
    easings: STATE_EASINGS,
    easing: move.easing ?? "",
    onEase: (easing) => easeKey(props.node, move.to, easing),
    onJump: () => seek(move.to),
    onRemove: () => removeBar(index),
  });
}

function onDragOver(event: DragEvent) {
  if (event.dataTransfer?.types.includes(STATE_DRAG)) event.preventDefault();
}

function onDrop(event: DragEvent) {
  const dragged = event.dataTransfer?.getData(STATE_DRAG);

  if (!dragged) return;

  event.preventDefault();

  const { node, name } = JSON.parse(dragged);

  if (node === props.node)
    place(node, name, timeAtPointer(laneBox(), event.clientX, view));
}
</script>
