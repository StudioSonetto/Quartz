<template>
  <LandingSection
    id="product"
    title="Product"
    description="Everything you need, all in one browser tab."
  >
    <div class="product-grid">
      <div v-for="feature in features" :key="feature.title">
        <component
          :is="hasMedia(feature) ? 'button' : 'div'"
          :type="hasMedia(feature) ? 'button' : undefined"
          data-reveal
          class="product-media"
          :aria-label="
            hasMedia(feature) ? `Enlarge: ${feature.title}` : undefined
          "
          @click="lightbox?.open(feature)"
        >
          <NuxtImg
            v-if="feature.image"
            :src="feature.image"
            sizes="100vw md:50vw"
            alt=""
            loading="lazy"
            decoding="async"
          />
          <video
            v-else-if="feature.video"
            :src="feature.video"
            autoplay
            muted
            loop
            playsinline
            preload="metadata"
          />
        </component>
        <h3 data-reveal>{{ feature.title }}</h3>
        <p data-reveal>{{ feature.text }}</p>
      </div>
    </div>
    <LandingLightbox ref="lightbox" />
  </LandingSection>
</template>

<style scoped lang="postcss">
.product-grid {
  @apply grid md:grid-cols-2 gap-x-6 gap-y-14;

  .product-media {
    @apply block w-full aspect-video p-0 border-none;
    @apply bg-dark-500 border-rd overflow-hidden;

    > * {
      @apply w-full h-full object-cover transition-transform duration-500;
    }

    &:is(button) {
      @apply cursor-zoom-in;

      &:hover > * {
        @apply scale-102;
      }
    }
  }

  h3 {
    @apply mt-5 ui-text-4 leading-normal font-500;
  }

  p {
    @apply mt-1 ui-muted leading-relaxed;
  }
}
</style>

<script setup lang="ts">
type Feature = {
  title: string;
  text: string;
  image?: string;
  video?: string;
};

const lightbox = useTemplateRef("lightbox");

const hasMedia = (feature: Feature) => !!(feature.image || feature.video);

const features: Feature[] = [
  {
    title: "Node based editor with modern UI & UX.",
    text: "Flexible and reusable. Empower your slides with nodes using dynamic and scriptable values and states.",
  },
  {
    title: "Realtime 3D rendering.",
    text: "Import your 3D models or use basic shapes to enhance your story.",
    image: "/images/product-3d.png",
  },
  {
    title: "Complex and interactive animations.",
    text: "Key component values to animate them with the built-in dopesheet, and trigger them by Events.",
    video: "/videos/product-animation.mp4",
  },
  {
    title: "Present or pitch ambitiously.",
    text: "You can currently either present locally or in Discord via Activity!",
  },
];
</script>
