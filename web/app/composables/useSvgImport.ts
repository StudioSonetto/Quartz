type Point2 = { x: number; y: number };
type Size = { width: number; height: number };

export type ImportChoice = "shapes" | "image" | "cancelled";

export type ImportResult = ImportChoice | "empty" | "failed";

export const svgImportPrompt = shallowRef<{
  count: number;
  answer: (choice: ImportChoice) => void;
} | null>(null);

const ask = (count: number) =>
  new Promise<ImportChoice>((resolve) => {
    svgImportPrompt.value = {
      count,
      answer: (choice) => {
        svgImportPrompt.value = null;
        resolve(choice);
      },
    };
  });

export function useSvgImport() {
  const deck = useDeckStore();
  const assets = useAssetsStore();
  const atelier = useAtelierStore();
  const history = useHistoryStore();

  // `stored` names an asset already uploaded, so nothing is uploaded twice.
  async function useAsImage(
    text: string,
    name: string,
    at: Point2,
    size: Size,
    opts: { replace?: string; stored?: string } = {},
  ): Promise<boolean> {
    const deckId = deck.currentSlides?.deck;
    const root = deck.currentTree?.id;

    if (!deckId || !root) return false;

    const fileName = name.endsWith(".svg") ? name : `${name}.svg`;
    const file = new File([text], fileName, {
      type: "image/svg+xml",
    });
    const stored =
      opts.stored ?? (await assets.uploadAssets(deckId, [file])).get(file);

    if (!stored) return false;

    const end = history.begin("Use as image");

    try {
      const media = getNodeType("core.media");
      const id = deck.createNode(media?.label ?? "Media", "core.media", {
        parentId: root,
        position: at,
        seed: true,
      });

      if (!id) return false;

      await media?.asset?.apply(id, stored);

      const placed = deck.getComponent(id, "core.transform");

      if (placed && size.width > 0 && size.height > 0)
        deck.updateComponent(
          withData(placed, {
            position: { ...placed.data.position, ...at },
            size,
          }),
        );

      const old = opts.replace && deck.getNodeAsTree(opts.replace);

      if (old) deck.deleteNodes([old]);

      deck.selectNodes([id]);

      return true;
    } finally {
      end();
    }
  }

  async function importSvg(
    text: string,
    name: string,
    at: Point2 | "centre",
    opts: {
      parentId?: string;
      emptyAsImage?: boolean;
      stored?: string;
    } = {},
  ): Promise<ImportResult> {
    text = withNamespaces(text);

    const doc = parseSvg(text);

    if (!doc) return "failed";

    const plan = svgToPlan(doc, name);
    const size = { ...plan.size };
    const spot =
      at === "centre"
        ? {
            x: Math.round((atelier.canvasSize.width - plan.size.width) / 2),
            y: Math.round((atelier.canvasSize.height - plan.size.height) / 2),
          }
        : {
            x: Math.round(at.x - plan.size.width / 2),
            y: Math.round(at.y - plan.size.height / 2),
          };
    const asImage = async () =>
      (await useAsImage(text, name, spot, size, { stored: opts.stored }))
        ? "image"
        : "cancelled";

    if (!plan.converted) return opts.emptyAsImage ? asImage() : "empty";

    if (plan.converted > IMPORT_PROMPT_AT) {
      const choice = await ask(plan.converted);

      if (choice === "cancelled") return choice;
      if (choice === "image") return asImage();
    }

    const id = deck.importPlan(plan, spot, opts.parentId);

    if (!id) return "failed";

    const action = Object.keys(plan.skipped).length
      ? {
          label: "Use as image",
          run: () =>
            void useAsImage(text, name, spot, size, {
              replace: id,
              stored: opts.stored,
            }),
        }
      : undefined;

    atelier.showNotice(importSummary(plan), action);

    return "shapes";
  }

  return { importSvg };
}
