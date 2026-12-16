type Data = Record<string, any>;

type PoseEdit = {
  type: ComponentType;
  base: Data | undefined;
  names: string[];
  sampled: Data;
  before: Data;
  after: Data;
  whole?: boolean;
};

export const editedFields = (type: ComponentType, before: Data, after: Data) =>
  changedFields(type, stateChanges(type, before, after));

export function splitPoses({
  type,
  base,
  names,
  sampled,
  before,
  after,
  whole,
}: PoseEdit) {
  const edited = editedFields(type, before, after);
  const held = new Set<string>();
  const isHeld = (field: string) => anySets(held, field);

  for (const name of names) {
    const override = overridesFor(base, name, type);
    const fields = changedFields(type, override).filter(
      (field) => !isHeld(field),
    );
    const changed = fields.filter((field) => anySets(edited, field));

    if (changed.length)
      base = withOverride(
        base!,
        name,
        type,
        changed.reduce(
          (data, field) => withFieldOf(data, after, field),
          override!,
        ),
      );

    for (const field of fields) held.add(field);
  }

  const unposed = (data: Data) =>
    [...held].reduce((out, field) => withFieldOf(out, sampled, field), data);

  // Tied to content no pose holds, so Default moves by as much as the pose.
  const moved = (data: Data) =>
    edited.filter(isHeld).reduce((out, field) => {
      const path = field.split(".");
      const [own, from, to] = [sampled, before, after].map((d) => at(d, path));

      return [own, from, to].every((v) => typeof v === "number")
        ? setNested(out, path, own + to - from)
        : out;
    }, data);

  const rest = unposed(after);

  return { base, before: unposed(before), after: whole ? moved(rest) : rest };
}
