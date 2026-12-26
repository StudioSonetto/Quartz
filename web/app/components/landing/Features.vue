<template>
  <LandingSection
    id="features"
    title="Features"
    description="Everything you need are all in this browser tab."
  >
    <div class="features-grid">
      <div v-for="feature in features" :key="feature.title">
        <component
          :is="hasMedia(feature) ? 'button' : 'div'"
          :type="hasMedia(feature) ? 'button' : undefined"
          data-reveal
          class="feature-media"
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
        <p data-reveal>
          {{ feature.text }}
          <NuxtLink v-if="feature.link" :to="feature.link.to" target="_blank">
            {{ feature.link.label }}
          </NuxtLink>
        </p>
      </div>
    </div>
    <LandingLightbox ref="lightbox" />
  </LandingSection>
</template>

<style scoped lang="postcss">
.features-grid {
  @apply grid md:grid-cols-2 gap-x-6 gap-y-14;

  .feature-media {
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

    a {
      @apply ui-link;
    }
  }
}
</style>

<script setup lang="ts">
type Feature = {
  title: string;
  text: string;
  image?: string;
  video?: string;
  link?: { label: string; to: string };
};

const lightbox = useTemplateRef("lightbox");

const hasMedia = (feature: Feature) => !!(feature.image || feature.video);

const features: Feature[] = [
  {
    title: "Variables and functions.",
    text: "Empower your slides with dynamic and scriptable values and functions.",
    video: "/videos/product-random-colour.mp4",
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
    title: "Present together in Discord.",
    text: "Start the Activity in a voice channel and everyone can join without opening their browser!",
    link: { label: "Open in Discord", to: DISCORD_ACTIVITY_URL },
  },
];
</script>
