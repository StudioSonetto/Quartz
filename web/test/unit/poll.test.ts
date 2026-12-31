import { describe, expect, it, vi } from "vitest";
import { buildTallies } from "../../server/utils/votes";
import { validVote, withoutAnswers } from "../../shared/utils/poll";

vi.mock("~~/server/db", () => ({ db: null }));

const options = [
  { id: "a", text: "A" },
  { id: "b", text: "B" },
];

describe("polls", () => {
  it("accepts only real options, once each, one unless many", () => {
    const one = { options, many: false };
    const many = { options, many: true };

    expect(validVote(one, ["a"])).toBe(true);
    expect(validVote(many, ["a", "b"])).toBe(true);
    expect(validVote(one, ["a", "b"])).toBe(false);
    expect(validVote(many, ["a", "a"])).toBe(false);
    expect(validVote(many, ["x"])).toBe(false);
    expect(validVote(many, [])).toBe(false);
  });

  it("leaves out a held poll's counts until its results are shown", () => {
    const picks = [
      { poll: "p", option: "a", picked: 2 },
      { poll: "q", option: "a", picked: 1 },
    ];
    const counts = (revealed: boolean) => {
      const polls = ["p", "q"].map((poll) => ({
        poll,
        voters: 2,
        since: 1,
        revealed: revealed && poll === "p",
      }));
      const { p, q } = buildTallies(polls, picks, new Set(["p"]));

      return [p, q].map((tally) => [tally!.held, tally!.counts.a]);
    };

    expect(counts(false)).toEqual([
      [true, undefined],
      [false, 1],
    ]);
    expect(counts(true)).toEqual([
      [false, 2],
      [false, 1],
    ]);
  });

  it("removes quiz answers from polls only", () => {
    const options = [{ id: "a", text: "A", correct: true }];
    const poll = { options, $bind: { "options.0.correct": "x" } };
    const states = { type: "core.base", data: { states: { correct: {} } } };

    const [cleaned, base] = withoutAnswers<any>([
      { type: "core.poll", data: poll },
      states,
    ]);

    expect(JSON.stringify(cleaned)).not.toContain("correct");
    expect(base).toBe(states);
    expect(options[0]!.correct).toBe(true);
  });
});
