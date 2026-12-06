<template>
  <NodeComponent name="path" :icon="props.icon" :components="props.components">
    <NodeComponentRow name="points">
      <p>{{ count }}</p>
    </NodeComponentRow>
    <NodeComponentRow v-if="hasOutlines" name="closed">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'open', icon: 'i-carbon-draw' },
          { value: 'closed', icon: 'i-carbon-closed-caption' },
        ]"
        :value="closed"
        @update:value="(v) => setClosed(one(v) === 'closed')"
      />
    </NodeComponentRow>
    <NodeComponentRow name="fill rule">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'evenodd', label: 'even-odd' },
          { value: 'nonzero', label: 'non-zero' },
        ]"
        :value="field(['fillRule'])"
        @update:value="(v) => set(['fillRule'], one(v))"
      />
    </NodeComponentRow>
  </NodeComponent>
</template>

<script setup lang="ts">
const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const { field, set } = useMergedFields(() => props.components);
const { updateComponent } = useDeckStore();

const contoursOf = (c: ComponentModel) => (c.data.contours ?? []) as Contour[];

const count = computed(() => {
  const totals = props.components.map((c) => pointCount(contoursOf(c)));

  return totals.every((t) => t === totals[0]) ? totals[0] : "—";
});

const hasOutlines = computed(() =>
  props.components.every((c) => contoursOf(c).length),
);

const closed = computed(() => {
  const states = props.components.map((c) => contoursOf(c).at(-1)?.closed);

  if (!states.every((s) => s === states[0])) return undefined;

  return states[0] ? "closed" : "open";
});

function setClosed(value: boolean) {
  for (const c of props.components)
    if (contoursOf(c).length)
      updateComponent(withData(c, setLastClosed(c.data as PathData, value)));
}
</script>
