export const POLL_SHARES = ["percent", "votes", "none"] as const;

export interface PollOption {
  id: string;
  text: string;
  correct?: boolean;
}

export interface PollData {
  question: string;
  options: PollOption[];
  many: boolean;
  quiz: boolean;
  hold: boolean;
  share: (typeof POLL_SHARES)[number];
  total: boolean;
  font: string;
  size: number;
  colour: string;
  background: string;
  bar: string;
  radius: number;
}

export interface Tally {
  voters: number;
  counts: Record<string, number>;
  since: number;
  held: boolean;
}

export interface OwnVote {
  options: string[];
  at: number;
  correct?: string[];
}

export interface VoteResult {
  tally: Tally;
  mine: OwnVote;
}

export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 8;

export const pollKey = (
  node: SyncTarget & Pick<NodeModel, "id" | "reference">,
) => (node.reference && syncs(node, "core.poll") ? node.reference : node.id);

export function validVote(
  { options, many }: Pick<PollData, "options" | "many">,
  picked: string[],
) {
  const ids = new Set(options.map((option) => option.id));

  return (
    picked.length > 0 &&
    (many || picked.length === 1) &&
    new Set(picked).size === picked.length &&
    picked.every((id) => ids.has(id))
  );
}

export const correctOptions = ({
  options,
  quiz,
}: Pick<PollData, "options" | "quiz">) =>
  quiz ? options.filter((o) => o.correct).map((o) => o.id) : undefined;

export const oneCorrect = (
  options: PollOption[],
  keep = options.find((option) => option.correct)?.id,
) =>
  options.map((option) =>
    option.correct && option.id !== keep
      ? { ...option, correct: false }
      : option,
  );

const ANSWER_KEY = /(^|\.)correct$/;

function withoutAnswerKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutAnswerKeys);
  if (!isPlainObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !ANSWER_KEY.test(key))
      .map(([key, entry]) => [key, withoutAnswerKeys(entry)]),
  );
}

export const withoutAnswers = <
  T extends { type: string; data: Record<string, any> },
>(
  rows: T[],
): T[] =>
  rows.map((row) =>
    row.type === "core.poll"
      ? { ...row, data: withoutAnswerKeys(row.data) as T["data"] }
      : row,
  );
