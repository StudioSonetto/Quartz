<template>
  <Modal ref="modal" title="Share on every slide" @close="closed">
    <div class="shared-prompt">
      <p>
        Use this slide's version on {{ count }} other
        {{ count === 1 ? "slide" : "slides" }}? What's different there will be
        replaced.
      </p>
      <div class="shared-prompt-actions">
        <UIButton variant="ghost" @click="choose(false)">Cancel</UIButton>
        <UIButton @click="choose(true)">Replace</UIButton>
      </div>
    </div>
  </Modal>
</template>

<style scoped lang="postcss">
.shared-prompt {
  @apply flex flex-col gap-6 max-w-[28rem];

  .shared-prompt-actions {
    @apply flex justify-end gap-4;
  }
}
</style>

<script setup lang="ts">
const modal = useTemplateRef<{ open: () => void; close: () => void }>("modal");

const count = ref(0);

let replace = false;

watch(sharedPrompt, (prompt) => {
  if (!prompt) return;

  count.value = prompt.slides;
  modal.value?.open();
});

function choose(choice: boolean) {
  replace = choice;
  modal.value?.close();
}

function closed() {
  sharedPrompt.value?.answer(replace);
  replace = false;
}
</script>
