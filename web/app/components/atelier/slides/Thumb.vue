<template>
  <div
    ref="thumb"
    @click="!isSelected && (currentSlidesIndex = props.index)"
    @contextmenu.prevent="openMenu"
    :class="{
      'opacity-60 cursor-pointer': !isSelected,
    }"
    class="slide-thumb"
  >
    <AtelierRenderSnapshot v-if="slide" :deck="slide.deck" :slides="slide.id" />
    <div class="overlay">
      <div
        v-if="isSelected"
        @click.stop="openMenu"
        class="i-carbon-overflow-menu-horizontal menu"
      ></div>
      <p class="indicator">
        {{ props.index + 1 }}
      </p>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.slide-thumb {
  @apply aspect-video min-w-[100px];
  @apply transition-opacity transform-gpu border-rd overflow-hidden;

  .overlay {
    @apply text-dark-900;

    .menu {
      @apply absolute top-2 right-3;
      @apply ui-text-5 cursor-pointer;
      @apply opacity-0 transition-opacity;
    }

    .indicator {
      @apply absolute bottom-2 left-3;
      @apply ui-text-3 transition-opacity;
    }
  }

  &:hover {
    .menu {
      @apply opacity-100;
    }
  }
}
</style>

<script setup lang="ts">
const { deleteSlides } = useDeckStore();
const { slides, currentSlidesIndex } = storeToRefs(useDeckStore());
const { copySlide, pasteSlide, duplicateSlide } = useClipboardStore();
const { slideClipboard } = storeToRefs(useClipboardStore());

const props = defineProps<{
  index: number;
}>();

const slide = computed(() => slides.value[props.index]);

const isSelected = computed(() => currentSlidesIndex.value === props.index);

const thumb = useTemplateRef<HTMLDivElement>("thumb");

function reveal() {
  if (!isSelected.value) return;

  thumb.value?.scrollIntoView({
    behavior: "smooth",
    inline: "nearest",
    block: "nearest",
  });
}

watch(isSelected, reveal);
onMounted(reveal);

function openMenu(event: MouseEvent) {
  const target = slide.value;

  if (!target) return;

  useContextMenu().open(event, [
    {
      label: "Copy",
      icon: "i-carbon-copy",
      action: () => copySlide(target.id).catch(console.error),
    },
    {
      label: "Duplicate",
      icon: "i-carbon-replicate",
      action: () => duplicateSlide(target.id).catch(console.error),
    },
    ...(slideClipboard.value
      ? [
          {
            label: "Paste",
            icon: "i-carbon-paste",
            action: () => pasteSlide(props.index).catch(console.error),
          },
        ]
      : []),
    ...(slides.value.length > 1
      ? [
          {
            label: "Delete",
            icon: "i-carbon-trash-can",
            danger: true,
            action: () => deleteSlides(target.id),
          },
        ]
      : []),
  ]);
}
</script>
