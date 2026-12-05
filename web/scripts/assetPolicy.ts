import { FORMATS } from "../shared/utils/formats";

const NAME = "assets_type_matches_name";

export function assetPolicyStatements(): string[] {
  const cases = Object.entries(FORMATS)
    .filter(([, format]) => !format.via)
    .map(([ext, format]) => `when '${ext.slice(1)}' then '${format.mime}'`)
    .join(" ");

  const check = `bucket_id <> 'assets' or metadata->>'mimetype' = 'application/octet-stream' or metadata->>'mimetype' = case lower(storage.extension(name)) ${cases} end`;

  return [
    `drop policy if exists ${NAME}_insert on storage.objects`,
    `drop policy if exists ${NAME}_update on storage.objects`,
    `create policy ${NAME}_insert on storage.objects as restrictive for insert to authenticated with check (${check})`,
    `create policy ${NAME}_update on storage.objects as restrictive for update to authenticated with check (${check})`,
  ];
}
