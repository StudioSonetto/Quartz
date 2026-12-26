<template>
  <LandingSection id="faq" title="FAQ">
    <template #description>
      Visit our
      <NuxtLink :to="DISCORD_URL" target="_blank">Discord</NuxtLink>
      if you have more questions!
    </template>
    <div class="faq-grid">
      <div v-for="(column, i) in columns" :key="i" class="faq-column">
        <div v-for="item in column" :key="item.q" data-reveal class="faq-item">
          <button :aria-expanded="opened.has(item.q)" @click="toggle(item.q)">
            {{ item.q }}
            <div class="faq-icon i-carbon-add" />
          </button>
          <div
            :inert="!opened.has(item.q)"
            class="faq-answer"
            @click="closeUnlessSelecting(item.q)"
          >
            <div>
              <p>
                {{ item.a }}
                <NuxtLink
                  v-if="item.link"
                  :to="item.link.to"
                  target="_blank"
                  @click.stop
                >
                  {{ item.link.label }}
                </NuxtLink>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </LandingSection>
</template>

<style scoped lang="postcss">
.faq-grid {
  @apply flex flex-col md:flex-row gap-3 md:gap-6;

  .faq-column {
    @apply flex flex-col gap-3 w-full;
  }

  .faq-item {
    @apply border-solid border-1 border-dark-200 border-rd;
    @apply transition-colors hover:bg-light-200/6 duration-100;

    button {
      @apply flex justify-between items-center gap-6 w-full p-5;
      @apply ui-text-3 text-left text-inherit bg-transparent border-0;
      @apply cursor-pointer;
    }

    p {
      @apply px-5 pb-5 ui-muted leading-relaxed;

      a {
        @apply ui-link;
      }
    }

    .faq-icon {
      @apply flex-shrink-0 ui-text-5 transition-transform;
    }

    .faq-answer {
      @apply cursor-pointer;
      @apply grid grid-rows-[0fr] transition-[grid-template-rows] duration-200;

      & > div {
        @apply overflow-hidden min-h-0;
      }
    }

    [aria-expanded="true"] {
      .faq-icon {
        @apply rotate-45;
      }

      & + .faq-answer {
        @apply grid-rows-[1fr];
      }
    }
  }
}
</style>

<script setup lang="ts">
const items = [
  {
    q: "Where does Quartz run?",
    a: "Directly in your browser, without the need to install anything just like your other slides app you knew! You can also present inside Discord as an Activity.",
    link: { label: "Open in Discord", to: DISCORD_ACTIVITY_URL },
  },
  {
    q: "Is Quartz open source?",
    a: "Kind of, the core is open source under Apache-2.0, so you can self-host it.",
  },
  {
    q: "What does subscribing the Pro plan gives?",
    a: "Shaders, particles, unlimited decks and 100 MB of assets. Importing 3D models, positioning them and animating them is free.",
  },
  {
    q: "Can I animate my slides?",
    a: "Yes. Every slides has a timeline with keyframes, states, and events like hover and click.",
  },
  {
    q: "Is there a free trial?",
    a: "Yes! Pro comes with a 7 day free trial.",
  },
  {
    q: "What if my Pro plan expires afterwards?",
    a: "Your decks keep working, including their shaders and particles. You can still edit everything else, but you can't add or change those effects.",
  },
];

const opened = reactive(new Set<string>());

function toggle(q: string) {
  if (!opened.delete(q)) opened.add(q);
}

function closeUnlessSelecting(q: string) {
  if (getSelection()?.isCollapsed) opened.delete(q);
}

const half = Math.ceil(items.length / 2);
const columns = [items.slice(0, half), items.slice(half)];
</script>
