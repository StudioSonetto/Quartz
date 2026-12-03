<template>
  <LandingNavbar />
  <LandingHero>
    <LandingProduct />
    <LandingPricing />
    <LandingRoadmap />
    <LandingFAQ />
    <LandingSection title="cta">
      <div class="flex flex-col items-center gap-8 text-center">
        <p data-reveal class="ui-text-6">Pitch ambitiously.</p>
        <div data-reveal>
          <UIButton variant="solid" to="/auth">Start free</UIButton>
        </div>
      </div>
    </LandingSection>
  </LandingHero>
  <LandingFooter />
</template>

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
                    value: 1,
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
