type Bucket = {
  list(
    path: string,
    options: { limit: number },
  ): Promise<{ data: { name: string }[] | null; error: unknown }>;
  createSignedUrls(
    paths: string[],
    expiresIn: number,
    options?: { download: boolean },
  ): Promise<{
    data: { path: string | null; signedUrl: string | null }[] | null;
    error: unknown;
  }>;
};

export const SIGNED_URL_TTL = 60 * 60 * 24;

const LIST_LIMIT = 1000;

export function signaturesStale(since: number) {
  return Date.now() - since > (SIGNED_URL_TTL / 2) * 1000;
}

export async function listFolder(bucket: Bucket, folder: string) {
  const { data, error } = await bucket.list(folder, { limit: LIST_LIMIT });

  if (error) console.error(error);

  return data?.map((object) => object.name) ?? null;
}

export async function signPaths(bucket: Bucket, paths: string[]) {
  const signed = new Map<string, string>();

  const download = (path: string) => assetFormat(path)?.via === "route";
  const downloads = paths.filter(download);
  const inline = paths.filter((path) => !download(path));

  const batches = await Promise.all(
    [
      [inline, undefined] as const,
      [downloads, { download: true }] as const,
    ].map(async ([batch, options]) => {
      if (!batch.length) return true;

      const { data, error } = await bucket.createSignedUrls(
        batch,
        SIGNED_URL_TTL,
        options,
      );

      if (error || !data) {
        console.error(error);

        return false;
      }

      data.forEach((entry, index) => {
        const path = entry.path ?? batch[index];

        if (entry.signedUrl && path) signed.set(path, entry.signedUrl);
      });

      return true;
    }),
  );

  return batches.every(Boolean) ? signed : null;
}

export async function signFolder(
  bucket: Bucket,
  folder: string,
  names: string[],
) {
  const signed = await signPaths(
    bucket,
    names.map((name) => `${folder}/${name}`),
  );

  if (!signed) return null;

  return new Map(
    [...signed].flatMap(([path, url]) => {
      const name = path.split("/").pop();

      return name ? [[name, url] as const] : [];
    }),
  );
}
