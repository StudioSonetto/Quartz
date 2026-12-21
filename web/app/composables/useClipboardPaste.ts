export type PasteKind = "quartz" | "svg" | "none";

const PROLOG = /^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*/i;

export function classifyPaste(
  data: ClipboardText | null,
  token: string | null,
  held: boolean,
): PasteKind {
  const head = data?.text.slice(0, 4096) ?? "";
  const start = head.match(PROLOG)![0].length;

  if (/^<svg[\s>/]/i.test(head.slice(start))) return "svg";
  if (!held) return "none";
  if (!data || !token) return "quartz";

  return hasMarker(data.html, token) ? "quartz" : "none";
}

export function usePaste() {
  const clipboard = useClipboardStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();
  const { importSvg } = useSvgImport();

  async function pasteFrom(data: ClipboardText | null) {
    const held = !!clipboard.nodeClipboard?.length;
    const kind = classifyPaste(data, clipboard.clipboardToken, held);

    if (kind === "quartz") return history.transact("Paste", clipboard.paste);
    if (kind !== "svg" || !data) return;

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
    });
  });
}
