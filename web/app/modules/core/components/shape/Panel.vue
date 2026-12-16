<template>
  <NodeComponent name="shape" :icon="props.icon" :components="props.components">
    <NodeComponentRow name="kind" path="kind" v-slot="{ value, update }">
      <NodeComponentRowFieldSelect
        :options="kindOptions"
        :value="value"
        @update:value="(v) => setKind(v, update)"
      />
    </NodeComponentRow>
    <NodeComponentRow name="fill">
      <NodeComponentRowFieldRadio
        :options="paintOptions"
        :value="mixedFill ? undefined : fill.type"
        @update:value="(v) => setPaint('fill', v)"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="!mixedFill && fill.type === 'colour'"
      name="fill colour"
      path="fill.value"
      kind="colour"
    >
      <NodeComponentRowFieldColour
        :value="fill.value"
        @update:value="(v) => set(['fill'], { type: 'colour', value: v })"
      />
    </NodeComponentRow>
    <NodeComponentRow name="stroke">
      <NodeComponentRowFieldRadio
        :options="paintOptions"
        :value="mixedStroke ? undefined : stroke.type"
        @update:value="(v) => setPaint('stroke', v)"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="!mixedStroke && stroke.type === 'colour'"
      name="stroke colour"
      path="stroke.value"
      kind="colour"
    >
      <NodeComponentRowFieldColour
        :value="stroke.value"
        @update:value="(v) => set(['stroke'], { type: 'colour', value: v })"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="!mixedStroke && stroke.type === 'colour'"
      name="stroke width"
      path="strokeWidth"
      kind="number"
      v-slot="{ value, update }"
    >
      <NodeComponentRowFieldNumber
        :min="0"
        :value="value"
        @update:value="update"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="kind === 'rect'"
      name="radius"
      path="radius"
      kind="number"
      v-slot="{ value, update }"
    >
      <NodeComponentRowFieldNumber
        :min="0"
        :value="value"
        @update:value="update"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="kind === 'rect'"
      name="corners"
      path="corners"
      v-slot="{ value, update }"
    >
      <NodeComponentRowFieldRadio
        :options="cornerOptions"
        toggleMode
        :value="value"
        @update:value="update"
      />
    </NodeComponentRow>
    <NodeComponentRow
      v-if="kind === 'polygon'"
      name="sides"
      path="sides"
      kind="number"
      v-slot="{ value, update }"
    >
      <NodeComponentRowFieldNumber
        :value="value"
        :min="3"
        :max="64"
        @update:value="update"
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
const { updateWithContent } = useDeckStore();
const { getStoredComponent } = useNodeComponents();

const kindOptions = computed(() =>
  field(["kind"]) === "path" ||
  props.nodes.every((n) => getStoredComponent(n.id, "core.path"))
    ? [...SHAPE_KINDS, { value: "path", label: "custom" }]
    : SHAPE_KINDS,
);

const cornerOptions = [
  { value: "tl", icon: "i-carbon-arrow-up-left", label: "top left" },
  { value: "tr", icon: "i-carbon-arrow-up-right", label: "top right" },
  { value: "br", icon: "i-carbon-arrow-down-right", label: "bottom right" },
  { value: "bl", icon: "i-carbon-arrow-down-left", label: "bottom left" },
];

const paintOptions = [
  { value: "none", icon: "i-carbon-error-outline" },
  { value: "colour", icon: "i-carbon-color-palette" },
];

function setPaint(key: "fill" | "stroke", next: string | string[]) {
  const type = one(next);
  const previous = field([key]) as { value?: string } | undefined;

  const paint =
    type === "colour"
      ? { type: "colour", value: previous?.value ?? "#3B82F6" }
      : { type: "none", value: previous?.value };
  const widen =
    key === "stroke" && type === "colour" && field(["strokeWidth"]) === 0;

  for (const c of props.components)
    updateWithContent(
      withData(c, { [key]: paint, ...(widen && { strokeWidth: 1 }) }),
    );
}

function setKind(next: string | string[], update: (value: unknown) => void) {
  const value = one(next);

  update(value);

  if (value === "line" && stroke.value.type !== "colour")
    setPaint("stroke", "colour");
}

const kind = computed(() => field(["kind"]));

const { mixed: mixedFill, paint: fill } = usePaintField(
  () => props.components,
  field,
  "fill",
);
const { mixed: mixedStroke, paint: stroke } = usePaintField(
  () => props.components,
  field,
  "stroke",
);
</script>
