<!-- Definitely need to split out the file ltr on lol  -->

<template>
  <AtelierInspectorView
    name="Assets"
    :actions="[
      {
        icon: 'i-carbon-cloud-upload',
        tooltip: 'Upload asset',
        onClick: () => open(),
      },
    ]"
  >
    <div ref="dropZone" class="asset-drop" :class="{ over: isOverDropZone }">
      <div ref="listEl" class="list" :style="{ height: `${layout.height}px` }">
        <div
          v-for="asset in placed"
          :key="asset.name"
          class="item"
          :style="layout.boxes[asset.name]"
          draggable="true"
          @dragstart="onDragStart($event, asset.name)"
          @dragend="assetDrag.end()"
          @contextmenu.prevent="
            useContextMenu().open($event, [
              {
                label: 'Delete',
                icon: 'i-carbon-trash-can',
                danger: true,
                action: () =>
                  currentSlides &&
                  deleteAssets(currentSlides.deck, filesOf(asset)),
              },
            ])
          "
        >
          <button
            v-if="store.isImage(asset.name)"
            @click="openMediaModal(asset)"
          >
            <NuxtImg
              :src="asset.url"
              :alt="asset.name"
              @load="onImageLoad($event, asset.name)"
            />
          </button>
          <button
            v-else-if="store.isVideo(asset.name)"
            @click="openMediaModal(asset)"
          >
            <video
              :src="`${asset.url}#t=0.1`"
              muted
              playsinline
              preload="metadata"
              @loadedmetadata="onVideoLoad($event, asset.name)"
            />
          </button>
          <button
            v-else-if="familyOf.has(asset.name)"
            class="px-3"
            @click="openFontModal(familyOf.get(asset.name)!)"
          >
            <p
              class="text-xl"
              :style="typographyStyle({ font: familyOf.get(asset.name) })"
            >
              {{ familyOf.get(asset.name) }}
            </p>
            <p class="ui-text-3 opacity-60">
              {{ filesOf(asset).length }}
              {{ filesOf(asset).length === 1 ? "variant" : "variants" }}
            </p>
          </button>
          <button
            v-else-if="hasThumbnail(assetKind(asset.name))"
            @click="openMediaModal(asset)"
          >
            <AtelierInspectorAssetThumbnail :asset="asset" />
          </button>
          <button v-else>
            <p>Unsupported asset: {{ asset.name }}</p>
          </button>
        </div>
      </div>
    </div>
    <Modal ref="mediaPreviewModal" :title="previewTitle" @close="closeModal">
      <NuxtImg
        v-if="openModal === 'image' && selectedAsset"
        class="w-full h-full"
        @click="mediaPreviewModal?.close()"
        :src="selectedAsset.url"
        alt="preview"
      />
      <video
        v-else-if="openModal === 'video' && selectedAsset"
        class="w-full h-full"
        :src="selectedAsset.url"
        controls
        autoplay
        playsinline
      />
      <AtelierInspectorAssetPreview
        v-else-if="hasThumbnail(openModal) && selectedAsset"
        :key="selectedAsset.name"
        :asset="selectedAsset"
      />
    </Modal>
    <Modal
      ref="fontPreviewModal"
      :title="`${selectedFamily}`"
      @close="closeModal"
    >
      <div
        v-if="openModal === 'font' && selectedFamily"
        class="flex flex-col gap-4"
      >
        <div
          v-for="font in store.fontFamilies.get(selectedFamily)"
          :key="font.name"
        >
          <p class="ui-text-3 opacity-60">{{ font.name }}</p>
          <p class="text-3xl" :style="fontStyle(font)">
            A lazy fox jumps over the lazy dog.
          </p>
        </div>
      </div>
    </Modal>
  </AtelierInspectorView>
</template>

<style scoped lang="postcss">
.asset-drop {
  @apply border-2 border-dashed border-transparent border-rd;
  @apply transition-colors;

  &.over {
    @apply border-accent bg-accent/10;
  }
}

.list {
  @apply relative;

  .item {
    @apply absolute;
    @apply border-solid border-1 border-rd;
    @apply border-dark-200 hover:border-light-200;
    @apply overflow-hidden transition-colors;

    button {
      @apply w-full h-full rounded-lg;
      @apply break-words;

      img,
      video {
        @apply w-full h-full object-cover block;
      }
    }
  }
}
</style>

<script setup lang="ts">
import type Modal from "@/components/Modal.vue";
import { typographyStyle } from "~/modules/core/components/typography/style";

const { currentSlides } = storeToRefs(useDeckStore());

const store = useAssetsStore();

const assetDrag = useAssetDrag();

