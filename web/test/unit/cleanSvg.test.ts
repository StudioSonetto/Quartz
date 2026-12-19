import { describe, expect, it } from "vitest";
import { cleanSvg } from "../../server/utils/cleanSvg";

const svg = (body: string, attrs = 'viewBox="0 0 24 12"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

describe("cleanSvg", () => {
  it("removes script, event handlers and foreignObject", async () => {
    const out = (await cleanSvg(
      svg(
        '<script>alert(1)</script><rect onload="alert(1)"/><foreignObject><p>x</p></foreignObject>',
      ),
    ))!;

    expect(out).not.toMatch(/script|onload|foreignObject|alert/i);
    expect(out).toContain("<rect");
  });

  it("removes links that leave the document, keeps local ones", async () => {
    const out = (await cleanSvg(
      svg(
        '<a href="javascript:alert(1)"><use href="#a"/></a><image href="https://evil.test/x.png"/><rect id="a" fill="url(#g)" style="fill:url(https://evil.test/y)"/>',
      ),
    ))!;

    expect(out).not.toMatch(/javascript:|evil\.test/);
    expect(out).toContain('href="#a"');
    expect(out).toContain('fill="url(#g)"');
  });

  it("keeps gradients and clip paths with their camelCase names", async () => {
    const out = (await cleanSvg(
      svg(
        '<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient><clipPath id="c"><rect/></clipPath></defs><rect fill="url(#g)" clip-path="url(#c)"/>',
      ),
    ))!;

    expect(out).toContain("<linearGradient");
    expect(out).toContain('stop-color="#f00"');
    expect(out).toContain("<clipPath");
    expect(out).toContain('viewBox="0 0 24 12"');
  });

  it("keeps <style> rules but strips external urls and imports", async () => {
    const out = (await cleanSvg(
      svg(
        '<style>@import url(https://evil.test/a.css); .st0{fill:#e30}.st1{fill:url(https://evil.test/b)}</style><path class="st0" d="M0 0h1v1z"/>',
      ),
    ))!;

    expect(out).toContain(".st0{fill:#e30}");
    expect(out).not.toMatch(/@import|evil\.test/);
  });

  it("adds width and height from the viewBox when missing", async () => {
    const out = (await cleanSvg(svg("<rect/>")))!;

    expect(out).toMatch(/width="24"/);
    expect(out).toMatch(/height="12"/);
    expect(
      await cleanSvg(
        svg("<rect/>", 'width="5" height="6" viewBox="0 0 24 12"'),
      ),
    ).toMatch(/width="5"/);
  });

  it("always writes the svg namespace", async () => {
    expect(await cleanSvg('<svg viewBox="0 0 1 1"><rect/></svg>')).toContain(
      'xmlns="http://www.w3.org/2000/svg"',
    );
  });

  it("refuses non-svg and entity declarations", async () => {
    expect(await cleanSvg("<html><body/></html>")).toBeNull();
    expect(await cleanSvg("not xml")).toBeNull();
    expect(
      await cleanSvg(
        '<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg xmlns="http://www.w3.org/2000/svg">&a;</svg>',
      ),
    ).toBeNull();
  });
  it("refuses deep nesting before parsing it", async () => {
    const depth = 50_000;
    const started = performance.now();

    expect(
      await cleanSvg(svg("<g>".repeat(depth) + "</g>".repeat(depth))),
    ).toBeNull();
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("stays fast on input made to slow the checks down", async () => {
    const spaces = " ".repeat(500_000);
    const started = performance.now();

    expect(await cleanSvg("<a".repeat(500_000))).toBeNull();
    await cleanSvg(svg(`<style>url(${spaces}</style>`));

    expect(performance.now() - started).toBeLessThan(5000);
  });

  it("empties css that hides urls behind escapes or image-set", async () => {
    const out = (await cleanSvg(
      svg(
        String.raw`<style>.a{fill:u\72l(https://evil.test/a)} @\69mport "https://evil.test/b.css"; .b{background:image-set("https://evil.test/c" 1x)}</style><rect style="fill:u\72l(https://evil.test/d)"/>`,
      ),
    ))!;

    expect(out).not.toMatch(/evil\.test/);
  });

  it("keeps embedded raster images from Figma image fills", async () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const out = (await cleanSvg(
      svg(
        `<image id="i" href="${png}"/><image href="data:text/html;base64,PHA+"/>`,
      ),
    ))!;

    expect(out).toContain(png);
    expect(out).not.toContain("data:text/html");
  });
});
