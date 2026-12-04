<template>
  <dialog
    ref="lightbox"
    class="lightbox"
    :aria-label="media?.title"
    @click="close"
    @close="onClose"
    @transitionend.self="onTransitionEnd"
  >
    <video
      v-if="media?.video"
      :src="media.video"
      autoplay
      muted
      loop
      playsinline
    />
    <NuxtImg
      v-else-if="media?.image"
      :src="media.image"
      format="webp"
      :alt="media.title"
    />
  </dialog>
</template>

<style scoped lang="postcss">
.lightbox {
  @apply fixed inset-0 w-full h-full max-w-none max-h-none;
  @apply items-center justify-center border-none bg-transparent cursor-zoom-out;
  @apply opacity-0 scale-95;
  @apply transition-all transition-discrete;

  &[open] {
    @apply flex opacity-100 scale-100;
  }

  &::backdrop {
    @apply bg-transparent;
    @apply transition-all transition-discrete;
  }

  &[open]::backdrop {
    @apply bg-dark-900/85;
  }

  img,
  video {
    @apply block max-w-[80vw] max-h-[72svh] border-rd;
  }
}

@starting-style {
  .lightbox[open] {
    @apply opacity-0 scale-95;
  }

  .lightbox[open]::backdrop {
    @apply bg-transparent;
  }
}
</style>

<script setup lang="ts">
type Media = { title: string; image?: string; video?: string };

const lightbox = useTemplateRef<HTMLDialogElement>("lightbox");
const media = ref<Media>();

const close = () => lightbox.value?.close();

const onClose = () => {
  if (!CSS.supports("transition-behavior: allow-discrete"))
    media.value = undefined;
};

const onTransitionEnd = (e: TransitionEvent) => {
  if (e.propertyName === "opacity" && !lightbox.value?.open)
    media.value = undefined;
};

defineExpose({
  open: (next: Media) => {
    if (!next.image && !next.video) return;

    media.value = next;
    lightbox.value?.showModal();
  },
});
</script>
