export const unsupportedFile = (name: string) =>
  [
    `Can't use ${name}. Use an image or SVG, an .mp4, .webm or .mov video,`,
    "a font, a 3D model, or a .glsl, .vert or .frag shader.",
  ].join(" ");

export const invalidSvg = (name: string) =>
  `Can't use ${name}. It isn't a valid SVG.`;

export const tooLarge = (name: string, bytes: number) =>
  `Can't use ${name}. It must be under ${bytes / 1024 / 1024} MB.`;

// storage-js ignores `contentType` for a Blob body; the part's own type is sent.
export function typedFile(file: Blob, name: string): Blob {
  return file.slice(0, file.size, assetFormat(name)!.mime);
}

export const ASSET_ACCEPT = Object.keys(FORMATS).join(",");

export function hasFiles(event: DragEvent) {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

export function assetStem(name: string): string {
  const dot = name.lastIndexOf(".");

  return dot > 0 ? name.slice(0, dot) : name;
}

export function assetKey(name: string): string {
  return assetKind(name) === "font" ? assetStem(name) : name;
}

export function uniqueAssetName(name: string, taken: Set<string>): string {
  if (!taken.has(assetKey(name))) return name;

  const stem = assetStem(name);
  const ext = name.slice(stem.length);

  for (let n = 1; ; n++) {
    const candidate = `${stem}-${n}${ext}`;

    if (!taken.has(assetKey(candidate))) return candidate;
  }
}
