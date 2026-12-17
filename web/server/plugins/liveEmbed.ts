import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

const LIVE = /^\/live\/([0-9a-f-]{36})\/?$/i;

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export default defineNitroPlugin((nitro) =>
  nitro.hooks.hook("render:html", async (html, { event }) => {
    const url = getRequestURL(event);
    const id = url.pathname.match(LIVE)?.[1];

    if (!id || url.searchParams.has("pass")) return;

    const [deck] = await db
      .select({ title: decks.title })
      .from(decks)
      .where(and(eq(decks.id, id), eq(decks.is_public, true)));

    if (!deck) return;

    const meta = {
      "og:title": deck.title,
      "og:type": "website",
      "og:url": withSiteUrl(event, url.pathname),
      "og:image": withSiteUrl(event, `/api/public/decks/${id}/cover`),
      "og:site_name": getSiteConfig(event).name,
      "twitter:card": "summary_large_image",
    };

    html.head.push(
      Object.entries(meta)
        .map(([k, v]) => {
          const key = k.startsWith("og:") ? "property" : "name";

          return `<meta ${key}="${k}" content="${escape(v)}">`;
        })
        .join(""),
    );
  }),
);
