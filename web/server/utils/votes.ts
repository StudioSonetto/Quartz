import { and, eq, sql, type SQL } from "drizzle-orm";
import type { H3Event } from "h3";
import { db } from "~~/server/db";
import { components, decks, nodes, slides, votes } from "~~/server/db/schema";

export async function requireVotesReader(event: H3Event, id: string) {
  const [deck] = await db
    .select({ ...deckOwnerColumns, isPublic: decks.is_public })
    .from(decks)
    .where(eq(decks.id, id));

  if (!deck) throw createError({ statusCode: 404 });

  const pass = readDiscordToken(event);

  if (pass) {
    await requireDeckReader(event, async () => deck);

    return { isPublic: deck.isPublic, discordId: pass.discordId };
  }

  if (!deck.isPublic) {
    const user = await requireUser(event).catch(() => null);

    if (user?.id !== deck.owner) throw createError({ statusCode: 404 });
  }

  return { isPublic: deck.isPublic };
}

export function discordVoter(deck: string, discordId: string, secret: string) {
  if (!secret) throw new Error("No secret to scramble Discord ids with");

  return `d:${mac(`vote:${deck}:${discordId}`, secret)}`;
}

const ms = (time: SQL | typeof votes.created_at) =>
  sql<number>`floor(extract(epoch from ${time}) * 1000)::float8`;

export const votedAt = ms(votes.created_at);

export const REVEALED = "revealed";

const real = sql`filter (where ${votes.voter} <> ${REVEALED})`;

export const pollNodes = (deck: string, which: SQL) =>
  db
    .select({
      id: nodes.id,
      path: nodes.path,
      reference: nodes.reference,
      unsynced: nodes.unsynced,
      data: components.data,
    })
    .from(nodes)
    .innerJoin(slides, eq(nodes.slides, slides.id))
    .innerJoin(
      components,
      and(eq(components.node, nodes.id), eq(components.type, "core.poll")),
    )
    .where(and(eq(slides.deck, deck), eq(nodes.type, "core.poll"), which));

async function heldPolls(deck: string) {
  const held = sql`${components.data}->>'hold' = 'true'`;

  return new Set((await pollNodes(deck, held)).map(pollKey));
}

export function buildTallies(
  polls: (Omit<Tally, "counts" | "held"> & {
    poll: string;
    revealed: boolean;
  })[],
  picks: Iterable<{ poll: string; option: string; picked: number }>,
  holds: Set<string>,
) {
  const tallies: Record<string, Tally> = Object.fromEntries(
    polls.map(({ poll, revealed, ...rest }) => [
      poll,
      { ...rest, counts: {}, held: holds.has(poll) && !revealed },
    ]),
  );

  for (const { poll, option, picked } of picks) {
    const tally = tallies[poll];

    if (tally && !tally.held) tally.counts[option] = picked;
  }

  return tallies;
}

export async function deckTallies(
  deck: string,
  only?: { poll: string; hold: boolean },
) {
  const which = and(eq(votes.deck, deck), only && eq(votes.poll, only.poll));

  const [polls, picks, holds] = await Promise.all([
    db
      .select({
        poll: votes.poll,
        voters: sql<number>`(count(*) ${real})::int`,
        since: ms(sql`coalesce(min(${votes.created_at}) ${real}, 'epoch')`),
        revealed: sql<boolean>`bool_or(${votes.voter} = ${REVEALED})`,
      })
      .from(votes)
      .where(which)
      .groupBy(votes.poll),
    db.execute<{ poll: string; option: string; picked: number }>(
      sql`select poll, option, count(*)::int as picked
          from ${votes}, unnest(${votes.options}) as option
          where ${which}
          group by poll, option`,
    ),
    only ? new Set(only.hold ? [only.poll] : []) : heldPolls(deck),
  ]);

  return buildTallies(polls, picks, holds);
}
