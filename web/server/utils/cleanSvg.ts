import type { DOMPurify } from "dompurify";
import type { DOMWindow } from "jsdom";

const SVG_NS = "http://www.w3.org/2000/svg";

let dom: Promise<{ window: DOMWindow; purify: DOMPurify }> | undefined;

const loadDom = () =>
  (dom ??= Promise.all([import("jsdom"), import("dompurify")]).then(
    ([{ JSDOM }, { default: createDOMPurify }]) => {
      const { window } = new JSDOM("");

      return { window, purify: createDOMPurify(window) };
    },
  ));

const cleanCss = (css: string) =>
  css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\(\s*(?!['"]?\s*#)[^)]*\)/gi, "none");

export async function cleanSvg(text: string): Promise<string | null> {
  if (/<!(DOCTYPE|ENTITY)/i.test(text)) return null;

  const { window, purify } = await loadDom();
  const doc = new window.DOMParser().parseFromString(text, "image/svg+xml");

  if (doc.getElementsByTagName("parsererror").length) return null;
  if (doc.documentElement.localName !== "svg") return null;

  const body = purify.sanitize(text, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ["use"],
    RETURN_DOM: true,
  });

  const root = [...(body?.children ?? [])].find(
    (el) => el.localName === "svg" && el.namespaceURI === SVG_NS,
  );

  if (!root) return null;

  for (const el of [root, ...root.querySelectorAll("*")]) {
    for (const attr of [...el.attributes]) {
      if (attr.localName === "href" && !attr.value.trim().startsWith("#"))
        el.removeAttributeNode(attr);
      else attr.value = cleanCss(attr.value);
    }

    if (el.localName === "style")
      el.textContent = cleanCss(el.textContent ?? "");
  }

  const box = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);

  if (box?.length === 4 && box[2]! > 0 && box[3]! > 0) {
    if (!root.hasAttribute("width")) root.setAttribute("width", String(box[2]));
    if (!root.hasAttribute("height"))
      root.setAttribute("height", String(box[3]));
  }

  return new window.XMLSerializer().serializeToString(root);
}
