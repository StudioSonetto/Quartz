export type PasteKind = "quartz" | "svg" | "none";

const PROLOG = /<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi;

export function classifyPaste(
  text: string | null,
  token: string | null,
  held: boolean,
): PasteKind {
  if (
    text !== null &&
    /^<svg[\s>/]/i.test(text.replace(PROLOG, "").trimStart())
  )
    return "svg";
  if (!held) return "none";
  if (text === null || !token) return "quartz";

  return text === token ? "quartz" : "none";
}

export function usePasteText() {
  const deck = useDeckStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();
  const { importSvg } = useSvgImport();

  async function pasteFromText(text: string | null) {
    const held = !!deck.clipboard?.length;
    const kind = classifyPaste(text, deck.clipboardToken, held);

    if (kind === "quartz") return history.transact("Paste", deck.paste);
    if (kind !== "svg") return;

    const result = await importSvg(text!, "Pasted SVG", "centre", {
      emptyAsImage: true,
    });

    if (result === "failed") atelier.showNotice("Couldn't read that SVG");
  }

  return { pasteFromText };
}

export function useClipboardPaste() {
  const { pasteFromText } = usePasteText();
  let fallback: ReturnType<typeof setTimeout> | null = null;

  const ignored = (event: Event) =>
    isEditableTarget(event.target) || isInsideOpenDialog(event.target);

  useEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (eventToCombo(event) !== "mod+v") return;
    if (event.defaultPrevented || ignored(event)) return;

    if (fallback) clearTimeout(fallback);

    fallback = setTimeout(() => {
      fallback = null;
      void pasteFromText(null);
    }, 100);
  });

  useEventListener(window, "paste", (event: ClipboardEvent) => {
    if (fallback) clearTimeout(fallback);

    fallback = null;

    if (ignored(event)) return;

    event.preventDefault();

    void pasteFromText(event.clipboardData?.getData("text/plain") ?? "");
  });
}
