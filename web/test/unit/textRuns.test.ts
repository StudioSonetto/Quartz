import { describe, expect, it } from "vitest";
import { applyMarks, runBase, toggleFormat } from "~/utils/textRuns";

describe("run opacity", () => {
  const runs = [{ text: "work." }];

  it("stores no mark when opacity is set back to 1", () => {
    const next = applyMarks(runs, 0, 5, { opacity: 1 }, runBase({}));

    expect(next.every((run) => !run.marks)).toBe(true);
  });
});

describe("toggleFormat", () => {
  it("adds a style across mixed runs without dropping their others", () => {
    const data = {
      weight: 300,
      style: [],
      content: [
        { text: "one", marks: { style: ["underline"] } },
        { text: "two" },
      ],
    };
    const on = toggleFormat(data, "italic", 300, { start: 0, end: 6 });

    expect(on.content).toEqual([
      { text: "one", marks: { style: ["underline", "italic"] } },
      { text: "two", marks: { style: ["italic"] } },
    ]);
    expect(
      toggleFormat(on, "italic", 300, { start: 0, end: 6 }).content,
    ).toEqual(data.content);
  });
});
