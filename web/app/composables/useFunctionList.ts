const NAMES = Object.keys(FUNCTIONS);

export function useFunctionList(
  input: () => HTMLInputElement | HTMLTextAreaElement | null | undefined,
  kind: () => VariableKind | undefined,
) {
  const before = ref("");

  function track() {
    const box = input();

    before.value = box?.value.slice(0, box.selectionStart ?? undefined) ?? "";
  }

  const word = computed(
    () => before.value.match(/(?<![#\w.])[\w.]*$/)?.[0] ?? "",
  );

  const bare = computed(() => takesBare(kind()) && isLiteral(before.value));

  const inside = computed(
    () =>
      bare.value ||
      before.value.lastIndexOf("{{") > before.value.lastIndexOf("}}"),
  );

  const matches = computed(() =>
    fuzzyFilter(NAMES, word.value, (name) => name),
  );

  function insert(
    name: string,
    start = before.value.length - word.value.length,
    end = input()?.selectionEnd ?? start,
  ) {
    const box = input();

    if (!box) return;

    const usage = functionUsage(name);
    const added = bare.value || (inside.value && start) ? usage : hole(usage);
    const from = start + added.indexOf("(") + 1;

    box.focus();
    box.setRangeText(added, start, end);
    box.setSelectionRange(from, from + FUNCTIONS[name]!.args.length);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    track();
  }

  return { names: NAMES, before, word, inside, matches, track, insert };
}
