import type { Object3D } from "three";

export type Thumbnail = { picture: string } | { error: string };

const SIZE = 320;

const thumbnails = new Map<string, Promise<Thumbnail | undefined>>();

let stage: PreviewStage | undefined;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;

function releaseStage() {
  stage?.dispose();
  stage = undefined;
}

function capture(object?: Object3D, source?: string): Thumbnail | undefined {
  if (stage?.gl.isContextLost()) releaseStage();

  stage ??= createPreviewStage(SIZE);

  const checkedShader = stage.setShader(source);

  if (checkedShader?.error) return { error: checkedShader.error };
  if (source !== undefined && !checkedShader?.program) return;

  stage.setObject(object);
  stage.draw(1);

  const picture = stage.canvas.toDataURL();

  if (!stage.gl.isContextLost()) return { picture };

  if (source !== undefined) getShaderPreview()?.stop(source);
}

async function queueCapture(asset: Asset, source?: string) {
  pending++;

  try {
    const job = queue
      .then(() => new Promise((resolve) => setTimeout(resolve)))
      .then(async () =>
        capture(
          source === undefined ? await loadPreviewModel(asset) : undefined,
          source,
        ),
      );

    queue = job.catch(() => {});

    return await job;
  } catch (error) {
    console.error(error);
  } finally {
    if (!--pending) releaseStage();
  }
}

export function drawThumbnail(asset: Asset, source?: string) {
  const key = source ?? asset.url;
  const known = thumbnails.get(key);

  if (known) return known;

  const thumbnail = queueCapture(asset, source);

  thumbnails.set(key, thumbnail);
  thumbnail.then((captured) => captured || thumbnails.delete(key));

  return thumbnail;
}
