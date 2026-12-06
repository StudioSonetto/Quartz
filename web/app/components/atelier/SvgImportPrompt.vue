<template>
  <Modal ref="modal" title="Large SVG" @close="closed">
    <div class="svg-import-prompt">
      <p>
        This SVG has {{ count.toLocaleString("en") }} shapes. Import as shapes
        or as an image?
      </p>
      <div class="svg-import-prompt-actions">
        <UIButton @click="choose('shapes')">Shapes</UIButton>
        <UIButton @click="choose('image')">Image</UIButton>
      </div>
    </div>
  </Modal>
</template>

<style scoped lang="postcss">
.svg-import-prompt {
  @apply flex flex-col gap-6;

  .svg-import-prompt-actions {
    @apply flex justify-end gap-4;
  }
}
</style>

<script setup lang="ts">
const modal = useTemplateRef<{ open: () => void; close: () => void }>("modal");

const count = computed(() => svgImportPrompt.value?.count ?? 0);

let picked: ImportChoice | null = null;

watch(svgImportPrompt, (prompt) => {
  if (prompt) modal.value?.open();
});

function choose(choice: ImportChoice) {
  picked = choice;
  modal.value?.close();
}

function closed() {
  svgImportPrompt.value?.answer(picked ?? "cancelled");
  picked = null;
}
</script>
