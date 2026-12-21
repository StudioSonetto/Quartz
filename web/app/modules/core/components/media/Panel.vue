<template>
  <NodeComponent name="media" :icon="props.icon" :components="props.components">
    <NodeComponentRow name="asset" path="src" v-slot="{ value }">
      <NodeComponentRowFieldSelect
        :options="['', ...mediaNames]"
        :value="value"
        @update:value="setAsset"
      />
    </NodeComponentRow>
    <NodeComponentRow name="fit" path="fit" v-slot="{ bind }">
      <NodeComponentRowFieldRadio
        :options="[
          { value: 'cover', icon: 'i-carbon-fit-to-screen' },
          { value: 'contain', icon: 'i-carbon-center-square' },
          { value: 'fill', icon: 'i-carbon-maximize' },
        ]"
        v-bind="bind"
      />
    </NodeComponentRow>
    <NodeComponentRow
      name="border radius"
      path="borderRadius"
      kind="number"
      v-slot="{ bind }"
    >
      <NodeComponentRowFieldNumber :min="0" v-bind="bind" />
    </NodeComponentRow>
    <NodeComponentMediaRows v-if="isVideo" />
  </NodeComponent>
</template>

<script setup lang="ts">
import { applyMediaAsset } from "./apply";

const props = defineProps<{
  components: ComponentModel[];
  nodes: Tree[];
  icon: string;
}>();

const { mediaNames } = storeToRefs(useAssetsStore());

const isVideo = computed(() =>
  props.components.every((c) => assetKind(c.data.src ?? "") === "video"),
);

const setAsset = (name: string) =>
  applyMediaAsset(
    props.nodes.map((n) => n.id),
    name,
  );
</script>
