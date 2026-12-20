import { asc, eq } from "drizzle-orm";
import { db } from "~~/server/db";
import { slides } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const { deck } = getQuery(event) as { deck: string };

  await requireDeckReader(event, () => deckTarget(deck));

  return db
    .select()
    .from(slides)
    .where(eq(slides.deck, deck))
    .orderBy(asc(slides.index));
});
