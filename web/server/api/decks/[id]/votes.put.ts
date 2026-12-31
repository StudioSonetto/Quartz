import { z } from "zod";
import { db } from "~~/server/db";
import { votes } from "~~/server/db/schema";

const schema = z.object({ poll: z.string().min(1).max(200) });

export default defineEventHandler(async (event) => {
  const { poll } = await validateBody(event, schema);
  const { deck, isOwner } = await requireDeckReader(event, () =>
    deckTarget(getRouterParam(event, "id")!),
  );

  if (!isOwner) throw createError({ statusCode: 404 });

  await db
    .insert(votes)
    .values({ deck, poll, voter: REVEALED, options: [] })
    .onConflictDoNothing();

  return (await deckTallies(deck, { poll, hold: false }))[poll];
});
