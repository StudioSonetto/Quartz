<template>
  <div ref="root" class="component-list">
    <div class="component-list-entries">
      <slot />
    </div>
    <div class="component-list-footer">
      <p v-if="!props.count" class="component-list-empty">none</p>
      <template v-if="props.movable">
        <UIButton
          variant="icon"
          aria-label="Move up"
          :disabled="!selected"
          @click="move(-1)"
        >
          <div class="i-carbon-arrow-up"></div>
        </UIButton>
        <UIButton
          variant="icon"
          aria-label="Move down"
          :disabled="selected === null || selected === props.count - 1"
          @click="move(1)"
        >
          <div class="i-carbon-arrow-down"></div>
        </UIButton>
      </template>
      <UIButton
        variant="icon"
        aria-label="Add"
        :disabled="props.count >= props.max"
        @click="add"
      >
        <div class="i-carbon-add"></div>
      </UIButton>
      <UIButton
        variant="icon"
        aria-label="Remove"
        :disabled="selected === null || props.count <= props.min"
        @click="remove"
      >
        <div class="i-carbon-subtract"></div>
      </UIButton>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.component-list {
  @apply flex flex-col w-full text-3;

  .component-list-entries {
    @apply flex flex-col -mx-[calc(0.5rem+1px)];
  }

  .component-list-footer {
    @apply flex items-center justify-end gap-1 h-7;

    .component-list-empty {
      @apply m-0 mr-auto opacity-60;
    }
  }
}
</style>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    count: number;
    min?: number;
    max?: number;
    adds?: ContextMenuItem[];
    movable?: boolean;
  }>(),
  { min: 0, max: Infinity },
);

const emit = defineEmits<{
  add: [];
  remove: [index: number];
  select: [index: number];
  move: [from: number, to: number];
}>();

const selected = ref<number | null>(null);
const open = ref(new Set<number>());

function select(index: number) {
  selected.value = index;
  emit("select", index);
}

function toggle(index: number) {
  if (open.value.has(index)) open.value.delete(index);
  else open.value.add(index);
}

provideComponentList({ selected, open, select, toggle });

const root = useTemplateRef<HTMLElement>("root");

onClickOutside(root, () => {
  selected.value = null;
});

const menu = useContextMenu();

function add(event: MouseEvent) {
  if (!props.adds) return insert(() => emit("add"));

  menu.open(
    event,
    props.adds.map(({ label, action }) => ({
      label,
      action: () => insert(action!),
    })),
  );
}

function insert(run: () => void) {
  const index = props.count;

  run();

  selected.value = index;
  open.value.add(index);
}

function move(by: number) {
  const from = selected.value;
  const to = (from ?? -1) + by;

  if (from === null || from >= props.count || to < 0 || to >= props.count)
    return;

  emit("move", from, to);

  open.value = new Set(
    [...open.value].map((i) => (i === from ? to : i === to ? from : i)),
  );
  selected.value = to;
}

function remove() {
  const index = selected.value;

  if (index === null) return;

  emit("remove", index);

  const next = new Set<number>();

  for (const i of open.value) {
    if (i === index) continue;

    next.add(i > index ? i - 1 : i);
  }

  open.value = next;
  selected.value = null;
}
</script>
