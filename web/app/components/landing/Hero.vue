<template>
  <div class="landing-hero">
    <div class="hero">
      <GradientShader
        :paused="top <= 0"
        :gem-offset="gemOffset"
        class="hero-backdrop"
      />
      <div ref="title" class="title">
        <h1>Pitch Ambitiously</h1>
        <p class="hero-summary">
          Open-core presentation software for 3D and interactive slides.
        </p>
        <div>
          <UIButton variant="solid" to="/atelier" class="hero-action">
            Start free
          </UIButton>
        </div>
      </div>
      <div ref="hint" class="scroll-down">
        <p>
          <span class="i-carbon-chevron-down"></span>
          scroll to explore
          <span class="i-carbon-chevron-down"></span>
        </p>
      </div>
    </div>
    <div ref="cover" class="hero-cover">
      <slot />
    </div>
  </div>
</template>

<style scoped lang="postcss">
.landing-hero {
  .hero {
    @apply flex sticky top-0 h-[95svh];

    .hero-backdrop {
      @apply opacity-35 lg:opacity-100;
    }

    .title {
      @apply absolute select-none opacity-90;
      @apply top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2;
      @apply flex flex-col items-center w-full ui-gutter text-center;
      @apply lg:items-start lg:text-left;

      > * {
        @apply opacity-0;
      }

      h1 {
        @apply text-[10vw] sm:text-5xl md:text-6xl xl:text-7xl;
        @apply [@media(max-height:42rem)]:text-[min(10vw,3rem)];
        @apply [@media(max-height:42rem)]:leading-none;
        @apply lg:w-min font-400 tracking-tight;
      }

      .hero-summary {
        @apply lg:max-w-md my-10 sm:my-14;
        @apply [@media(max-height:42rem)]:my-6;
        @apply ui-text-4 leading-relaxed text-light-200/90 lg:text-light-200/70;
      }

      .hero-action {
        @apply h-12.5 px-8 ui-text-4;
      }
    }

    .scroll-down {
      @apply absolute bottom-8 left-1/2 -translate-x-1/2;
      @apply w-full px-6 select-none opacity-0;

      p {
        @apply flex items-center justify-center gap-2 ui-text-3;
      }
    }
  }

  .hero-cover {
    @apply relative z-1 bg-dark-900;
    @apply border-solid border-0 border-t-2 border-dark-200;
  }
}
</style>

<script setup lang="ts">
import { animate, scroll, stagger } from "motion";

const cover = useTemplateRef<HTMLDivElement>("cover");
const title = useTemplateRef<HTMLDivElement>("title");
const hint = useTemplateRef<HTMLDivElement>("hint");

const { top } = useElementBounding(cover);
const { width } = useWindowSize();

const gemOffset = computed(() =>
  width.value >= 1024 ? Math.min(width.value / 4, 380) : 0,
);

onMounted(() => {
  animate(
    [...title.value!.children],
    { opacity: [0, 1], y: [48, 0], filter: ["blur(16px)", "blur(0px)"] },
    { duration: 1.4, delay: stagger(0.15), ease: [0.16, 1, 0.3, 1] },
  );
  animate(hint.value!, { opacity: [0, 0.9] }, { duration: 1, delay: 0.6 });

  onBeforeUnmount(
    scroll(animate(title.value!, { opacity: [0.9, 0] }), {
      target: cover.value!,
      offset: ["start 95%", "start 30%"],
    }),
  );
});
</script>
