import { serverSupabaseServiceRole } from "#supabase/server";
import type { H3Event } from "h3";

export async function signedAssets(
  event: H3Event,
  deck: string,
  components: readonly { data: unknown }[],
) {
  const bucket = serverSupabaseServiceRole(event).storage.from("assets");
  const stored = (await listFolder(bucket, deck)) ?? [];
  const names = usedAssets(stored, components);

  return (await signFolder(bucket, deck, names)) ?? new Map<string, string>();
}
