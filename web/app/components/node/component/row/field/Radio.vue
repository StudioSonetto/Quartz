<template>
  <div class="field radio-field">
    <fieldset>
      <button
        v-for="option in props.options"
        @click="selectOption(option.value)"
        :disabled="props.disabled"
        :class="{ selected: isSelected(option.value) }"
        :aria-pressed="isSelected(option.value)"
        :title="option.label ?? option.value"
        :aria-label="option.label ?? option.value"
        class="option"
        :key="option.value"
      >
        <span v-if="option.icon" class="option-icon" :class="option.icon" />
        <template v-else>{{ option.label ?? option.value }}</template>
      </button>
    </fieldset>
  </div>
</template>

<style scoped lang="postcss">
.radio-field {
  @apply ui-well;

  fieldset {
    @apply flex flex-1 flex-wrap p-0.5;

    .option {
      @apply flex flex-auto items-center justify-center min-h-5.5 px-1;
      @apply border-rd-sm text-neutral-400 transition-colors;
      @apply hover:text-light-200;
      @apply focus-visible:outline focus-visible:outline-1;
      @apply focus-visible:outline-accent-light;

      &.selected {
        @apply bg-dark-100 text-light-200;
      }

      &:disabled {
        @apply cursor-not-allowed;
      }
    }

    .option-icon {
      @apply text-3.5;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string | string[];
  options: {
    value: string;
    icon?: string;
    label?: string;
  }[];
  toggleMode?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:value": [value: string | string[]];
}>();

function isSelected(value: string) {
  if (props.toggleMode) {
    return Array.isArray(props.value) ? props.value.includes(value) : false;
  }

  return props.value === value;
}

function selectOption(value: string) {
  if (props.toggleMode) {
    const currentValues = Array.isArray(props.value) ? props.value : [];

    if (currentValues.includes(value)) {
      emit(
        "update:value",
        currentValues.filter((option) => option !== value),
      );
    } else {
      emit("update:value", [...currentValues, value]);
    }
  } else {
    emit("update:value", value);
  }
}
</script>
