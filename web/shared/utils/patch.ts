type Kind = "string" | "number" | "boolean" | "object" | "array" | "null";

function kindOf(value: unknown): Kind {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";

  return typeof value as Kind;
}

const mismatch = (at: string, expected: Kind, got: Kind) =>
  `${at} must be a${expected === "array" || expected === "object" ? "n" : ""} ${expected}, got ${got}`;

export function checkPatch(
  defaults: unknown,
  patch: unknown,
  path = "",
): string | null {
  if (!isPlainObject(patch))
    return path ? `${path} must be an object` : "patch must be an object";

  const freeForm =
    !isPlainObject(defaults) ||
    !Object.keys(defaults).length ||
    (path && Object.hasOwn(defaults, "type"));

  if (freeForm) return null;

  for (const [key, value] of Object.entries(patch)) {
    const at = path ? `${path}.${key}` : key;

    if (!Object.hasOwn(defaults, key)) return `unknown field ${at}`;

    const expected = kindOf(defaults[key]);
    const got = kindOf(value);

    if (expected === "null") continue;
    if (defaults[key] === "auto" && got === "number") continue;
    if (expected !== got) return mismatch(at, expected, got);

    if (expected === "object") {
      const error = checkPatch(defaults[key], value, at);

      if (error) return error;
    }
  }

  return null;
}

// The edit that putting `value` at `path` stands for. A paint turns on.
export function patchAt(
  data: Record<string, any>,
  path: string[],
  value: unknown,
): Record<string, unknown> {
  const [field, ...rest] = path as [string, ...string[]];

  return rest.join(".") === "value" && data[field]?.type
    ? { [field]: { type: "colour", value } }
    : setNested({}, path, value);
}

// Track keys skip the tool's parse, so ranges are checked here.
function schemaProblem(
  component: ComponentType,
  patch: Record<string, unknown>,
) {
  const parsed = componentData(component)
    ?.ai?.schema.deepPartial()
    .safeParse(patch);

  if (!parsed || parsed.success) return undefined;

  const issue = parsed.error.issues[0]!;

  return `${issue.path.join(".")}: ${issue.message}`;
}

export function checkAiPatch(
  node: NodeType,
  component: ComponentType,
  patch: Record<string, unknown>,
  deck?: AiDeck,
): string | null {
  const shape = componentData(component)?.ai?.schema.shape ?? {};
  const listed = aiFields(component, node);
  const unlisted = Object.keys(patch).find((key) => !listed.includes(key));

  const home =
    unlisted &&
    nodeData(node)
      ?.defaultComponents.map(entryType)
      .find(
        (type) => type !== component && aiFields(type, node).includes(unlisted),
      );

  if (home) return `${component}: ${unlisted} is on ${home}`;

  if (unlisted)
    return `${component}.${unlisted} isn't writable${Object.hasOwn(shape, unlisted) ? ` on ${node}` : ""}`;

  const defaults = effectiveDefaults(node, component);
  const shaped = Object.fromEntries(
    Object.entries(patch).filter(([key]) => isPlainObject(defaults[key])),
  );
  const error =
    checkPatch(defaults, shaped) ??
    schemaProblem(component, patch) ??
    componentData(component)?.ai?.check?.(node, patch, deck);

  return error ? `${component}: ${error}` : null;
}

export function aiMerge(
  component: ComponentType,
  data: Record<string, any>,
  patch: Record<string, unknown>,
) {
  const keep = componentData(component)?.ai?.keep;

  return deepMerge(data, keep ? keep(data, patch) : patch);
}
