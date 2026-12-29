<template>
  <div class="shader-code">
    <p v-if="text === undefined">Loading…</p>
    <p v-else-if="text === null">
      Couldn't read this file. Reload to try again.
    </p>
    <template v-else>
      <pre class="shader-code-numbers" aria-hidden="true">{{
        lineNumbers
      }}</pre>
      <pre class="shader-code-text"><span
        v-for="(span, index) in spans"
        :key="index"
        :style="span.style"
      >{{ span.text }}</span></pre>
    </template>
  </div>
</template>

<style scoped lang="postcss">
.shader-code {
  @apply flex items-start ui-scroll p-6 leading-5;

  .shader-code-numbers {
    @apply sticky left-0 pr-4 bg-dark-900;
    @apply text-right text-neutral-500 select-none;
  }

  .shader-code-text {
    @apply flex-1 text-light-200 select-text;
  }
}
</style>

<script setup lang="ts">
import { highlight } from "~/modules/core/components/syntax/highlight";

const MAX_COLOURED = 20_000;

const props = defineProps<{ name: string }>();

const store = useAssetsStore();

const text = computed(() => store.shaderText(props.name));

const coloured = computed(() =>
  text.value && text.value.length <= MAX_COLOURED
    ? highlight(`asset:${props.name}`, text.value, "glsl", "nord")
    : undefined,
);

const lineNumbers = computed(() =>
  text.value
    ?.replace(/\n$/, "")
    .split("\n")
    .map((_, index) => index + 1)
    .join("\n"),
);

const spans = computed<RenderSpan[]>(
  () => coloured.value?.spans ?? [{ text: text.value ?? "" }],
);
</script>
