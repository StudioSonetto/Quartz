import type { FetchError } from "ofetch";

export type Asset = { name: string; url: string };

export type FontAsset = Asset & FontMeta;

export const useAssetsStore = defineStore("assets", () => {
  const client = useSupabaseClient();

  const { cached, fresh, list, sign, store, open } = useSignedBucket("assets");

  const assets = computed<Asset[]>(() =>
    Object.entries(cached.value.urls).map(([name, url]) => ({ name, url })),
  );

  const images = computed(() => {
    return assets.value.filter((asset) => isImage(asset.name));
  });

  const imageNames = computed(() => images.value.map((a) => a.name));

  function imageUrl(name: string) {
    return isImage(name) ? cached.value.urls[name] : undefined;
  }

  const media = computed(() =>
    assets.value.filter((asset) => isImage(asset.name) || isVideo(asset.name)),
  );

  const mediaNames = computed(() => media.value.map((a) => a.name));

  function mediaUrl(name: string) {
    return isImage(name) || isVideo(name) ? cached.value.urls[name] : undefined;
  }

  const faceKey = (deck: string, name: string) => `${deck}/${name}`;

  const faces = ref<Record<string, FontMeta>>({});
  // Served fonts' removers; null while loading.
  const servedFonts = new Map<string, (() => void) | null>();

  // A rule, not document.fonts.add: snapshots embed fonts only from stylesheets.
  function addFontRule(buffer: ArrayBuffer, meta: FontMeta) {
    const url = URL.createObjectURL(new Blob([buffer]));
    const style = document.createElement("style");
    const family = JSON.stringify(meta.family);

    style.textContent = `@font-face { font-family: ${family}; src: url(${url}); font-weight: ${meta.weight}; font-style: ${meta.style}; }`;
    document.head.appendChild(style);

    document.fonts
      .load(`${meta.style} ${meta.weight} 1em ${family}`)
      .catch(() => {});

    return () => {
      style.remove();
      URL.revokeObjectURL(url);
    };
  }

  const fonts = computed<FontAsset[]>(() =>
    assets.value
      .filter((asset) => isFont(asset.name))
      .map((asset) => ({
        ...asset,
        ...(faces.value[faceKey(cached.value.deck, asset.name)] ??
          fontFromName(asset.name)),
      })),
  );

  const fontChoices = computed(() =>
    [...new Set([...FONT_CATALOGUE, ...fontFamilies.value.keys()])].sort(),
  );

  const fontFamilies = computed(
    () =>
      new Map(
        [...Map.groupBy(fonts.value, (font) => font.family)].map(
          ([family, files]) => [
            family,
            files.sort(
              (a, b) =>
                (parseInt(a.weight) || 400) - (parseInt(b.weight) || 400) ||
                a.style.localeCompare(b.style),
            ),
          ],
        ),
      ),
  );

  const models = computed(() => {
    return assets.value.filter((asset) => isModel(asset.name));
  });

  const shaderNames = computed(() =>
    assets.value.map((asset) => asset.name).filter(isShader),
  );

  const isImage = (name: string) => assetKind(name) === "image";
  const isFont = (name: string) => assetKind(name) === "font";
  const isModel = (name: string) => assetKind(name) === "model";
  const isVideo = (name: string) => assetKind(name) === "video";
  const isShader = (name: string) => assetKind(name) === "shader";

  const shaderTexts = shallowReactive(new Map<string, string | null>());
  const shaderUrls = new Map<string, string>();

  function shaderText(name: string) {
    const { deck, urls } = cached.value;
    const key = faceKey(deck, name);
    const url = isShader(name) ? urls[name] : undefined;

    if (url && shaderUrls.get(key) !== url) {
      shaderUrls.set(key, url);
      loadShader(key, url);
    }

    return url ? shaderTexts.get(key) : null;
  }

  async function loadShader(key: string, url: string) {
    let text: string | null = null;

    try {
      const response = await fetch(url);

      if (!response.ok) throw new Error(`${key}: HTTP ${response.status}`);

      text = await response.text();
    } catch (error) {
      console.error(error);
    }

    if (shaderUrls.get(key) === url) shaderTexts.set(key, text);
  }

  const fetchAssets = (deck: string) => trackFonts(loadAssets(deck));

  async function loadAssets(deck: string) {
    open(deck);

    const names = await list(deck);

    if (!names || cached.value.deck !== deck) return;

    const reusable = fresh(deck);

    const urls = await sign(deck, names, reusable ? cached.value.urls : {});

    if (!urls || cached.value.deck !== deck) return;

    await setSignedUrls(deck, urls, reusable ? cached.value.at : Date.now());
  }

  async function setSignedUrls(
    deck: string,
    urls: Record<string, string>,
    at = Date.now(),
  ) {
    store(deck, urls, at);

    await serveFonts(deck);
  }

  function storageFull() {
    if (getUnlockedModules().length) {
      alert("Storage full. Pro includes 100 MB.");
    } else {
      offerPro(
        "Storage full. Basic includes 10 MB. Upgrade to Pro for 100 MB?",
      );
    }
  }

  async function uploadOne(
    deck: string,
    file: File,
    name: string,
  ): Promise<string | "full" | null> {
    const format = assetFormat(name)!;

    if (format.via === "route") {
      const body = new FormData();

      body.append("file", file);
      body.append("name", name);

      try {
        await $fetch(`/api/decks/${deck}/svg`, { method: "POST", body });

        return null;
      } catch (error) {
        console.error(error);

        const status = (error as FetchError).statusCode;

        if (status === 403) return "full";
        if (status === 413) return tooLarge(name, maxBytes(format));
        if (status === 415) return invalidSvg(name);

        return `Couldn't upload ${name}: ${(error as Error).message}`;
      }
    }

    const { error } = await client.storage
      .from("assets")
      .upload(`${deck}/${name}`, typedFile(file, name), {
        cacheControl: "31536000",
      });

    if (!error) return null;

    console.error(error);

    if (error.message.includes("row-level security")) return "full";
    if (error.statusCode === "415") return unsupportedFile(name);
    if (error.statusCode === "413") return tooLarge(name, maxBytes(format));

    return `Couldn't upload ${name}: ${error.message}`;
  }

  async function uploadAssets(deck: string, files: File[]) {
    const stored = await list(deck);

    const taken = new Set(
      [...assets.value.map((a) => a.name), ...(stored ?? [])].map(assetKey),
    );

    const problems: string[] = [];

    const planned = files.flatMap((file) => {
      if (!assetKind(file.name)) {
        problems.push(unsupportedFile(file.name));

        return [];
      }

      const limit = maxBytes(assetFormat(file.name)!);

      if (file.size > limit) {
        problems.push(tooLarge(file.name, limit));

        return [];
      }

      const name = uniqueAssetName(file.name, taken);

      taken.add(assetKey(name));

      return [{ file, name }];
    });

    let full = false;

    const entries = await Promise.all(
      planned.map(async ({ file, name }) => {
        const problem = await uploadOne(deck, file, name);

        if (problem === "full") full = true;
        else if (problem) problems.push(problem);

        return [file, problem ? null : name] as const;
      }),
    );

    if (problems.length) alert(problems.join("\n"));
    if (full) storageFull();

    const names = new Set(entries.flatMap(([, name]) => (name ? [name] : [])));

    if (names.size) {
      const added = await sign(deck, [...names]);

      if (added)
        await setSignedUrls(
          deck,
          { ...cached.value.urls, ...added },
          cached.value.at,
        );
    }

    return new Map(entries);
  }

  async function copyAssets(from: string, to: string, names: string[]) {
    const renamed = new Map<string, string>();

    if (from === to || !names.length) return renamed;

    const taken = new Set(((await list(to)) ?? []).map(assetKey));
    const missing = names.filter(
      (name) => !isFont(name) || !taken.has(assetKey(name)),
    );
    let full = false;

    await Promise.all(
      missing.map(async (name) => {
        const free = uniqueAssetName(name, taken);

        taken.add(assetKey(free));

        if (free !== name) renamed.set(name, free);

        if (assetFormat(name)?.via === "route") {
          await $fetch(`/api/decks/${to}/svg-copy`, {
            method: "POST",
            body: { from, name, as: free },
          }).catch((error: FetchError) => {
            console.error(error);
            if (error.statusCode === 403) full = true;
          });

          return;
        }

        const { error } = await client.storage
          .from("assets")
          .copy(`${from}/${name}`, `${to}/${free}`);

        if (error) console.error(error);
        if (error?.message.includes("row-level security")) full = true;
      }),
    );

    if (full) storageFull();

    await fetchAssets(to);

    return renamed;
  }

  async function deleteAssets(deck: string, removed: Asset[]) {
    const { error } = await client.storage
      .from("assets")
      .remove(removed.map((asset) => `${deck}/${asset.name}`));

    if (error) {
      return console.error(error);
    }

    for (const asset of removed) {
      const key = faceKey(deck, asset.name);

      servedFonts.get(key)?.();
      servedFonts.delete(key);
      delete faces.value[key];
    }

    await fetchAssets(deck);
  }

  async function serveFonts(deck: string) {
    const pending = fonts.value.filter(
      (f) => !servedFonts.has(faceKey(deck, f.name)),
    );

    await Promise.all(
      pending.map(async (font) => {
        const key = faceKey(deck, font.name);

        servedFonts.set(key, null);

        try {
          const response = await fetch(font.url);

          if (!response.ok)
            throw new Error(`${font.name}: HTTP ${response.status}`);

          const buffer = await response.arrayBuffer();
          const meta = (await readFontMeta(buffer)) ?? fontFromName(font.name);
          // Only to reject a broken file before it reaches the page.
          await new FontFace(meta.family, buffer, {
            weight: meta.weight,
            style: meta.style,
          }).load();

          // Deleted while loading.
          if (!servedFonts.has(key)) return;

          servedFonts.set(key, addFontRule(buffer, meta));
          faces.value[key] = meta;
        } catch (error) {
          servedFonts.delete(key);
          console.error(error);
        }
      }),
    );
  }

  return {
    setSignedUrls,
    assets,
    images,
    imageNames,
    imageUrl,
    media,
    mediaNames,
    mediaUrl,
    isVideo,
    fonts,
    fontFamilies,
    fontChoices,
    models,
    isImage,
    isFont,
    isModel,
    isShader,
    shaderNames,
    shaderText,
    fetchAssets,
    uploadAssets,
    copyAssets,
    deleteAssets,
    storageFull,
  };
});
