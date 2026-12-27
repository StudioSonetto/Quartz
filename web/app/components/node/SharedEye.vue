<template>
  <button
    class="shared-eye"
    :title="title"
    :aria-label="title"
    :aria-disabled="last"
    @click.stop="toggle"
    @dblclick.stop
    @keydown.enter.space.stop
    @contextmenu.prevent.stop="openMenu"
  >
    <div :class="entry.here ? 'i-carbon-view' : 'i-carbon-view-off'"></div>
  </button>
</template>

<style scoped lang="postcss">
.shared-eye {
  @apply ml-2 text-inherit opacity-60 cursor-pointer transition-opacity;
  @apply hover:opacity-100 focus-visible:opacity-100;

  div {
    @apply ui-text-4;
  }

  &[aria-disabled="true"] {
    @apply opacity-20 cursor-not-allowed;
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ entry: SharedEntry }>();

const deck = useDeckStore();
const { hide, show } = useSharedStore();

const last = computed(
  () => props.entry.here && props.entry.slides.length === 1,
);

const title = computed(() => {
  if (last.value) return "Only on this slide. Delete it instead.";

  return props.entry.here ? "Hide on this slide" : "Show on this slide";
});

function toggle() {
  const { reference, here } = props.entry;
  const slide = deck.currentSlides?.id;

  if (slide) (here ? hide : show)(reference, [slide]);
}

function openMenu(event: MouseEvent) {
  const { reference, slides } = props.entry;
  const all = deck.slides.map((s) => s.id);
  const at = deck.currentSlidesIndex;

  const hiding = (label: string, icon: string, ids: string[]) => {
    const from = slides.filter((id) => ids.includes(id));

    return from.length && from.length < slides.length
      ? [{ label, icon, action: () => hide(reference, from) }]
      : [];
  };

  const items = [
    ...hiding("Hide Before This Slide", "i-carbon-skip-back", all.slice(0, at)),
    ...hiding(
      "Hide After This Slide",
      "i-carbon-skip-forward",
      all.slice(at + 1),
    ),
    ...(slides.length < all.length
      ? [
          {
            label: "Show on Every Slide",
            icon: "i-carbon-view",
            action: () => show(reference, all),
          },
        ]
      : []),
  ];

  if (items.length) useContextMenu().open(event, items);
}
</script>
