import { and, eq, inArray, sql } from "drizzle-orm";
import { serverSupabaseServiceRole } from "#supabase/server";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

const routeOnly = (name: unknown): name is string =>
  typeof name === "string" &&
  !/[\/]/.test(name) &&
  assetFormat(name)?.via === "route";

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const to = getRouterParam(event, "id")!;
  const { from, name, as } = await readBody(event);

  if (typeof from !== "string" || !routeOnly(name) || !routeOnly(as))
    throw createError({ statusCode: 400 });

  const owned = await db
    .select({ id: decks.id })
    .from(decks)
    .where(and(inArray(decks.id, [from, to]), eq(decks.lapidarist, user.id)));

  if (owned.length !== new Set([from, to]).size)
    throw createError({ statusCode: 404 });

  const [source] = await db.execute<{ size: string }>(sql`
    select metadata->>'size' as size from storage.objects
    where bucket_id = 'assets' and name = ${`${from}/${name}`}
  `);

  if (!source) throw createError({ statusCode: 404 });

  if (!(await assetsRoom(user.id, Number(source.size))))
    throw quartzError(403, "storage-full", "Storage full");

  const { error } = await serverSupabaseServiceRole(event)
    .storage.from("assets")
    .copy(`${from}/${name}`, `${to}/${as}`);

  if (error) {
    console.error("svg copy failed", error);

    throw createError({ statusCode: error.statusCode === "409" ? 409 : 500 });
  }

  return { name: as };
});
