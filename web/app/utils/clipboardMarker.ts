export type ClipboardText = { text: string; html: string };

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const markerHtml = (token: string, text: string) =>
  `<span data-quartz-clipboard="${token}">${escapeHtml(text)}</span>`;

export const hasMarker = (html: string, token: string) =>
  html.includes(`data-quartz-clipboard="${token}"`);

export function writeClipboardMarker(token: string, text: string) {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write)
    return Promise.reject(new Error("no clipboard write"));

  const blob = (body: string, type: string) => new Blob([body], { type });

  return navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": blob(text, "text/plain"),
      "text/html": blob(markerHtml(token, text), "text/html"),
    }),
  ]);
}

export async function readClipboard(): Promise<ClipboardText | null> {
  try {
    const items = await navigator.clipboard.read();
    const read = async (type: string) => {
      const item = items.find((i) => i.types.includes(type));

      return item ? (await item.getType(type)).text() : "";
    };

    const [text, html] = await Promise.all([
      read("text/plain"),
      read("text/html"),
    ]);

    return { text, html };
  } catch {
    return null;
  }
}
