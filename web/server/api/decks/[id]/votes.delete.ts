import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "~~/server/db";
import { votes } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);

  const deck = getRouterParam(event, "id")!;
  const poll = z.string().min(1).safeParse(getQuery(event).poll);

  if (!poll.success) throw createError({ statusCode: 400 });

  await requireDeckOwner(deck, user.id);

  await db
    .delete(votes)
    .where(and(eq(votes.deck, deck), eq(votes.poll, poll.data)));
});
