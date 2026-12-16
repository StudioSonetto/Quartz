const trackKey = (track: Track) => `${track.type}:${track.path.join(".")}`;

// Each key is checked as the edit it stands for.
function trackProblem(node: NodeType, track: Track) {
  if (!aiHolds(node, track.type)) return noComponent(node, track.type);
  if (componentData(track.type)?.unkeyed?.includes(track.path[0]!))
    return `${track.type}.${track.path[0]} isn't animatable`;

  if (track.keys.some((key, i) => i && key.t <= track.keys[i - 1]!.t))
    return "key times must be increasing";

  for (const key of track.keys) {
    if (typeof key.value !== "number" && typeof key.value !== "string")
      return "values must be numbers or colours";

    const edit = checkAiPatch(
      node,
      track.type,
      patchAt(effectiveDefaults(node, track.type), track.path, key.value),
    );

    if (edit) return edit;
    if (typeof key.value === "string" && !/^#[0-9a-fA-F]{6}$/.test(key.value))
      return "string tracks animate hex colours only";
    if (key.t % TIME_STEP)
      return `key times must be on the ${TIME_STEP} ms grid`;
  }
}

export default {
  type: "core.animation",
  optional: true,
  defaultData: () => ({ tracks: [], stateKeys: [], settled: true }),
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
              .describe(
                'the field path, e.g. ["rotation", "y"]; a colour inside a fill or background is ["fill", "value"]',
              ),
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
                  easing: easingSchema.optional(),
                }),
              )
              .describe("[] removes the track"),
          }),
        )
        .describe(
          "keyframed tracks on the slide's one clock; the slide lasts until its last key. A track you send replaces the stored track on the same component and path, and one with no keys removes it; every other track stays. Fields hold the node's finished look, which the editor and thumbnail show. A track only moves a field while the slide plays, so set the field to its final value and end the track there.",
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

      const sent = new Set((patch.tracks as Track[]).map(trackKey));
      const fixed = ((stored.tracks ?? []) as Track[]).filter(
        (track) => !sent.has(trackKey(track)),
      );

      const kept = (patch.tracks as Track[]).filter(
        (track) => track.keys.length,
      );

      return { ...patch, tracks: [...fixed, ...kept] };
    },
  },
} satisfies ComponentTypeData;
