export const moduleOf = (type: string) => type.split(".")[0]!;

export const isPaid = (type: string) =>
  !!(
    nodeData(type as NodeType)?.paid ??
    componentData(type as ComponentType)?.paid
  );

const isNodeType = (type: string) => !!nodeData(type as NodeType);

export const paidNodeTypes = () =>
  allNodeData()
    .filter((n) => n.paid)
    .map((n) => n.type);

// A type that is also a node counts once, as the node.
export const paidComponentTypes = () =>
  allComponentData()
    .filter((c) => c.paid && !isNodeType(c.type))
    .map((c) => c.type);

export const paidCounts = (nodeTypes: string[], componentTypes: string[]) => {
  const counts: Record<string, number> = {};
  const types = [
    ...nodeTypes,
    ...componentTypes.filter((type) => !isNodeType(type)),
  ];

  for (const type of types)
    if (isPaid(type)) counts[type] = (counts[type] ?? 0) + 1;

  return counts;
};

export const paidTypes = () => [...paidNodeTypes(), ...paidComponentTypes()];

type Counts = Record<string, number>;

const allowed = (allowance: Counts, type: string) =>
  allowance[type] ?? allowance[moduleOf(type)] ?? 0;

export const overAllowance = (
  before: Counts,
  after: Counts,
  allowance: Counts,
) =>
  Object.entries(after).some(
    ([type, count]) =>
      count > Math.max(before[type] ?? 0, allowed(allowance, type)),
  );

// Undo and cut-paste can bring back what an earlier save removed.
export const keptAllowance = (
  before: Counts,
  after: Counts,
  allowance: Counts,
): Counts | undefined => {
  const removed = Object.entries(before).filter(
    ([type, count]) => count > (after[type] ?? 0),
  );

  if (!removed.length) return undefined;

  return {
    ...allowance,
    ...Object.fromEntries(
      removed.map(([type, count]) => [
        type,
        Math.max(count, allowed(allowance, type)),
      ]),
    ),
  };
};

export const modulesFromBenefits = (
  benefits: { benefitMetadata: Record<string, unknown> }[],
) => [
  ...new Set(
    benefits
      .map((b) => b.benefitMetadata.module)
      .filter((m): m is string => typeof m === "string"),
  ),
];
