import { describe, expect, it } from "vitest";
import { classifyPaste } from "~/composables/useClipboardPaste";
import { markerHtml } from "~/utils/clipboardMarker";

const TOKEN = "quartz-clipboard-abc";
const ours = { text: "Rectangle", html: markerHtml(TOKEN, "Rectangle") };

describe("classifyPaste", () => {
  it("pastes Quartz nodes only while our marker is the latest copy", () => {
    expect(classifyPaste(ours, TOKEN, true)).toBe("quartz");
    expect(classifyPaste(ours, "quartz-clipboard-new", true)).toBe("none");
    expect(classifyPaste(ours, null, false)).toBe("none");
  });

  it("escapes names in the marker html", () => {
    const html = markerHtml(TOKEN, "<Logo> & co");

    expect(html).toContain(TOKEN);
    expect(html).toContain("&lt;Logo&gt; &amp; co");
  });

  it("finds svg markup after a prolog and comments", () => {
    const svg = (text: string) =>
      classifyPaste({ text, html: "" }, null, false);

    expect(svg('<?xml version="1.0"?>\n<!-- x -->\n  <svg></svg>')).toBe("svg");
    expect(svg("<SVG/>")).toBe("svg");
    expect(
      svg('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<svg/>'),
    ).toBe("svg");
    expect(svg("<div><svg/></div>")).toBe("text");
  });

  it("pastes files, but not the picture Office adds beside its text", () => {
    const files = [new File([], "image.png")];
    const paste = (text: string, html: string) =>
      classifyPaste({ text, html, files }, TOKEN, true);

    expect(paste("", "<img>")).toBe("files");
    expect(paste("Total 5", "<table></table>")).toBe("text");
  });

  it("lets held nodes win when the marker couldn't be written", () => {
    expect(classifyPaste({ text: "hello", html: "" }, null, true)).toBe(
      "quartz",
    );
  });

  it("falls back to held nodes when the clipboard can't be read", () => {
    expect(classifyPaste(null, TOKEN, true)).toBe("quartz");
    expect(classifyPaste(null, null, false)).toBe("none");
  });
});
