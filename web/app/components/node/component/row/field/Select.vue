<template>
  <div class="field select-field">
    <select
      :disabled="props.disabled"
      :value="props.value ?? ''"
      @change="
        $emit('update:value', ($event.target as HTMLSelectElement).value)
      "
    >
      <option v-for="option in items" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
  </div>
</template>

<style scoped lang="postcss">
.select-field {
  @apply ui-well;

  select {
    @apply w-full px-1 py-1 text-3 border-none!;

    &:disabled {
      @apply cursor-not-allowed;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string;
  options: readonly (string | { value: string; label: string })[];
  disabled?: boolean;
}>();

const items = computed(() =>
  props.options.map((o) =>
    typeof o === "string" ? { value: o, label: o } : o,
  ),
);

defineEmits<{
  "update:value": [value: string];
}>();
</script>
