<template>
  <TransitionGroup name="fade-fast">
    <div v-if="buttons.length" key="divider" class="selection-divider"></div>
    <UIButton
      v-for="command in buttons"
      :key="command.id"
      variant="chip"
      :title="command.title"
      @click="run(command.id)"
    >
      <div :class="command.icon"></div>
    </UIButton>
  </TransitionGroup>
</template>

<style scoped lang="postcss">
.selection-divider {
  @apply w-px h-4 mx-1 bg-dark-200;
}
</style>

<script setup lang="ts">
const { enabledCommands, run } = useCommands();

const buttons = useStableList(() =>
  enabledCommands.value
    .filter((c) => c.enabled && c.command.menu?.selection !== undefined)
    .map((c) => c.command)
    .sort((a, b) => a.menu!.selection! - b.menu!.selection!),
);
</script>
