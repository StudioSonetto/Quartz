import { defineContentConfig, defineCollection, z } from "@nuxt/content";
import { defineSitemapSchema } from "@nuxtjs/sitemap/content";

// unlisted: off the docs index and noindexed; pair with sitemap: false, which it does not imply.
const schema = z.object({
  sitemap: defineSitemapSchema(),
  unlisted: z.boolean().optional(),
});

export default defineContentConfig({
  collections: {
    docs: defineCollection({
      type: "page",
      source: "docs/*.md",
      schema,
    }),
    legal: defineCollection({
      type: "page",
      source: "legal/*.md",
      schema,
    }),
  },
});
