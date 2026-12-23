<template>
  <div class="field colour-field">
    <input
      type="color"
      :value="props.value ?? '#000000'"
      @input="$emit('update:value', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>

<style scoped lang="postcss">
.colour-field {
  @apply ui-well;

  input {
    @apply h-6.5! p-1 border-none;

    &::-webkit-color-swatch {
      @apply border-solid border-1 border-neutral-600 border-rd-sm;
    }

    &::-moz-color-swatch {
      @apply border-solid border-1 border-neutral-600 border-rd-sm;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string;
}>();

defineEmits<{
  "update:value": [value: string];
}>();
</script>
