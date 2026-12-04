const easings: readonly string[] = EASING_NAMES;

const knownEasing = (easing: string) =>
  easings.includes(easing) || /^cubic-bezier\(/.test(easing);

const nested = (path: string[], value: unknown) =>
  path.reduceRight<unknown>(
    (inner, key) => ({ [key]: inner }),
    value,
  ) as Record<string, unknown>;

// Each key is checked as the edit it stands for.
function trackProblem(node: NodeType, track: Track) {
  if (!aiHolds(node, track.type)) return `${node} has no ${track.type}`;

  if (track.keys.some((key, i) => i && key.t <= track.keys[i - 1]!.t))
    return "key times must be increasing";

  for (const key of track.keys) {
    if (typeof key.value !== "number" && typeof key.value !== "string")
      return "values must be numbers or colours";

    const edit = checkAiPatch(node, track.type, nested(track.path, key.value));

    if (edit) return edit;
    if (typeof key.value === "string" && !/^#[0-9a-fA-F]{6}$/.test(key.value))
      return "string tracks animate hex colours only";
    if (key.t % TIME_STEP)
      return `key times must be on the ${TIME_STEP} ms grid`;
    if (key.easing && !knownEasing(key.easing))
      return `unknown easing ${key.easing}`;
  }
}

export default {
  type: "core.animation",
  optional: true,
  defaultData: () => ({ tracks: [], stateKeys: [] }),
  ai: {
    schema: z.object({
      tracks: z
        .array(
          z.object({
            type: z
              .string()
              .describe("the component the field is on, e.g. webgl.transform"),
            path: z
              .array(z.string())
              .min(1)
              .describe('the field path, e.g. ["rotation", "y"]'),
            keys: z
              .array(
                z.object({
                  t: z
                    .number()
                    .int()
                    .min(0)
                    .describe("ms from the slide's start, on a 10 ms grid"),
                  value: z
                    .union([z.number(), z.string()])
                    .describe("a number, or a hex colour for colour fields"),
                  easing: z
                    .string()
                    .optional()
                    .describe(
                      `shapes the move into this key: ${EASING_NAMES.join(", ")}, or cubic-bezier(a,b,c,d)`,
                    ),
                }),
              )
              .min(1),
          }),
        )
        .describe(
          "keyframed tracks on the slide's one clock; the slide lasts until its last key. Writing tracks replaces the ones on fields you can write; tracks on other fields stay as they are, so leave them out.",
        ),
      loop: z
        .enum(["on", "mirror"])
        .nullable()
        .describe(
          "on: repeat the slide's clock; mirror: play back and forth; null: play once",
        ),
    }),
    check: (node, patch) => {
      const tracks = (patch.tracks ?? []) as Track[];

      for (const [i, track] of tracks.entries()) {
        const problem = trackProblem(node, track);

        if (problem) return `tracks[${i}]: ${problem}`;
      }
    },
    keep: (stored, patch) => {
      if (!patch.tracks) return patch;

      const fixed = ((stored.tracks ?? []) as Track[]).filter(
        (track) => !aiFields(track.type).includes(track.path[0]!),
      );

      return { ...patch, tracks: [...fixed, ...(patch.tracks as Track[])] };
    },
  },
} satisfies ComponentTypeData;
