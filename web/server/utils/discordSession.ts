import { eq, sql } from "drizzle-orm";
import { db } from "~~/server/db";
import { discordSessions } from "~~/server/db/schema";

// Live while the presenter, and the reader if given, are still in the activity.
export async function liveSession(instanceId: string, reader?: string) {
  const [[session], cached] = await Promise.all([
    db.select().from(discordSessions).where(eq(discordSessions.id, instanceId)),
    instanceUsers(instanceId),
  ]);

  if (!session) return null;
  if (!cached) throw createError({ statusCode: 503 });

  const needed = reader ? [session.presenter, reader] : [session.presenter];
  const users = needed.every((id) => cached.includes(id))
    ? cached
    : await instanceUsers(instanceId, { maxAge: 1000 });

  if (!users) throw createError({ statusCode: 503 });

  if (!users.includes(session.presenter)) {
    await db.delete(discordSessions).where(eq(discordSessions.id, instanceId));

    return null;
  }

  return !reader || users.includes(reader) ? session : null;
}

export async function dropEndedSessions() {
  const sessions = await db
    .select({ id: discordSessions.id })
    .from(discordSessions)
    .orderBy(sql`random()`)
    .limit(10);

  await Promise.all(
    sessions.map(async ({ id }) => {
      const users = await instanceUsers(id);

      if (users?.length === 0)
        await db.delete(discordSessions).where(eq(discordSessions.id, id));
    }),
  );
}

export async function quartzUserFor(discordId: string) {
  const [row] = await db.execute<{ user_id: string }>(
    sql`select user_id from auth.identities
        where provider = 'discord' and provider_id = ${discordId}
        limit 1`,
  );

  return row?.user_id ?? null;
}

type Session = { id: string; deck: string; presenter: string };

// Everyone gets the public key; only the presenter gets the signing half.
export function sessionView({ id, deck, presenter }: Session, viewer: string) {
  const { publicKey, privateKey } = sessionKeys(id, presenter);

  return {
    deck,
    presenter,
    publicKey,
    ...(viewer === presenter && { privateKey }),
  };
}
