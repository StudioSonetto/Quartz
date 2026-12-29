<template>
  <div class="asset-preview">
    <div class="asset-preview-side">
      <div class="asset-preview-choices">
        <div v-if="!store.isModel(opened)" class="asset-preview-choice">
          <label>Object</label>
          <NodeComponentRowFieldSelect
            :options="[
              { value: '', label: 'Sample' },
              ...store.models.map(({ name }) => name),
            ]"
            :value="modelName"
            @update:value="(name) => (modelName = name)"
          />
        </div>
        <div class="asset-preview-choice">
          <label>Shader</label>
          <NodeComponentRowFieldSelect
            :options="[{ value: '', label: 'None' }, ...store.shaderNames]"
            :value="shaderName"
            @update:value="(name) => (shaderName = name)"
          />
        </div>
        <div class="asset-preview-choice">
          <label>Light</label>
          <NodeComponentRowFieldSelect
            :options="lightOptions"
            :value="light"
            @update:value="(name) => (light = name as PreviewLight)"
          />
        </div>
        <p
          v-if="shaderMessage"
          class="asset-preview-note"
          :class="{ 'asset-preview-error': checkedShader?.error }"
          role="status"
        >
          {{ shaderMessage }}
        </p>
        <UIButton
          v-if="checkedShader?.stopped"
          @click="shaderPreview?.runAgain(source!)"
        >
          Run again
        </UIButton>
      </div>
      <AtelierInspectorShaderCode
        v-if="shaderName"
        :name="shaderName"
        class="asset-preview-code"
      />
    </div>
    <div class="asset-preview-view">
      <canvas
        ref="canvas"
        :class="{ 'asset-preview-ready': !viewMessage && source !== undefined }"
        @webglcontextlost="onContextLost"
        @webglcontextrestored="restoreCount++"
      ></canvas>
      <p v-if="viewMessage" class="asset-preview-message" role="status">
        {{ viewMessage }}
      </p>
    </div>
  </div>
</template>

<style scoped lang="postcss">
.asset-preview {
  @apply [--view:min(45vh,90vw)] md:[--view:min(68vh,56vw)];
  @apply flex flex-col-reverse md:flex-row -m-6 text-3;
  @apply border-solid border-0 border-t-2 border-dark-200;

  .asset-preview-side {
    @apply flex flex-col w-full md:w-100 md:h-[var(--view)] bg-dark-700;
    @apply border-solid border-0 border-t-2 border-dark-200;
    @apply md:border-t-0 md:border-r-2;

    .asset-preview-choices {
      @apply flex flex-col gap-3 p-6;

      .asset-preview-choice {
        @apply flex items-center;

        label {
          @apply w-1/3 shrink-0 text-neutral-400;
        }

        .field,
        :deep(.select-trigger) {
          @apply flex-1 min-w-0;
        }
      }

      .asset-preview-note {
        @apply leading-4 text-neutral-400;

        &.asset-preview-error {
          @apply text-red-400;
        }
      }
    }

    .asset-preview-code {
      @apply h-[20vh] md:h-auto md:flex-1 min-h-0 bg-dark-900;
      @apply border-solid border-0 border-t-2 border-dark-200;
    }
  }

  .asset-preview-view {
    @apply relative w-full md:w-[var(--view)] h-[var(--view)] bg-dark-900;

    canvas {
      @apply block w-[var(--view)] h-full mx-auto opacity-0;
      @apply cursor-grab active:cursor-grabbing;

      &.asset-preview-ready {
        @apply opacity-100 transition-opacity duration-200;
      }
    }

    .asset-preview-message {
      @apply absolute inset-0 flex items-center justify-center;
      @apply text-neutral-400 pointer-events-none;
      @apply animate-fade-in animate-duration-200 animate-delay-300;
      @apply [animation-fill-mode:both];
    }
  }
}
</style>

<script setup lang="ts">
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const SIZE = 960;

const props = defineProps<{ asset: Asset }>();

const store = useAssetsStore();
const shaderPreview = getShaderPreview();

const canvas = useTemplateRef<HTMLCanvasElement>("canvas");

const opened = props.asset.name;
const modelName = ref(store.isModel(opened) ? opened : "");
const shaderName = ref(store.isShader(opened) ? opened : "");

const light = ref<PreviewLight>("studio");
const lightOptions = [
  { value: "studio", label: "Studio" },
  { value: "soft", label: "Soft" },
  { value: "dark", label: "Dark" },
];

const source = computed(() => store.shaderText(shaderName.value));

const stage = shallowRef<PreviewStage>();
const checkedShader = shallowRef<CheckedShader>();
const restoreCount = ref(0);
const viewMessage = ref<string | undefined>("Loading…");

let controls: OrbitControls | undefined;
let startedAt = 0;
let dirty = true;

const shaderMessage = computed(() =>
  shaderName.value && !shaderPreview
    ? "Shader previews need the 3D module."
    : (checkedShader.value?.offReason ?? checkedShader.value?.error),
);

onMounted(() => {
  try {
    stage.value = createPreviewStage(SIZE, canvas.value!);
    controls = new OrbitControls(stage.value.camera, canvas.value!);
    controls.addEventListener("change", redraw);
  } catch (error) {
    console.error(error);
    viewMessage.value = "3D isn't available in this browser.";
  }
});

watchEffect(() => {
  restoreCount.value;

  checkedShader.value = stage.value?.setShader(source.value ?? undefined);
  startedAt = performance.now();
  redraw();
});

watchEffect(() => {
  stage.value?.setLight(light.value);
  redraw();
});

watch([stage, modelName], async (_, __, onCleanup) => {
  let current = true;

  onCleanup(() => (current = false));

  const activeStage = stage.value;
  const asset = store.models.find(({ name }) => name === modelName.value);

  if (!activeStage) return;
  if (viewMessage.value) viewMessage.value = "Loading…";

  if (!asset) {
    activeStage.setObject();
    shown();

    return;
  }

  try {
    const object = await loadPreviewModel(asset);

    if (!current) return freePreviewModel(object);

    activeStage.setObject(object);
    shown();
  } catch (error) {
    console.error(error);

    if (!current) return;

    viewMessage.value = "Couldn't read this model.";
  }
});

function redraw() {
  dirty = true;
}

function shown() {
  viewMessage.value = undefined;
  redraw();
}

useRafFn(({ timestamp }) => {
  const moves = checkedShader.value?.program?.fragment.includes("uTime");

  if (!dirty && !moves) return;

  dirty = false;
  stage.value?.draw(Math.max(0, timestamp - startedAt) / 1000);
});

function onContextLost() {
  if (stage.value && checkedShader.value?.program)
    shaderPreview?.stop(source.value!);
}

onBeforeUnmount(() => {
  const closing = stage.value;

  stage.value = undefined;
  controls?.dispose();
  closing?.dispose();
});
</script>