const dropZone = useTemplateRef<HTMLElement>("dropZone");

const { isOverDropZone } = useDropZone(dropZone, {
  dataTypes: (types) => types.length > 0,
  onDrop: async (files) => {
    const deck = currentSlides.value?.deck;

    if (!files?.length || !deck) return;

    await uploadAssets(deck, files);
  },
});

function onDragStart(event: DragEvent, name: string) {
  event.dataTransfer?.setData(ASSET_MIME, name);
  event.dataTransfer!.effectAllowed = "copy";

  assetDrag.start(name);
}

const { deleteAssets, uploadAssets } = store;
const { assets } = storeToRefs(store);

const GAP = 12;
const TARGET_HEIGHT = 120;
const DEFAULT_RATIO = 1.4;

const listEl = useTemplateRef<HTMLElement>("listEl");

const { width } = useElementSize(listEl);

const panelWidth = computed(() => Math.round(width.value));

const ratios = ref<Record<string, number>>({});

const hasThumbnail = (kind?: AssetKind) =>
  kind === "model" || kind === "shader";

const ratio = (name: string) =>
  ratios.value[name] ?? (hasThumbnail(assetKind(name)) ? 1 : DEFAULT_RATIO);

let pending: Record<string, number> = {};
let flushing = false;

function onImageLoad(event: Event, name: string) {
  const img = event.target as HTMLImageElement | null;

  setRatio(name, img?.naturalWidth, img?.naturalHeight);
}

function onVideoLoad(event: Event, name: string) {
  const video = event.target as HTMLVideoElement | null;

  setRatio(name, video?.videoWidth, video?.videoHeight);
}

function setRatio(name: string, width?: number, height?: number) {
  if (!width || !height) return;

  pending[name] = width / height;

  if (flushing) return;

  flushing = true;

  requestAnimationFrame(() => {
    ratios.value = { ...ratios.value, ...pending };

    pending = {};
    flushing = false;
  });
}

const familyOf = computed(
  () =>
    new Map(
      [...store.fontFamilies].map(([family, files]) => [
        files[0]!.name,
        family,
      ]),
    ),
);

const placed = computed(() =>
  panelWidth.value
    ? assets.value.filter(
        (asset) => !store.isFont(asset.name) || familyOf.value.has(asset.name),
      )
    : [],
);

function filesOf(asset: Asset): Asset[] {
  const family = familyOf.value.get(asset.name);

  return (family !== undefined && store.fontFamilies.get(family)) || [asset];
}

const fontStyle = (font: FontAsset) => ({
  ...typographyStyle({ font: font.family }),
  fontWeight: font.weight,
  fontStyle: font.style,
});

const layout = computed(() => {
  const boxes: Record<string, Record<string, string>> = {};

  let row: Asset[] = [];
  let sum = 0;
  let top = 0;

  const place = (height: number) => {
    let left = 0;

    for (const asset of row) {
      const boxWidth = ratio(asset.name) * height;

      boxes[asset.name] = {
        left: `${left}px`,
        top: `${top}px`,
        width: `${boxWidth}px`,
        height: `${height}px`,
      };

      left += boxWidth + GAP;
    }

    top += height + GAP;
    row = [];
    sum = 0;
  };

  for (const asset of placed.value) {
    row.push(asset);
    sum += ratio(asset.name);

    const height = (panelWidth.value - GAP * (row.length - 1)) / sum;

    if (height <= TARGET_HEIGHT) place(height);
  }

  if (row.length) place(TARGET_HEIGHT);

  return { boxes, height: Math.max(0, top - GAP) };
});

const { open, onChange } = useFileDialog({ accept: ASSET_ACCEPT });

const mediaPreviewModal = useTemplateRef<typeof Modal>("mediaPreviewModal");
const fontPreviewModal = useTemplateRef<typeof Modal>("fontPreviewModal");

onChange(async (files) => {
  if (!files?.length) return;

  const deck = currentSlides.value?.deck;
  if (!deck) return;

  await uploadAssets(deck, Array.from(files));
});

const selectedAsset = ref<Asset>();

const selectedFamily = ref<string>();

const openModal = ref<AssetKind>();

const previewTitle = computed(() => {
  const name = selectedAsset.value?.name ?? "";

  return hasThumbnail(assetKind(name)) ? "3D Preview" : name;
});

function openMediaModal(asset: Asset) {
  selectedAsset.value = asset;
  openModal.value = assetKind(asset.name);

  mediaPreviewModal.value?.open();
}

function openFontModal(family: string) {
  selectedFamily.value = family;
  openModal.value = "font";

  fontPreviewModal.value?.open();
}

function closeModal() {
  openModal.value = undefined;
}
</script>
