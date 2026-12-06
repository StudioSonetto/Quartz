import { describe, expect, it } from "vitest";
import { classifyPaste } from "~/composables/useClipboardPaste";

const TOKEN = "quartz:clipboard:abc";

describe("classifyPaste", () => {
  it("pastes Quartz nodes only while our marker is the latest copy", () => {
    expect(classifyPaste(TOKEN, TOKEN, true)).toBe("quartz");
    expect(classifyPaste("quartz:clipboard:old", TOKEN, true)).toBe("none");
    expect(classifyPaste("hello", TOKEN, true)).toBe("none");
  });

  it("finds svg markup after a prolog and comments", () => {
    const text = '<?xml version="1.0"?>\n<!-- x -->\n  <svg></svg>';

    expect(classifyPaste(text, null, false)).toBe("svg");
    expect(classifyPaste("<SVG/>", TOKEN, true)).toBe("svg");
    expect(
      classifyPaste(
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<svg/>',
        null,
        false,
      ),
    ).toBe("svg");
    expect(classifyPaste("<div><svg/></div>", null, false)).toBe("none");
  });

  it("lets held nodes win when the marker couldn't be written", () => {
    expect(classifyPaste("hello", null, true)).toBe("quartz");
    expect(classifyPaste("<svg/>", null, true)).toBe("svg");
  });

  it("falls back to held nodes when the clipboard can't be read", () => {
    expect(classifyPaste(null, TOKEN, true)).toBe("quartz");
    expect(classifyPaste(null, null, false)).toBe("none");
  });
});
