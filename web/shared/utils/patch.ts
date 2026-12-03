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

export function checkAiPatch(
  node: NodeType,
  component: ComponentType,
  patch: Record<string, unknown>,
): string | null {
  const listed = componentData(component)?.ai?.fields ?? [];
  const unlisted = Object.keys(patch).find((key) => !listed.includes(key));

  if (unlisted) return `${component}.${unlisted} isn't writable`;

  const error = checkPatch(effectiveDefaults(node, component), patch);

  return error && `${component}: ${error}`;
}
