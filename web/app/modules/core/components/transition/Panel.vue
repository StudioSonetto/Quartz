<template>
  <NodeComponent
    name="transition"
    :summary="summary"
    :icon="props.icon"
    :components="props.components"
  >
    <NodeComponentRow name="kind" path="kind" v-slot="{ bind }">
      <NodeComponentRowFieldSelect
        :options="SLIDE_TRANSITION_KINDS"
        v-bind="bind"
      />
    </NodeComponentRow>
    <NodeComponentRow name="duration" path="duration" v-slot="{ bind }">
      <NodeComponentRowFieldNumber :min="0" v-bind="bind" />
    </NodeComponentRow>
    <NodeComponentRow name="easing" path="easing" v-slot="{ bind }">
      <NodeComponentRowFieldSelect :options="EASING_NAMES" v-bind="bind" />
    </NodeComponentRow>
  </NodeComponent>
</template>

<script setup lang="ts">
const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const summary = computed(() => mergedValue(props.components, ["kind"]));
</script>
