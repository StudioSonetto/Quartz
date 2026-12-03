<template>
  <div class="deck-preview">
    <iframe
      class="deck-frame"
      :src="deck?.live"
      allow="autoplay; fullscreen"
      allowfullscreen
    />
    <div class="deck-bar">
      <span class="deck-status">{{ status }}</span>
      <button class="deck-edit" :disabled="!deck" @click="edit">
        Edit in Quartz
      </button>
    </div>
  </div>
</template>

<style lang="postcss">
@font-face {
  font-family: "Azeret Mono";
  font-display: swap;
  src: url("@fontsource/azeret-mono/files/azeret-mono-latin-400-normal.woff2")
    format("woff2");
}

body {
  @apply bg-dark-900 text-light-200 font-azeret-mono;

  .deck-preview {
    @apply p-2;

    .deck-frame {
      @apply block w-full aspect-video border-0 border-rd bg-light-200;
    }

    .deck-bar {
      @apply flex items-center justify-between gap-2 pt-2;
    }

    .deck-status {
      @apply ui-muted;
    }

    .deck-edit {
      @apply px-4 py-2 ui-text-3 border-rd cursor-pointer transition-all;
      @apply bg-transparent text-inherit border-solid border-1 border-light-200/60;
      @apply hover:bg-light-200 hover:text-dark-900 active:opacity-80;

      &:disabled {
        @apply opacity-60 pointer-events-none;
      }
    }
  }
}
</style>

<script setup lang="ts">
import { App } from "@modelcontextprotocol/ext-apps";
import { computed, ref } from "vue";

type LiveDeck = { live: string; atelier: string; title: string };

const app = new App({ name: "Quartz", version: "1.0.0" });
const deck = ref<LiveDeck>();
const problem = ref("");

const status = computed(() => problem.value || deck.value?.title || "Loading…");

async function show(id: unknown) {
  if (typeof id !== "string") {
    problem.value = "Preview unavailable";

    return;
  }

  try {
    const result = await app.callServerTool({
      name: "live_link",
      arguments: { deck: id },
    });
    const next = result.structuredContent as LiveDeck | undefined;

    if (result.isError || !next?.live) throw new Error(JSON.stringify(result));

    deck.value = next;
    problem.value = "";
  } catch (error) {
    console.error("live_link failed", error);
    problem.value = "Unable to load deck";
  }
}

function edit() {
  if (deck.value) app.openLink({ url: deck.value.atelier });
}

app.ontoolresult = (params) => show(params.structuredContent?.deck);
app.connect().catch(() => (problem.value = "Unable to connect"));
</script>
