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
      :adds="
        adds.length ? [...adds, { label: 'Custom', action: add }] : undefined
      "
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
  <div v-else-if="adds.length || enters.length > 1" class="states">
    <NodeComponentRow v-if="enters.length > 1" name="stagger">
      <NodeComponentRowFieldNumber
        :min="0"
        :step="TIME_STEP"
        :value="staggerOf(enters)"
        @update:value="(step: number) => setStagger(props.nodes, step)"
      />
    </NodeComponentRow>
    <UIButton
      v-if="adds.length"
      variant="icon"
      class="states-add"
      title="Add"
      @click="menu.open($event, adds)"
    >
      <div class="i-carbon-add"></div>
    </UIButton>
  </div>
</template>

<style scoped lang="postcss">
.states {
  @apply flex flex-col gap-3 [--unfold-gap:-0.75rem] w-full;

  .states-add {
    @apply self-end;
  }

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
  nodes: Tree[];
}>();

const deck = useDeckStore();
const { updateComponent } = deck;
const menu = useContextMenu();
const { addState, addsFor, entering, setStagger, holdersOf, drop } =
  useEntrances();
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

const adds = computed(() => addsFor(props.nodes));
const enters = computed(() => entering(props.nodes).map(({ enter }) => enter));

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

function add() {
  const target = component.value;

  if (!target) return;

  let n = 1;
  while (states.value[`state-${n}`]) n++;

  const name = `state-${n}`;

  addState(target.node, name, { overrides: {} });
  editPose(target.node, name);
}

function remove(index: number) {
  const target = component.value;
  const name = names.value[index];

  if (!target || !name) return;

  ids.delete(name);
  drop(target.node, name);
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

  const taken =
    to === DEFAULT_NAME || to === from || states.value[to] || isBuiltIn(to);

  if (!target || !to || taken) return;

  if (activeState(target.node) === from) setState(target.node, to);

  ids.set(to, idOf(from));
  ids.delete(from);

  for (const updated of renameState(holdersOf(target.node), from, to))
    updateComponent(updated);
}
</script>
