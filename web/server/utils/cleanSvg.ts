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

const MAX_DEPTH = 256;
const MAX_ELEMENTS = 10_000;

function withinLimits(text: string) {
  let depth = 0;
  let elements = 0;

  for (const [tag, close] of text.matchAll(/<(\/?)[a-zA-Z][^<>]*>/g)) {
    if (close) depth--;
    else if (!tag.endsWith("/>")) depth++;
    if (!close && ++elements > MAX_ELEMENTS) return false;
    if (depth > MAX_DEPTH) return false;
  }

  return true;
}

const cleanCss = (css: string) =>
  /\\|image-set/i.test(css)
    ? ""
    : css
        .replace(/@import[^;]*;?/gi, "")
        .replace(/url\(([^)]*)\)?/gi, (url, target: string) =>
          /^['"]?\s*#/.test(target.trim()) ? url : "none",
        );

const INERT_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,/i;

const keepHref = (el: Element, value: string) =>
  value.startsWith("#") ||
  ((el.localName === "image" || el.localName === "feImage") &&
    INERT_IMAGE.test(value));

export async function cleanSvg(text: string): Promise<string | null> {
  if (/<!(DOCTYPE|ENTITY)/i.test(text) || !withinLimits(text)) return null;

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
      if (attr.localName === "href" && !keepHref(el, attr.value.trim()))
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
