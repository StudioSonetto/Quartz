<template>
  <div class="field dropdown-field">
    <div>
      <input
        ref="input"
        type="text"
        :value="props.value ?? ''"
        @input="
          $emit('update:value', ($event.target as HTMLInputElement).value)
        "
        spellcheck="false"
      />
      <div class="dropdown-caret i-carbon-chevron-down"></div>
      <div
        v-if="focused && filteredOptions.length > 0"
        class="dropdown"
        @mousedown.prevent
      >
        <button
          v-for="option in filteredOptions"
          :key="option"
          @click="selectOption(option)"
        >
          {{ option }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.dropdown-field {
  @apply ui-well;

  div {
    @apply relative;

    input {
      @apply w-full pl-2 pr-7 py-1 text-3 border-none;
    }

    .dropdown-caret {
      @apply absolute right-2 top-1/2 -translate-y-1/2;
      @apply text-neutral-400 pointer-events-none;
    }

    .dropdown {
      @apply absolute z-99 w-full;
      @apply flex flex-col;
      @apply bg-dark-900 px-2 py-2;
      @apply border-rd border-solid border-1 border-dark-200;
      @apply overflow-y-scroll max-h-[12vh];

      button {
        @apply flex justify-start py-2;
      }
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  value?: string;
  options: string[];
}>();

const emit = defineEmits<{
  "update:value": [value: string];
}>();

const input = ref<HTMLInputElement>();

const { focused } = useFocus(input);

const filteredOptions = computed(() => {
  return props.options.filter((option) =>
    option.toLowerCase().includes(input.value?.value.toLowerCase() ?? ""),
  );
});

function selectOption(option: string) {
  input.value!.value = option;

  emit("update:value", option);

  focused.value = false;
}

watch(focused, (value) => {
  if (!value && input.value?.value) {
    selectOption(filteredOptions.value[0] ?? "");
  }
});
</script>
