<template>
  <TresCanvas
    render-mode="manual"
    :dpr="[0, 2]"
    :style="{ touchAction: 'auto', pointerEvents: 'none' }"
    @ready="onReady"
  >
    <TresPerspectiveCamera
      :args="[45, 1, 0.001, 1000]"
      :position="[0, 0, 0.1]"
    />
    <TresMesh>
      <TresPlaneGeometry :args="[1.2, 1.2, 125, 125]" />
      <TresShaderMaterial
        :vertex-shader="vertexShader"
        :fragment-shader="fragmentShader"
        :uniforms="uniforms"
      ></TresShaderMaterial>
    </TresMesh>
    <TresMesh ref="gem">
      <TresIcosahedronGeometry :args="[1, 0]" />
      <TresShaderMaterial
        :vertex-shader="gemVertexShader"
        :fragment-shader="gemFragmentShader"
      />
    </TresMesh>
  </TresCanvas>
</template>

<script setup lang="ts">
import vertexShader from "~/assets/shaders/hero/vertex.glsl?raw";
import fragmentShader from "~/assets/shaders/hero/fragment.glsl?raw";

import gemVertexShader from "~/assets/shaders/gem/vertex.glsl?raw";
import gemFragmentShader from "~/assets/shaders/gem/fragment.glsl?raw";

import { Color } from "three";
import type { Mesh, WebGLRenderer } from "three";

let advance: (() => void) | undefined;

const canvasEl = shallowRef<HTMLCanvasElement>();
const gem = shallowRef<Mesh>();

const isVisible = useElementVisibility(canvasEl);

const { paused, gemOffset = 0 } = defineProps<{
  paused?: boolean;
  gemOffset?: number;
}>();

const VIEW_HEIGHT = 0.2 * Math.tan(Math.PI / 8);

function render() {
  if (gem.value && canvasEl.value) {
    const { clientWidth, clientHeight } = canvasEl.value;
    const fit = gemOffset ? Math.min(1, clientWidth / clientHeight) : 1;

    gem.value.position.x = (gemOffset * VIEW_HEIGHT) / clientHeight;
    gem.value.scale.setScalar(0.02 * fit);
  }

  advance?.();
}

function onReady(context: {
  renderer: { value: WebGLRenderer };
  advance: () => void;
}) {
  advance = context.advance;
  canvasEl.value = context.renderer.value.domElement;

  render();
}

const uniforms = {
  uTime: { value: Math.random() * 100 },
  colourA: { value: new Color(0x6b8a95) },
  colourB: { value: new Color(0x3a4a5f) },
  colourC: { value: new Color(0x1a2338) },
  speed: { value: 0.01 },
  grain: { value: 0.1 },
};

const { onLoop } = useRenderLoop();

onLoop(({ delta }) => {
  if (!advance || !isVisible.value || paused) return;

  uniforms.uTime.value += delta;

  if (gem.value) {
    gem.value.rotation.x += 0.025 * delta;
    gem.value.rotation.y += 0.05 * delta;
  }

  render();
});
</script>
