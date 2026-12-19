import { describe, expect, it } from "vitest";
import { applyMarks, runBase } from "~/utils/textRuns";

describe("run opacity", () => {
  const runs = [{ text: "work." }];

  it("stores no mark when opacity is set back to 1", () => {
    const next = applyMarks(runs, 0, 5, { opacity: 1 }, runBase({}));

    expect(next.every((run) => !run.marks)).toBe(true);
  });
});
