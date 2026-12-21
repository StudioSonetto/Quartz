import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { slides } from "~~/server/db/schema";

const slideIds = z.array(z.string().uuid());

export default defineEventHandler(async (event) => {
  const deck = getRouterParam(event, "id")!;
  const wanted = slideIds.safeParse([getQuery(event).slide].flat());

  if (!wanted.success) throw createError({ statusCode: 400 });

  await requireDeckReader(event, () => deckTarget(deck));

  return rowsWhere(and(eq(slides.deck, deck), inArray(slides.id, wanted.data)));
});
