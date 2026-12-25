<template>
  <LandingNavbar />
  <LandingHero>
    <LandingFeatures />
    <LandingPricing />
    <LandingRoadmap />
    <LandingFAQ />
    <LandingSection title="cta">
      <div class="landing-cta">
        <p data-reveal class="cta-title">Pitch ambitiously.</p>
        <div data-reveal>
          <UIButton variant="solid" to="/atelier" class="cta-action">
            Start free
          </UIButton>
        </div>
      </div>
    </LandingSection>
  </LandingHero>
  <LandingFooter />
</template>

<style scoped lang="postcss">
.landing-cta {
  @apply flex flex-col items-center gap-8 text-center;

  .cta-title {
    @apply ui-text-6;
  }

  .cta-action {
    @apply h-12.5 px-8 ui-text-4;
  }
}
</style>

<script setup lang="ts">
import Lenis from "lenis";

// Discord always opens the activity at "/", with frame_id in the query.
definePageMeta({
  middleware: (to) => {
    if (to.query.frame_id)
      return navigateTo({ path: "/discord", query: to.query });
  },
});

let lenis: Lenis;

onMounted(() => {
  lenis = new Lenis({ autoRaf: true });
});

onBeforeUnmount(() => lenis?.destroy());

const title = "Quartz: 3D & Interactive Presentation Software";

useSeoMeta({
  title,
  ogTitle: title,
  description: TAGLINE,
  ogDescription: TAGLINE,
});

const absolute = (path: string) => withSiteUrl(path).value;
const home = absolute("/");
const org = `${home}#org`;

useHead({
  script: [
    {
      type: "application/ld+json",
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            "@id": org,
            name: "Sonetto",
            url: home,
            logo: absolute("/favicon.svg"),
            sameAs: [GITHUB_URL, DISCORD_URL],
          },
          {
            "@type": "SoftwareApplication",
            name: "Quartz",
            url: home,
            description: TAGLINE,
            image: absolute("/images/og-image.png"),
            applicationCategory: "BusinessApplication",
            operatingSystem: "Web browser",
            publisher: { "@id": org },
            offers: [
              {
                "@type": "Offer",
                name: "Basic",
                price: "0",
                priceCurrency: "USD",
              },
              {
                "@type": "Offer",
                name: "Pro",
                price: String(PRO_PRICE),
                priceCurrency: "USD",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: PRO_PRICE,
                  priceCurrency: "USD",
                  referenceQuantity: {
                    "@type": "QuantitativeValue",
                    value: 3,
                    unitCode: "MON",
                  },
                },
              },
            ],
          },
        ],
      }),
    },
  ],
});
</script>
