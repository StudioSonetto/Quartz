<template>
  <div ref="card" class="asset-thumbnail">
    <img
      v-if="thumbnail && 'picture' in thumbnail"
      class="asset-thumbnail-picture"
      :src="thumbnail.picture"
      :alt="props.asset.name"
      draggable="false"
    />
    <div v-else class="asset-thumbnail-text">
      <p class="asset-thumbnail-name">{{ props.asset.name }}</p>
      <p v-if="thumbnail">Has an error</p>
      <p v-else-if="source" class="asset-thumbnail-lines">{{ firstLines }}</p>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.asset-thumbnail {
  @apply w-full h-full bg-dark-900;

  .asset-thumbnail-picture {
    @apply w-full h-full object-cover block;
  }

  .asset-thumbnail-text {
    @apply flex flex-col gap-2 h-full p-3 text-left ui-text-3;

    .asset-thumbnail-name {
      @apply truncate;
    }

    .asset-thumbnail-lines {
      @apply flex-1 min-h-0 overflow-hidden;
      @apply font-mono text-xs whitespace-pre opacity-60;
    }
  }
}
</style>

<script setup lang="ts">
const props = defineProps<{ asset: Asset }>();

const store = useAssetsStore();

const card = useTemplateRef<HTMLElement>("card");
const visible = useElementVisibility(card);

const thumbnail = shallowRef<Thumbnail>();

const source = computed(() =>
  visible.value ? store.shaderText(props.asset.name) : undefined,
);

const firstLines = computed(() => source.value?.split("\n", 6).join("\n"));

watch([visible, source, () => props.asset.url], async (_, __, onCleanup) => {
  let current = true;

  onCleanup(() => (current = false));

  const { asset } = props;

  if (!visible.value) return;
  if (store.isShader(asset.name) && typeof source.value !== "string") return;

  const next = await drawThumbnail(asset, source.value ?? undefined);

  if (current) thumbnail.value = next;
});
</script>
