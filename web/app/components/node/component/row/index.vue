<template>
  <div class="row">
    <NodeComponentRowBind
      v-if="path && (source || (kind && !override?.partial))"
      :name="label"
      :path="path"
      :kind="kind"
    />
    <label v-else>{{ label }}</label>
    <div v-if="!source" class="fields">
      <slot
        :value="value"
        :update="update"
        :bind="{ value, 'onUpdate:value': update }"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  name: string;
  path?: string;
  kind?: VariableKind;
  override?: {
    value: any;
    update: (next: unknown) => void;
    partial?: boolean;
  };
}>();

const label = computed(() =>
  props.name
    .replace(/([a-z])\.?([A-Z])|\./g, "$1 $2")
    .replace(/(^|\s)[a-z]/g, (start) => start.toUpperCase()),
);

const { components, source } = useBoundSource(() => props.path);
const { field, set } = useMergedFields(components);

const segments = computed(() => props.path?.split(".") ?? []);

const value = computed(() => {
  if (props.override) return props.override.value;

  return props.path ? field(segments.value) : undefined;
});

function update(next: unknown) {
  if (props.override) return props.override.update(next);

  set(segments.value, next);
}
</script>
