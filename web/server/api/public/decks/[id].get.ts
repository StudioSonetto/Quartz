import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const passed = readViewPass(event)?.deck === id;

  const [deck] = await db
    .select({
      title: decks.title,
      last_modified: decks.last_modified,
      is_public: decks.is_public,
    })
    .from(decks)
    .where(
      passed
        ? eq(decks.id, id)
        : and(eq(decks.id, id), eq(decks.is_public, true)),
    );

  if (!deck) throw createError({ statusCode: 404 });

  const rows = await deckRows(id);
  const signed = await signedAssets(event, id, rows.rows);

  return {
    id,
    title: deck.title,
    last_modified: deck.last_modified,
    is_public: deck.is_public,
    slides: rows.slides,
    nodes: rows.nodes,
    components: withoutAnswers(rows.rows),
    assets: Object.fromEntries(signed),
  };
});
