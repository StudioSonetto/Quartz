import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import postgres from "postgres";
import { ASSET_MAX_BYTES, bucketMimeTypes } from "../shared/utils/formats";
import { assetPolicyStatements } from "./assetPolicy";

config({ path: "../.env", quiet: true });

const url = process.env.SUPABASE_URL;
const key = process.env.NUXT_SUPABASE_SERVICE_KEY;
const database = process.env.DATABASE_URL;

if (!url || !key || !database) {
  console.error(
    "storage:push needs SUPABASE_URL, NUXT_SUPABASE_SERVICE_KEY and DATABASE_URL in ../.env",
  );
  process.exit(1);
}

const db = postgres(database, { prepare: false });

try {
  await db.begin(async (tx) => {
    for (const statement of assetPolicyStatements()) await tx.unsafe(statement);
  });
} catch (policyError) {
  console.error("Couldn't apply the assets type policy:", policyError);
  process.exit(1);
} finally {
  await db.end();
}

console.log("assets type policy applied");

const allowedMimeTypes = bucketMimeTypes();

const { error } = await createClient(url, key, {
  auth: { persistSession: false },
}).storage.updateBucket("assets", {
  public: false,
  allowedMimeTypes,
  fileSizeLimit: ASSET_MAX_BYTES,
});

if (error) {
  console.error(`Couldn't update the assets bucket: ${error.message}`);
  process.exit(1);
}

console.log(
  `assets bucket: ${allowedMimeTypes.length} types, ${ASSET_MAX_BYTES} bytes max`,
);
console.log(allowedMimeTypes.join("\n"));
