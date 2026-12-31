<template>
  <div
    class="poll-choice"
    :class="{ 'poll-choice-selected': list?.selected.value === props.index }"
    @click="list?.select(props.index)"
    @focusin="list?.select(props.index)"
  >
    <Transition name="poll-choice-slide">
      <button
        v-if="props.quiz"
        type="button"
        class="poll-choice-correct"
        :class="{ 'poll-choice-correct-on': props.option.correct }"
        :aria-pressed="!!props.option.correct"
        aria-label="Correct answer"
        data-tooltip="Correct answer"
        @click="emit('patch', { correct: !props.option.correct })"
      >
        <Transition name="poll-choice-pop">
          <span
            v-if="props.option.correct"
            class="i-carbon-checkmark-filled"
          ></span>
          <span v-else class="i-carbon-radio-button"></span>
        </Transition>
      </button>
    </Transition>
    <NodeComponentRowFieldText
      grow
      :maxlength="100"
      :value="props.option.text"
      :input-attrs="{ 'aria-label': `Option ${props.index + 1}` }"
      @update:value="(text: string) => emit('patch', { text })"
    />
  </div>
</template>

<style scoped lang="postcss">
.poll-choice {
  @apply flex items-center mx-1.5 p-0.5;
  @apply border-solid border border-transparent border-rd;
  @apply transition-colors;

  &.poll-choice-selected {
    @apply border-accent-light;
  }

  .poll-choice-correct {
    @apply flex flex-none w-6 mr-1 p-1 text-4;
    @apply text-neutral-400;
    @apply hover:text-light-200 transition-colors;
    @apply focus-visible:outline focus-visible:outline-1;
    @apply focus-visible:outline-accent-light;

    &.poll-choice-correct-on {
      @apply text-light-200;
    }

    &.poll-choice-slide-enter-active,
    &.poll-choice-slide-leave-active {
      @apply overflow-hidden transition-all duration-200;
      @apply motion-reduce:transition-none;
    }

    &.poll-choice-slide-enter-from,
    &.poll-choice-slide-leave-to {
      @apply w-0 mr-0 px-0 opacity-0;
    }
  }

  .poll-choice-pop-enter-active {
    @apply transition duration-150 ease-out motion-reduce:transition-none;
  }

  .poll-choice-pop-enter-from {
    @apply opacity-0 scale-50;
  }

  .poll-choice-pop-leave-active {
    @apply hidden;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{
  option: PollOption;
  index: number;
  quiz: boolean;
}>();

const emit = defineEmits<{ patch: [changes: Partial<PollOption>] }>();

const list = useComponentList();
</script>
