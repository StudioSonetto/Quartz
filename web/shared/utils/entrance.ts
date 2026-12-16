export const ENTER_STATE = "enter";
export const HOVER_STATE = "hover";
export const DEFAULT_HOVER_LENGTH = 200;

export const isBuiltIn = (name: string) =>
  [ENTER_STATE, HOVER_STATE].includes(name.toLowerCase());

export type Entrance = { delay: number; length: number; easing?: string };

export const NEW_ENTRANCE: Entrance = {
  delay: 0,
  length: DEFAULT_HANDLER_DURATION,
};

export const arrivalOf = (enter?: Entrance) =>
  enter ? enter.delay + enter.length : 0;

export function splitEnter(plan: StatePlan): StatePlan {
  const [first, ...moves] = plan.moves;

  if (plan.start !== ENTER_STATE || !first) return plan;

  const { from, to, name, easing } = first;
  const enter = { delay: from, length: to - from, easing };

  return { enter, start: name, moves, end: plan.end };
}

// The entrance as a bar like any other, which is how it is stored and drawn.
export function joinEnter(plan: StatePlan): StatePlan {
  const { enter, start, moves, end } = plan;

  if (!enter) return plan;

  const { delay: from, easing } = enter;
  const bar = { from, to: arrivalOf(enter), name: start, easing };

  return { start: ENTER_STATE, moves: [bar, ...moves], end };
}

export function withEnter(plan: StatePlan, enter: Entrance): StatePlan {
  const { moves, end } = plan;
  const late = Math.max(0, arrivalOf(enter) - (moves[0]?.from ?? Infinity));

  return {
    ...plan,
    enter,
    moves: moves.map((move) => ({
      ...move,
      from: move.from + late,
      to: move.to + late,
    })),
    ...(end !== undefined && { end: end + late }),
  };
}

export function staggered(enters: Entrance[], step: number): Entrance[] {
  const first = enters[0]?.delay ?? 0;

  return enters.map((enter, i) => ({
    ...enter,
    delay: first + i * roundTime(step),
  }));
}

export function staggerOf(enters: Entrance[]): number | undefined {
  const [first, second] = enters;

  if (!first || !second || second.delay < first.delay) return undefined;

  const step = second.delay - first.delay;
  const even = staggered(enters, step).every(
    ({ delay }, i) => delay === enters[i]!.delay,
  );

  return even ? step : undefined;
}
