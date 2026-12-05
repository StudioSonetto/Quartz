import { and, eq } from "drizzle-orm";
import { serverSupabaseServiceRole } from "#supabase/server";
import { db } from "~~/server/db";
import { decks } from "~~/server/db/schema";

export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const id = getRouterParam(event, "id")!;

  const [deck] = await db
    .select({ id: decks.id })
    .from(decks)
    .where(and(eq(decks.id, id), eq(decks.lapidarist, user.id)));

  if (!deck) throw createError({ statusCode: 404 });

  const declared = Number(getRequestHeader(event, "content-length"));

  if (!(declared <= maxBytes(FORMATS[".svg"]!) + 64 * 1024))
    throw createError({ statusCode: 413 });

  const parts = await readMultipartFormData(event);
  const file = parts?.find((part) => part.name === "file");
  const name = parts?.find((part) => part.name === "name")?.data.toString();
  const format = name ? assetFormat(name) : undefined;

  if (!file || !name || /[\\/]/.test(name) || format?.via !== "route")
    throw createError({ statusCode: 400 });

  if (file.data.length > maxBytes(format))
    throw createError({ statusCode: 413 });

  const clean = await cleanSvg(file.data.toString());

  if (!clean) throw createError({ statusCode: 415 });

  if (!(await assetsRoom(user.id, Buffer.byteLength(clean))))
    throw quartzError(403, "storage-full", "Storage full");

  const { error } = await serverSupabaseServiceRole(event)
    .storage.from("assets")
    .upload(`${id}/${name}`, new Blob([clean], { type: format.mime }), {
      cacheControl: "31536000",
    });

  if (error) {
    console.error("svg upload failed", error);

    throw createError({ statusCode: error.statusCode === "409" ? 409 : 500 });
  }

  return { name };
});
