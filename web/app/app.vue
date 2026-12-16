<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <Analytics />
</template>

<style lang="postcss">
::view-transition-old(.deck-card),
::view-transition-new(.deck-card) {
  @apply animate-none opacity-0;
}

::view-transition-old(.deck-canvas),
::view-transition-new(.deck-canvas) {
  @apply animate-none;
}

::view-transition-old(.deck-card):only-child,
::view-transition-old(.deck-canvas):only-child {
  @apply animate-fade-out;
  @apply animate-duration-200 [animation-fill-mode:both];
}

::view-transition-new(.deck-card):only-child,
::view-transition-new(.deck-canvas):only-child {
  @apply animate-fade-in;
  @apply animate-duration-200 [animation-fill-mode:both];
}

::view-transition-old(root) {
  @apply animate-duration-200;
}

::view-transition-group(.deck-canvas) {
  @apply animate-duration-400 animate-delay-200 animate-ease-out;
}

::selection,
::highlight(quartz-text) {
  @apply bg-accent text-light-200;
}

* {
  @apply m-0 p-0 box-border outline-none;
}

html {
  @apply bg-dark-900;
}

body {
  @apply font-azeret-mono;
}

html.copying-template,
html.copying-template * {
  @apply cursor-progress!;
}

button,
code,
input,
kbd,
optgroup,
pre,
samp,
select,
textarea {
  @apply [font:inherit];
}

a,
button {
  @apply bg-transparent decoration-none border-none;
  @apply text-light-200 cursor-pointer select-none;
}

img {
  @apply select-none;
}

input,
textarea {
  @apply bg-transparent border-none transition-colors;
  @apply text-light-200 py-4 ui-text-3;
  @apply border-solid border-0 border-b-1 border-neutral-500;
}

input::placeholder,
textarea::placeholder {
  @apply text-neutral-500;
}

input[type="color"] {
  @apply w-full h-auto;
  @apply cursor-pointer;

  &::-webkit-color-swatch-wrapper {
    @apply p-0;
  }

  &::-webkit-color-swatch {
    @apply border-none;
  }
}

fieldset {
  @apply border-none;
}

form {
  @apply flex flex-col;

  > * {
    @apply my-2;
  }

  > *:first-child {
    @apply mt-0;
  }
}

main {
  @apply min-h-screen;
  @apply bg-dark-900 text-light-200;
  @apply overflow-x-clip;
}

select {
  @apply bg-transparent;
  @apply border-0! border-b-1! border-light-200;
  @apply ui-text-3 text-light-200;
  @apply py-4 cursor-pointer;

  option {
    @apply bg-dark-500 text-light-200;
  }
}

textarea {
  @apply resize-none;
}

.border-r {
  @apply border-solid border-0 border-r-2 border-dark-200;
}

.disabled {
  @apply opacity-50 pointer-events-none transition-opacity;
}

.fade-enter-from {
  @apply opacity-0;
}

.fade-enter-to {
  @apply opacity-100;
}

.fade-enter-active {
  @apply transition-opacity duration-500;
}

.page-fade {
  @apply animate-fade-in;
  @apply animate-duration-200;
}

.morphing:has(.preview-deck, .render-deck) .page-fade {
  @apply animate-delay-600 [animation-fill-mode:both];
}

.fade-fast-enter-active,
.fade-fast-leave-active {
  @apply transition-opacity;
}

.fade-fast-enter-from,
.fade-fast-leave-to {
  @apply opacity-0;
}

.unfold {
  @apply grid grid-rows-[1fr];

  > * {
    @apply min-h-0 min-w-0 [--unfold-gap:0px];
  }
}

.unfold-enter-active,
.unfold-leave-active {
  @apply overflow-hidden transition duration-200;
  @apply [transition-property:grid-template-rows,margin-top,opacity];
}

.unfold-leave-active {
  @apply pointer-events-none;
}

.unfold-enter-from,
.unfold-leave-to {
  @apply grid-rows-[0fr] opacity-0 mt-[var(--unfold-gap,0px)]!;
}

.sortable-ghost {
  @apply opacity-0;
}

.whitespace {
  @apply h-6;
}
</style>

<script setup lang="ts">
import { Analytics } from "@vercel/analytics/nuxt";

const route = useRoute();
const url = withSiteUrl(computed(() => route.path));

useSeoMeta({
  ogUrl: url,
  ogSiteName: useSiteConfig().name,
  ogType: "website",
  ogImage: withSiteUrl("/images/og-image.png"),
  twitterCard: "summary_large_image",
});

useHead({ link: [{ rel: "canonical", href: url }] });

const pageTransition = useState<ViewTransition | null>(
  "page-transition",
  () => null,
);

useNuxtApp().hook("page:view-transition:start", (transition) => {
  const root = document.documentElement.classList;

  pageTransition.value = transition;

  transition.ready.then(() => root.add("morphing")).catch(() => {});

  const done = () =>
    Promise.allSettled(
      [...document.querySelectorAll(".page-fade")].flatMap((el) =>
        el.getAnimations().map((animation) => animation.finished),
      ),
    ).then(() => {
      root.remove("morphing");

      if (pageTransition.value === transition) pageTransition.value = null;
    });

  transition.finished.then(done, done);
});
</script>
