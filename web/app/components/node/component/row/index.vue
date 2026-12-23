<template>
  <div class="row">
    <label>{{ label }}</label>
    <div class="fields">
      <span v-if="source" class="row-bound-source">{{ source }}</span>
      <slot
        v-else
        :value="value"
        :update="update"
        :bind="{ value, 'onUpdate:value': update }"
      />
    </div>
    <NodeComponentRowBind v-if="path && kind" :path="path" :kind="kind" />
  </div>
</template>

<style scoped lang="postcss">
.row {
  .row-bound-source {
    @apply ui-well block flex-1 w-0 px-2 leading-6.5 truncate;
    @apply border-accent text-accent-light;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  name: string;
  path?: string;
  kind?: VariableKind;
  override?: { value: any; update: (next: unknown) => void };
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
