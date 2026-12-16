<template>
  <div v-if="node" :key="node" class="states">
    <Transition name="unfold">
      <div v-if="names.length" class="unfold">
        <button
          :class="['states-default', atDefault && 'is-active']"
          @click="toDefault"
        >
          {{ DEFAULT_NAME }}
        </button>
      </div>
    </Transition>
    <NodeComponentList
      :count="names.length"
      @add="add"
      @remove="remove"
      @select="(index) => editPose(node!, names[index]!)"
    >
      <TransitionGroup name="unfold">
        <div v-for="(name, index) in names" :key="idOf(name)" class="unfold">
          <StateEntry
            :node="node"
            :index="index"
            :name="name"
            :active="activeState(node) === name"
            @rename="(to) => rename(name, to)"
            @patch="(changes) => patch(name, changes)"
            @reset="(type, field) => resetField(name, type, field)"
          />
        </div>
      </TransitionGroup>
    </NodeComponentList>
  </div>
</template>

<style scoped lang="postcss">
.states {
  @apply flex flex-col gap-3 [--unfold-gap:-0.75rem] w-full;

  .states-default {
    @apply p-0 border-none bg-transparent text-inherit text-left;
    @apply ui-text-3 cursor-pointer transition-colors;

    &.is-active {
      @apply text-accent;
    }
  }
}
</style>

<script setup lang="ts">
// Not auto-imported:
import StateEntry from "./StateEntry.vue";

const props = defineProps<{
  components: ComponentModel[];
}>();

const deck = useDeckStore();
const { updateComponent } = deck;
const { atDefault, activeState, editPose, setState, toDefault } =
  useAnimationState();

const component = computed(() =>
  props.components.length === 1 ? props.components[0] : undefined,
);

const states = computed<Record<string, any>>(
  () => component.value?.data?.states ?? {},
);

const node = computed(() => component.value?.node);
const names = useStableList(() => Object.keys(states.value));

const ids = new Map<string, number>();
let lastId = 0;

function idOf(name: string) {
  if (!ids.has(name)) ids.set(name, ++lastId);

  return ids.get(name)!;
}

function write(next: Record<string, any>) {
  const target = component.value;

  if (!target) return;

  updateComponent({ ...target, data: { ...target.data, states: next } });
}

const holdersOf = (node: string) => [
  ...deck.componentsOf(node),
  ...deck
    .peersOf(node, "core.base")
    .flatMap((peer) => deck.componentsOf(peer.node.id))
    .filter(({ type }) => type !== "core.base"),
];

function add() {
  const target = component.value;

  if (!target) return;

  let n = 1;
  while (states.value[`state-${n}`]) n++;

  const name = `state-${n}`;

  write({
    ...states.value,
    [name]: { easing: DEFAULT_STATE_EASING, overrides: {} },
  });
  editPose(target.node, name);
}

function remove(index: number) {
  const target = component.value;
  const name = names.value[index];

  if (!target || !name) return;

  ids.delete(name);

  for (const updated of removeState(holdersOf(target.node), name))
    updateComponent(updated);
}

function patch(name: string, changes: Record<string, any>) {
  write({ ...states.value, [name]: { ...states.value[name], ...changes } });
}

function resetField(name: string, type: ComponentType, field: string) {
  const target = component.value;

  if (!target) return;

  const override = overridesFor(target.data, name, type) ?? {};

  updateComponent({
    ...target,
    data: withOverride(target.data, name, type, withoutField(override, field)),
  });
}

function rename(from: string, to: string) {
  const target = component.value;

  const taken = to === DEFAULT_NAME || to === from || states.value[to];

  if (!target || !to || taken) return;

  if (activeState(target.node) === from) setState(target.node, to);

  ids.set(to, idOf(from));
  ids.delete(from);

  for (const updated of renameState(holdersOf(target.node), from, to))
    updateComponent(updated);
}
</script>
