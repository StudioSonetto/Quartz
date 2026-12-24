import type { Run } from "~/modules/core/components/typography/types";

const FORMAT_KEYS: Record<string, TextFormat> = {
  "mod+b": "bold",
  "mod+i": "italic",
  "mod+u": "underline",
};

let fresh: string | null = null;

export function editNewText(id: string) {
  fresh = id;
  useAtelierStore().editingNodeId = id;
}

function caretFromPoint(x: number, y: number): Range | null {
  const pos = document.caretPositionFromPoint?.(x, y);

  if (!pos) return null;

  const range = document.createRange();

  range.setStart(pos.offsetNode, pos.offset);
  range.collapse(true);

  return range;
}

function caretAtEnd(el: HTMLElement): Range {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();

  let last: Node | null = null;

  while (walker.nextNode()) last = walker.currentNode;

  if (last) range.setStart(last, (last.nodeValue ?? "").length);
  else range.selectNodeContents(el);

  range.collapse(true);

  return range;
}

function rangeAt(el: HTMLElement, start: number, end: number): Range | null {
  if (start < end) return rangeIn(el, start, end);

  const range = rangeIn(el, Math.max(0, end - 1), end);

  range?.collapse(false);

  return range;
}

function readRuns(el: HTMLElement, runs: Run[]): Run[] {
  const walker = document.createTreeWalker(
    el,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );
  const out: Run[] = [];
  let trailingBr = false;

  for (let cursor = walker.nextNode(); cursor; cursor = walker.nextNode()) {
    const br = cursor.nodeName === "BR";

    if (cursor.nodeType === Node.ELEMENT_NODE && !br) continue;

    const text = br ? "\n" : (cursor.nodeValue ?? "");

    if (!text) continue;

    const owner = cursor.parentElement?.closest("[data-run]");
    const marks = owner
      ? runs[Number(owner.getAttribute("data-run"))]?.marks
      : undefined;

    out.push(marks ? { text, marks: { ...marks } } : { text });
    trailingBr = br;
  }

  if (trailingBr) out.pop();

  return mergeRuns(out);
}

export function useInlineTextEdit(
  node: () => Tree,
  element: () => HTMLElement | null,
) {
  const { getNodeComponent } = useNodeComponents();
  const { updateComponent } = useDeckStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();

  const editing = computed(() => atelier.editingNodeId === node().id);

  const saves = ref(0);

  onScopeDispose(() => {
    if (atelier.editingNodeId === node().id) atelier.editingNodeId = null;
  });

  const typography = () => getNodeComponent(node().id, "core.typography");

  const editable = () => !!typography();

  const bound = () => isBound(typography()?.data, "content");

  function start(event?: MouseEvent, at?: { start: number; end: number }) {
    if (!typography() || bound()) return;

    atelier.editingNodeId = node().id;

    nextTick(() => {
      const el = element();

      if (!el) return;

      el.focus();

      const selection = window.getSelection();
      if (!selection) return;

      let range = event
        ? caretFromPoint(event.clientX, event.clientY)
        : at
          ? rangeAt(el, at.start, at.end)
          : null;

      if (!range || !el.contains(range.startContainer)) range = caretAtEnd(el);
      if (fresh === node().id) range.setStart(el, 0);

      fresh = null;

      selection.removeAllRanges();
      selection.addRange(range);
    });
  }

  function caret() {
    const el = element();
    const range = window.getSelection()?.getRangeAt(0);

    return el && range
      ? offsetOf(el, range.startContainer, range.startOffset)
      : 0;
  }

  function format(name: TextFormat) {
    const { textSelection } = atelier;
    const { id, type } = node();
    const at = caret();
    // Code blocks colour their own text, so only the whole block can change.
    const selection =
      type === "core.text" && textSelection?.nodeId === id
        ? textSelection
        : null;

    history.transact("Format Text", () => {
      save();

      const component = typography();
      const field = name === "bold" ? "weight" : "style";

      if (!component || isBound(component.data, field)) return;

      const { weight } = effectiveDefaults(type, "core.typography");

      updateComponent({
        ...component,
        data: toggleFormat(component.data, name, weight, selection),
      });
    });

    nextTick(() => start(undefined, selection ?? { start: at, end: at }));
  }

  function keydown(event: KeyboardEvent) {
    if (!editing.value) return;

    const name = FORMAT_KEYS[eventToCombo(event)];

    if (name) {
      event.preventDefault();
      if (!event.repeat) format(name);
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();

      if (!document.execCommand("insertLineBreak"))
        document.execCommand("insertText", false, "\n");
    }
  }

  function insert(event: ClipboardEvent | DragEvent) {
    if (!editing.value) return;

    event.preventDefault();

    const source =
      "clipboardData" in event ? event.clipboardData : event.dataTransfer;
    const text = source?.getData("text/plain");

    if (text)
      document.execCommand(
        "insertHTML",
        false,
        text.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
      );
  }

  function save() {
    if (!editing.value) return;

    atelier.editingNodeId = null;
    saves.value++;

    window.getSelection()?.removeAllRanges();

    const component = typography();
    const el = element();

    if (!component || !el) return;

    if (document.activeElement === el)
      nextTick(() => element()?.focus({ preventScroll: true }));

    const runs = readRuns(el, toRuns(component.data.content));

    const content = fromRuns(runs);

    if (!deepEqual(content, component.data.content)) {
      updateComponent({
        ...component,
        data: { ...component.data, content },
      });
    }
  }

  return { editing, saves, editable, start, save, keydown, insert };
}
