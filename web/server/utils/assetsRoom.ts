import { sql } from "drizzle-orm";
import { db } from "~~/server/db";

const BASIC_BYTES = 10 * 1024 * 1024;
const PRO_BYTES = 100 * 1024 * 1024;

export async function assetsRoom(userId: string, bytes: number) {
  const [[row], unlocked] = await Promise.all([
    db.execute<{ used: string }>(sql`
      select coalesce(sum((o.metadata->>'size')::bigint), 0) as used
      from storage.objects o
      join public.decks d on d.id::text = (storage.foldername(o.name))[1]
      where o.bucket_id = 'assets' and d.lapidarist = ${userId}
    `),
    unlockedModulesOf(userId),
  ]);

  return (
    Number(row?.used ?? 0) + bytes <=
    (unlocked.length ? PRO_BYTES : BASIC_BYTES)
  );
}
