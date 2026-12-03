import { and, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const passed = readViewPass(event)?.deck === id;

  const [deck] = await db
    .select({ title: decks.title })
    .from(decks)
    .where(
      passed
        ? eq(decks.id, id)
        : and(eq(decks.id, id), eq(decks.is_public, true)),
    );

  if (!deck) throw createError({ statusCode: 404 });

  const [rows, signed] = await Promise.all([
    deckRows(id),
    signedAssets(event, id),
  ]);

  return {
    id,
    title: deck.title,
    slides: rows.slides,
    nodes: rows.nodes,
    components: rows.rows,
    assets: Object.fromEntries(signed),
  };
});
