export type PasteKind = "quartz" | "svg" | "files" | "text" | "none";

const PROLOG = /^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*/i;

export function classifyPaste(
  data: ClipboardText | null,
  token: string | null,
  held: boolean,
): PasteKind {
  const head = data?.text.slice(0, 4096) ?? "";
  const start = head.match(PROLOG)![0].length;

  if (/^<svg[\s>/]/i.test(head.slice(start))) return "svg";
  if (held && (!data || !token)) return "quartz";
  if (!data) return "none";
  if (hasMarker(data.html))
    return held && hasMarker(data.html, token!) ? "quartz" : "none";

  const text = !!data.text.trim();

  // Office apps copy cells and text with a picture of them.
  if (data.files?.length && !(text && data.html)) return "files";

  return text ? "text" : "none";
}

const LONG_LINE = 60;
const LONG_WIDTH = 1200;

export function usePaste() {
  const clipboard = useClipboardStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();
  const deck = useDeckStore();
  const { importSvg } = useSvgImport();
  const { addFiles } = useAssetDrag();

  function pasteText(text: string) {
    const content = text.replace(/\r\n?/g, "\n").trim();
    const long = content.split("\n").some((line) => line.length > LONG_LINE);
    const id = deck.createNode("Text", "core.text", {
      size: long ? { width: LONG_WIDTH, height: 0 } : undefined,
      seed: true,
    });
    const typography = id && deck.getComponent(id, "core.typography");

    if (typography) deck.updateComponent(withData(typography, { content }));
  }

  async function pasteFrom(data: ClipboardText | null) {
    const held = !!clipboard.nodeClipboard?.length;
    const kind = classifyPaste(data, clipboard.clipboardToken, held);

    if (kind === "quartz") return history.transact("Paste", clipboard.paste);
    if (kind === "none" || !data) return;
    if (kind === "files") return addFiles(data.files!);
    if (kind === "text")
      return history.transact("Paste", () => pasteText(data.text));

    const result = await importSvg(data.text, "Pasted SVG", "centre", {
      emptyAsImage: true,
    });

    if (result === "failed") atelier.showNotice("Couldn't read that SVG");
  }

  return { pasteFrom };
}

export function useClipboardPaste() {
  const { pasteFrom } = usePaste();
  let fallback: ReturnType<typeof setTimeout> | null = null;

  const ignored = (event: Event) =>
    isEditableTarget(event.target) || isInsideOpenDialog(event.target);

  useEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (eventToCombo(event) !== "mod+v") return;
    if (event.defaultPrevented || ignored(event)) return;

    if (fallback) clearTimeout(fallback);

    fallback = setTimeout(() => {
      fallback = null;
      void pasteFrom(null);
    }, 100);
  });

  useEventListener(window, "paste", (event: ClipboardEvent) => {
    if (fallback) clearTimeout(fallback);

    fallback = null;

    if (ignored(event)) return;

    event.preventDefault();

    const data = event.clipboardData;

    void pasteFrom({
      text: data?.getData("text/plain") ?? "",
      html: data?.getData("text/html") ?? "",
      files: [...(data?.files ?? [])],
    });
  });
}
