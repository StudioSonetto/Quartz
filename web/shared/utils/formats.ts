import type { AssetKind } from "../types";

export type AssetFormat = {
  kind: AssetKind;
  mime: string;
  via?: "route";
  maxBytes?: number;
  shapes?: true;
};

export const FORMATS: Record<string, AssetFormat> = {
  ".png": { kind: "image", mime: "image/png" },
  ".jpg": { kind: "image", mime: "image/jpeg" },
  ".jpeg": { kind: "image", mime: "image/jpeg" },
  ".gif": { kind: "image", mime: "image/gif" },
  ".webp": { kind: "image", mime: "image/webp" },
  ".svg": {
    kind: "image",
    mime: "image/svg+xml",
    via: "route",
    maxBytes: 1024 * 1024,
    shapes: true,
  },
  ".mp4": { kind: "video", mime: "video/mp4" },
  ".webm": { kind: "video", mime: "video/webm" },
  ".mov": { kind: "video", mime: "video/quicktime" },
  ".ttf": { kind: "font", mime: "font/ttf" },
  ".otf": { kind: "font", mime: "font/otf" },
  ".woff": { kind: "font", mime: "font/woff" },
  ".woff2": { kind: "font", mime: "font/woff2" },
  ".fbx": { kind: "model", mime: "application/octet-stream" },
  ".glb": { kind: "model", mime: "model/gltf-binary" },
  ".gltf": { kind: "model", mime: "model/gltf+json" },
  ".obj": { kind: "model", mime: "model/obj" },
  ".stl": { kind: "model", mime: "model/stl" },
  ".glsl": { kind: "shader", mime: "text/plain", maxBytes: 1024 * 1024 },
  ".vert": { kind: "shader", mime: "text/plain", maxBytes: 1024 * 1024 },
  ".frag": { kind: "shader", mime: "text/plain", maxBytes: 1024 * 1024 },
};

export const ASSET_MAX_BYTES = 50 * 1024 * 1024;

export const maxBytes = (format: AssetFormat) =>
  format.maxBytes ?? ASSET_MAX_BYTES;

export function assetFormat(name: string): AssetFormat | undefined {
  const dot = name.lastIndexOf(".");

  return dot < 0 ? undefined : FORMATS[name.slice(dot).toLowerCase()];
}

export function assetKind(name: string): AssetKind | undefined {
  return assetFormat(name)?.kind;
}

export function bucketMimeTypes(): string[] {
  return [...new Set(Object.values(FORMATS).map((f) => f.mime))];
}
