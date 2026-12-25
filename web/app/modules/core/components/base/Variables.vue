<template>
  <NodeComponentList
    v-if="component"
    :key="component.node"
    :count="list.length"
    @add="add"
    @remove="remove"
  >
    <VariableEntry
      v-for="(entry, index) in list"
      :key="index"
      :index="index"
      :entry="entry"
      :problem="index === refusal?.index ? refusal.reason : problems.get(index)"
      :scope="scopes?.[index]"
      @rename="(to) => renameVariable(index, to)"
      @patch="(changes) => patch(index, changes)"
    />
  </NodeComponentList>
</template>

<script setup lang="ts">
// Not auto-imported: Nuxt only scans `app/components/`, not `app/modules/`.
import VariableEntry from "./VariableEntry.vue";

const props = defineProps<{
  components: ComponentModel[];
}>();

const deck = useDeckStore();
const { updateComponent } = deck;
const { inheritedNames, scopeFor } = useVariableScope();

const component = computed(() =>
  props.components.length === 1 ? props.components[0] : undefined,
);

const list = computed<VariableDef[]>(() => {
  const value = component.value?.data.variables;

  return Array.isArray(value) ? value : [];
});

const ownerNode = computed(() => {
  const target = component.value;

  return target ? deck.getNodeAsTree(target.node) : undefined;
});

const refusal = ref<{ index: number; reason: string }>();

watch(
  [() => component.value?.node, list, () => deck.allSlidesLoaded],
  () => (refusal.value = undefined),
);

const problems = computed(() =>
  variableProblems(
    list.value,
    ownerNode.value ? inheritedNames(ownerNode.value) : undefined,
  ),
);

const scopes = computed(() => {
  const node = ownerNode.value;
  const scope = node && scopeFor(node);

  return (
    scope && list.value.map(({ name }) => inVariable(scope, name, node.id))
  );
});

function write(next: VariableDef[]) {
  const target = component.value;

  if (!target) return;

  updateComponent({ ...target, data: { ...target.data, variables: next } });
}

function patch(index: number, changes: Partial<VariableDef>) {
  write(
    list.value.map((entry, i) =>
      i === index ? { ...entry, ...changes } : entry,
    ),
  );
}

function renameVariable(index: number, to: string) {
  const from = list.value[index]?.name;
  const sameName = list.value.filter((entry) => entry.name === from);

  // Fields follow the name, so one of two namesakes is renamed on its own.
  if (!component.value || !from || sameName.length > 1)
    return patch(index, { name: to });

  const reason = deck.renameVariable(component.value.node, from, to);

  refusal.value = reason ? { index, reason } : undefined;
}

function remove(index: number) {
  write(list.value.filter((_, i) => i !== index));
}

function add() {
  write([
    ...list.value,
    { name: "", kind: "colour", expression: VARIABLE_STARTERS.colour },
  ]);
}
</script>
