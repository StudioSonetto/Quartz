import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "~~/server/db";
import { nodes, votes } from "~~/server/db/schema";

const schema = z.object({
  node: z.string().uuid(),
  options: z.array(z.string().max(64)).min(1).max(MAX_POLL_OPTIONS).optional(),
  voter: z.string().uuid().optional(),
});

export default defineEventHandler(async (event): Promise<VoteResult> => {
  const deck = getRouterParam(event, "id")!;
  const body = await validateBody(event, schema);
  const [{ isPublic, discordId }, [found]] = await Promise.all([
    requireVotesReader(event, deck),
    pollNodes(deck, eq(nodes.id, body.node)),
  ]);

  if (!isPublic && !discordId) throw createError({ statusCode: 404 });
  if (!discordId && !body.voter) throw createError({ statusCode: 400 });
  if (!found) throw createError({ statusCode: 404 });

  const data = {
    ...effectiveDefaults("core.poll", "core.poll"),
    ...found.data,
  } as PollData;

  const { options } = body;

  if (options && !validVote(data, options))
    throw createError({ statusCode: 404 });

  const row = {
    deck,
    poll: pollKey(found),
    voter: discordId
      ? discordVoter(deck, discordId, useRuntimeConfig(event).viewPassSecret)
      : `w:${body.voter}`,
  };

  if (options) {
    const insert = db.insert(votes).values({ ...row, options });

    if (data.quiz) await insert.onConflictDoNothing();
    else
      await insert.onConflictDoUpdate({
        target: [votes.deck, votes.poll, votes.voter],
        set: { options },
      });
  }

  const [[stored], tallies] = await Promise.all([
    db
      .select({ options: votes.options, at: votedAt })
      .from(votes)
      .where(
        and(
          eq(votes.deck, deck),
          eq(votes.poll, row.poll),
          eq(votes.voter, row.voter),
        ),
      ),
    deckTallies(deck, { poll: row.poll, hold: data.hold }),
  ]);

  const tally = tallies[row.poll];

  if (!stored || !tally) throw createError({ statusCode: 409 });

  return {
    tally,
    mine: { ...stored, correct: correctOptions(data) },
  };
});
