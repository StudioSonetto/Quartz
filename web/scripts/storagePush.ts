import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { ASSET_MAX_BYTES, bucketMimeTypes } from "../shared/utils/formats";

config({ path: "../.env", quiet: true });

const url = process.env.SUPABASE_URL;
const key = process.env.NUXT_SUPABASE_SERVICE_KEY;

if (!url || !key) {
  console.error(
    "storage:push needs SUPABASE_URL and NUXT_SUPABASE_SERVICE_KEY in ../.env",
  );
  process.exit(1);
}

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
