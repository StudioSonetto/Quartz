<template>
  <div class="bar" @contextmenu.prevent>
    <template v-for="(group, i) in [tools, placers]" :key="i">
      <div v-if="i" class="divider"></div>
      <Tooltip v-for="tool in group" :key="tool.id" :description="tool.label">
        <UIButton
          variant="chip"
          :aria-label="tool.label"
          :aria-pressed="tool.id === `core.tool.${activeTool}`"
          @click="run(tool.id)"
        >
          <div :class="tool.icon"></div>
        </UIButton>
      </Tooltip>
    </template>
    <Tooltip description="Add (N)">
      <UIButton
        variant="chip"
        aria-label="Add (N)"
        aria-haspopup="dialog"
        @click="run('core.view.addNode')"
      >
        <div class="i-carbon-add-alt"></div>
      </UIButton>
    </Tooltip>
    <AtelierSelectionActions />
    <AtelierModeLabel />
  </div>
</template>

<style scoped lang="postcss">
.bar {
  @apply flex flex-wrap items-center gap-1;

  button [class*="i-"] {
    @apply transition-opacity duration-200!;
  }

  button[aria-pressed="false"] [class*="i-"] {
    @apply opacity-60;
  }

  .divider {
    @apply w-px h-4 mx-1 bg-dark-200;
  }
}
</style>

<script setup lang="ts">
const { activeTool } = storeToRefs(useAtelierStore());
const { run } = useCommands();

const all = allCommands()
  .filter((c) => c.category === "Tools")
  .map((c) => ({
    ...c,
    label: c.keys ? `${c.title} (${formatShortcut(c.keys[0])})` : c.title,
  }));

const places = ({ id }: { id: string }) =>
  !!getNodeType(id.replace("core.tool.", "") as NodeType);

const tools = all.filter((tool) => !places(tool));
const placers = all.filter(places);
</script>
