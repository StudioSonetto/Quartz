import { serverSupabaseServiceRole } from "#supabase/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { z } from "zod";
import { db } from "~~/server/db";
import { components, decks, nodes, slides } from "~~/server/db/schema";
import { APP_URI, registerDeckApp } from "./app";
import { linkedRootMode, planTree, type BuildNode } from "./build";
import { loadDeck, loadForEdit, lockAndLoad, ownedDeck } from "./deck";
import { clearChildren, withPeers } from "./derived";
import { outline, planText } from "./deckText";
import {
  aiDeck,
  asEdits,
  editedFields,
  merged,
  planFields,
  type Edit,
} from "./edit";
import { readTree } from "./read";
import {
  carryShared,
  keepShared,
  planWrite,
  slideStates,
  without,
  writeStates,
} from "./shared";
import { planStagger, planStates } from "./states";
import {
  deckScope,
  planNames,
  planVariables,
  variableNames,
  type ConnectorDeck,
} from "./variables";
import {
  buildNode,
  componentPatches,
  creatableSentence,
  enterEntry,
  hoverEntry,
  ms,
  optionalSentence,
  readOnlySentence,
  statePatch,
} from "./schemas";

const functionSentence = [
  `A \`{{ }}\` can also call these functions: ${Object.keys(FUNCTIONS).map(functionUsage).join(", ")}.`,
  "at counts from 1, like slides.index, and starts over past the end; mix takes an amount from 0 to 1.",
  "pick and random choose again each time the slide opens. Every pick on a slide chooses the same position, so lists of equal length match, such as a background and its text colour; each random gets its own whole number.",
  "In what you read, pick shows its first option and random the middle of its range.",
].join(" ");

class Refusal extends Error {}

function refuse(message: string): never {
  throw new Refusal(message);
}

const REASONS: Record<QuartzErrorCode, string> = {
  "no-deck": "No deck with that id in your account",
  "deck-limit":
    "The free plan's deck limit is reached. Delete a deck in Quartz, or upgrade to Pro.",
  "module-locked": "This needs Pro. Upgrade in Quartz to use it.",
  "last-slide": "A deck keeps at least one slide",
  "storage-full":
    "Asset storage is full. Delete assets in Quartz, or upgrade to Pro.",
};

function reasonOf(error: unknown) {
  if (error instanceof Refusal) return error.message;

  const code = errorCode(error);

  if (code) return REASONS[code];

  console.error("mcp tool failed", error);

  return "Something went wrong";
}

const reply = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});

const failure = (error: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: reasonOf(error) }],
});

const deckId = z.string().uuid().describe("a deck id from list_decks");

const NULL_REMOVES =
  "fields you leave out keep their value, and null removes it";

const stateName = z.string().trim().min(1).max(32);

const inTx =
  <A, R>(run: (tx: Tx, args: A) => Promise<R>) =>
  (args: A) =>
    db.transaction((tx) => run(tx, args));

const setsLayout = (edit: Edit) =>
  edit.component === "core.layout" &&
  editedFields(edit).some((field) => field !== "background");

// Unlinks a root's layout first, or one slide's layout would reach every slide.
async function writeFields(
  tx: Tx,
  deckNodes: NodeModel[],
  edits: Edit[],
  write: ComponentRow[],
  cleared: string[],
) {
  const written = new Set(write.map((row) => componentKey(row.node, row.type)));
  const roots = new Set(
    edits
      .filter((edit) => written.has(componentKey(edit.node, edit.component)))
      .filter(setsLayout)
      .map((edit) => edit.node),
  );

  for (const node of deckNodes) {
    if (!roots.has(node.id) || node.path !== ROOT_PATH) continue;
    if (!syncs(node, "core.layout")) continue;

    node.unsynced = [...unsyncedOf(node), "core.layout"];
    await tx
      .update(nodes)
      .set({ unsynced: node.unsynced })
      .where(eq(nodes.id, node.id));
  }

  const peers = await lookupPeers(
    tx,
    write.map((row) => row.node),
  );

  await writeWithPeers(tx, write, peers);

  if (!cleared.length) return;

  const byId = new Map(deckNodes.map((node) => [node.id, node]));
  const stale = withPeers(cleared, byId, peers).flatMap((id) => {
    const node = byId.get(id);

    return node ? [node] : [];
  });

  await clearChildren(tx, stale);
}

async function saveFields(
  tx: Tx,
  loaded: Awaited<ReturnType<typeof loadForEdit>>,
  write: ComponentRow[],
  edits: Edit[] = [],
  cleared: string[] = [],
) {
  if (!write.length) return;

  await writeFields(tx, loaded.nodes, edits, write, cleared);
  await touchDeck(tx, loaded.deck.id);
}

async function lockedTypes(userId: string, types: string[], tx?: Tx) {
  const locked = await lockedTypesIn(userId, types, tx);

  return (type: NodeType) => locked.includes(type);
}

const typesOf = (deckNodes: NodeModel[]) => [
  ...new Set(deckNodes.map((node) => node.type)),
];

const typesIn = (tree: BuildNode[]): string[] =>
  tree.flatMap((item) => [item.type, ...typesIn(item.children ?? [])]);

const slideIndexOf = (deckSlides: { id: string; index: number }[]) =>
  new Map(deckSlides.map((slide) => [slide.id, slide.index]));

function planOrRefuse(
  parent: Parameters<typeof planTree>[0],
  tree: BuildNode[],
  paid: (type: NodeType) => boolean,
  at: string,
  deck: ConnectorDeck,
) {
  const plan = planTree(parent, tree, paid, deck);

  if ("error" in plan) refuse(plan.error.replace(/^slides\[/, `${at}[`));

  return plan as Exclude<typeof plan, { error: string }>;
}

async function readDeck(
  event: H3Event,
  userId: string,
  deck: string,
  only?: number[],
) {
  const bucket = serverSupabaseServiceRole(event).storage.from("assets");
  const [loaded, assets] = await Promise.all([
    loadDeck(userId, deck),
    listFolder(bucket, deck).then(
      (names) => names ?? [],
      () => [],
    ),
  ]);
  const paid = await lockedTypes(userId, typesOf(loaded.nodes));
  const scope = deckScope(loaded);

  return {
    deck,
    title: loaded.deck.title,
    builtins: scope.deckBuiltins,
    slides: readTree(
      loaded.nodes,
      loaded.rows,
      slideIndexOf(loaded.slides),
      scope,
      paid,
    ).filter((slide) => !only || only.includes(slide.slide)),
    assets,
  };
}

export function buildServer(event: H3Event, userId: string) {
  const server = new McpServer({ name: "quartz", version: "1.0.0" });

  const site = getSiteConfig(event).url;
  const atelierUrl = (deck: string) => `${site}/atelier/${deck}`;

  type Run<Shape extends z.ZodRawShape> = (
    args: z.objectOutputType<Shape, z.ZodTypeAny> & { deck?: string },
  ) => Promise<unknown>;

  const guarded = <A>(
    run: (args: A) => Promise<object>,
    onError?: (args: A) => object,
  ) =>
    (async (args: A) => {
      try {
        return await run(args);
      } catch (error) {
        return { ...failure(error), ...onError?.(args) };
      }
    }) as any;

  const tool = <Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: Shape,
    run: Run<Shape>,
  ) =>
    server.registerTool(
      name,
      { description, inputSchema },
      guarded(async (args: Parameters<typeof run>[0]) =>
        reply(await run(args)),
      ),
    );

  // Naming the deck lets the in-chat page show it, even after a refusal.
  const showing = (deck?: string) =>
    deck ? { structuredContent: { deck } } : {};

  const deckTool = <Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: Shape,
    run: Run<Shape>,
  ) =>
    registerAppTool(
      server,
      name,
      { description, inputSchema, _meta: { ui: { resourceUri: APP_URI } } },
      guarded(
        async (args: Parameters<typeof run>[0]) => {
          const value = (await run(args)) as { deck?: string };

          return { ...reply(value), ...showing(args.deck ?? value.deck) };
        },
        (args) => showing(args.deck),
      ),
    );

  const patches = componentPatches();
  const buildNodes = buildNode(patches);
  const optional = optionalSentence();

  const building = [
    "Compose text with layout, never positions: put children in a core.group whose core.layout has mode grid, and set direction, columns, gap, padding, align and justify.",
    "Shapes and media can also be placed exactly: in a free-mode group, set each child's core.transform position and size in slide px. Use this for overlapping or geometric artwork; text can't be positioned, so keep it in grids.",
    "Each slide's root (its single top node) can itself be the layout container, so a lone centred title needs no wrapper group.",
    creatableSentence(),
    optional,
    "Sizes are px on a 1920×1080 slide.",
    "Give a node `enter` to make it arrive, and raise `delay` by 80 to 150 ms per node to stagger a list. Give it `hover` to react to the pointer.",
  ]
    .filter(Boolean)
    .join(" ");

  tool(
    "list_decks",
    "List the user's Quartz decks, newest first. `template: true` marks a template the user made; editing it changes every deck made from it from then on, so confirm with the user first.",
    {},
    () =>
      decksOf(userId, {
        id: decks.id,
        title: decks.title,
        last_modified: decks.last_modified,
        template: decks.is_template,
      }),
  );

  tool(
    "list_templates",
    "List Quartz templates, with the first texts on each slide so you can tell what each is for, and the `variables` each lets you fill with set_variables.",
    {},
    async () => {
      const templates = await db
        .select({ id: decks.id, title: decks.title })
        .from(decks)
        .where(eq(decks.is_template, true))
        .orderBy(asc(decks.title));

      return Promise.all(
        templates.map(async (template) => {
          const rows = await deckRows(template.id);
          const index = slideIndexOf(rows.slides);
          const textNodes = rows.nodes.map((node) => ({
            ...node,
            slide: index.get(node.slides) ?? 0,
          }));

          return {
            ...template,
            variables: variableNames(rows.rows),
            slides: outline(textNodes, rows.rows).map((slide) => ({
              index: slide.slide,
              texts: slide.texts.slice(0, 2).map((text) => text.text),
            })),
          };
        }),
      );
    },
  );

  deckTool(
    "create_deck",
    "Create a deck: a copy of a template, or a blank deck with one empty slide. Returns the deck as read_deck does. Fill the empty slide with add_nodes on its root, and add more with build_slides.",
    {
      template: z
        .string()
        .uuid()
        .optional()
        .describe("a template id from list_templates"),
      title: z.string().min(1).max(200).optional(),
    },
    async ({ template, title }) => {
      const [source] = await Promise.all([
        template && findTemplate(template),
        requireDeckRoom(userId),
      ]);

      if (template && !source) refuse("No template with that id");

      const deck = source
        ? await copyDeck(event, source, userId, title ? { title } : {})
        : await createBlankDeck(userId, title);

      return readDeck(event, userId, deck.id);
    },
  );

  tool(
    "read_deck",
    [
      "Read a deck: its slides as node trees, each node with the fields you may change, any read-only ones, and `canAdd`, the optional components writing to would add, plus `assets`, the only valid core.media src values.",
      readOnlySentence(),
      "A node's `variables` are the values it declares for itself and every node inside it: fill them with set_variables. `bound` lists fields that follow variables, with what they show now; the value in `fields` is hidden while they do.",
      "`states` are poses a node can take, each listing only what differs from `fields`, its Default look; `timeline` says when it moves between them. `enter` is the pose it arrives from and `hover` its look under the pointer. Change all four with set_states.",
      "`builtins` are values any `{{ }}` can use: slides.index is the slide's number, counted from 1, unlike the `slide` in this result and the slide indexes tools take, which count from 0.",
      functionSentence,
      "`shared` marks a node shown on several slides as one thing: changing, adding to or removing it on one slide does so on all of them, except its position, size and camera, which are each slide's own.",
      "A node with `locked` can't be changed; tell the user why.",
    ]
      .filter(Boolean)
      .join(" "),
    {
      deck: deckId,
      slides: z
        .array(z.number().int().min(0))
        .optional()
        .describe("slide indexes to read; default all"),
    },
    ({ deck, slides: only }) => readDeck(event, userId, deck, only),
  );

  tool(
    "build_slides",
    `Add whole slides to a deck. ${building} Each slide may set its root's core.layout, and lists its top-level nodes. Its layout is that slide's own, except the background, which reaches every slide still linked for background, so slides in one call can't each keep a different background. Returns only the new slides, as read_deck does.`,
    {
      deck: deckId,
      at: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("slide index to insert at; default the end"),
      slides: z
        .array(
          z.object({
            layout: patches.shape["core.layout"].optional(),
            nodes: z.array(buildNodes),
          }),
        )
        .min(1),
    },
    async ({ deck, at, slides: wanted }) => {
      const paid = await lockedTypes(
        userId,
        wanted.flatMap((slide) => typesIn(slide.nodes)),
      );
      const added = await db.transaction(async (tx) => {
        const loaded = await lockAndLoad(tx, userId, deck);
        const start = Math.min(
          at ?? loaded.slides.length,
          loaded.slides.length,
        );
        const known = aiDeck(loaded);
        const previous = slideStates(loaded).get(
          loaded.slides[start - 1]?.id ?? "",
        );
        const lockedHere = previous
          ? await lockedTypesIn(
              userId,
              [...previous.nodes, ...previous.components].map((x) => x.type),
              tx,
            )
          : [];
        const rootMode = linkedRootMode(
          loaded.nodes,
          loaded.rows,
          slideIndexOf(loaded.slides),
        );

        const planned = wanted.map((slide, i) => {
          const id = crypto.randomUUID();
          const root = crypto.randomUUID();
          const layout = slide.layout ?? {};
          const layoutError = checkAiPatch("core.group", "core.layout", layout);

          if (layoutError) refuse(`slides[${i}].layout: ${layoutError}`);

          const plan = planOrRefuse(
            {
              path: ROOT_PATH,
              type: "core.group",
              slides: id,
              nextOrder: 0,
              grid: (layout.mode ?? rootMode) === "grid",
            },
            slide.nodes,
            paid,
            `slides[${i}].nodes`,
            known,
          );

          const own = { nodes: plan.nodes, components: plan.rows };
          const { nodes: made, components: rows } = carryShared(
            previous,
            id,
            own as SlideState,
            lockedHere,
          );

          return { id, root, layout, nodes: made, rows };
        });

        await tx
          .update(slides)
          .set({ index: sql`${slides.index} + ${wanted.length}` })
          .where(and(eq(slides.deck, deck), gte(slides.index, start)));

        for (const [i, slide] of planned.entries()) {
          await insertBlankSlide(tx, deck, start + i, slide);
          await adoptFromPeers(tx, (t) => eq(t.slides, slide.id));

          if (slide.nodes.length) await tx.insert(nodes).values(slide.nodes);
          await writeWithPeers(tx, slide.rows, NO_PEERS);

          if (!Object.keys(slide.layout).length) continue;

          const rootNodes = await tx
            .select()
            .from(nodes)
            .where(eq(nodes.id, slide.root));
          const rootRows = (await tx
            .select({
              node: components.node,
              type: components.type,
              data: components.data,
            })
            .from(components)
            .where(eq(components.node, slide.root))) as ComponentRow[];
          const edits = asEdits(slide.root, { "core.layout": slide.layout });
          const { write, skipped, cleared } = planFields(
            rootNodes,
            normaliseComponents(rootNodes, rootRows),
            edits,
          );

          if (skipped.length)
            refuse(`slides[${i}].layout: ${skipped[0]!.reason}`);

          await writeFields(tx, rootNodes, edits, write, cleared);
        }

        await touchDeck(tx, deck);

        return planned.map((_, i) => start + i);
      });

      return readDeck(event, userId, deck, added);
    },
  );

  tool(
    "rename_deck",
    "Rename a deck.",
    { deck: deckId, title: z.string().trim().min(1).max(200) },
    async ({ deck, title }) => {
      await ownedDeck(userId, deck);
      await db
        .update(decks)
        .set({ title, last_modified: new Date() })
        .where(eq(decks.id, deck));

      return { deck, title };
    },
  );

  tool(
    "add_nodes",
    `Add nodes inside an existing node (a slide root or a group). ${building}`,
    {
      deck: deckId,
      parent: z.string().uuid().describe("the node to add into"),
      nodes: z.array(buildNodes).min(1),
    },
    inTx(async (tx, { deck, parent, nodes: wanted }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const paid = await lockedTypes(userId, typesIn(wanted), tx);
      const into =
        loaded.nodes.find((node) => node.id === parent) ??
        refuse("That parent isn't in this deck");

      if (into.locked) refuse("That parent is locked in Quartz");

      const siblings = loaded.nodes.filter(
        (node) =>
          node.slides === into.slides && parentPath(node.path) === into.path,
      );
      const { nodes: created, rows } = planOrRefuse(
        {
          path: into.path,
          type: into.type,
          slides: into.slides,
          nextOrder:
            Math.max(-1, ...siblings.map((node) => node.sort_order)) + 1,
          grid: loaded.rows.some(
            (row) =>
              row.node === into.id &&
              row.type === "core.layout" &&
              row.data.mode === "grid",
          ),
        },
        wanted,
        paid,
        "nodes",
        aiDeck(loaded),
      );

      const before = slideStates(loaded);
      const slide = before.get(into.slides)!;
      const after = keepShared(before, into.slides, {
        nodes: [...slide.nodes, ...created],
        components: [...slide.components, ...rows] as ComponentModel[],
      });

      await writeStates(tx, planWrite(before, after));
      await touchDeck(tx, deck);

      return {
        added: created
          .filter((node) => parentPath(node.path) === into.path)
          .map((node) => node.id),
      };
    }),
  );

  tool(
    "set_fields",
    `Change fields on existing nodes. Only the fields read_deck lists are writable, plus the fields of an optional component, which writing adds. ${optional} Edits that can't be made come back in \`skipped\` with a reason to tell the user; the rest are written. Changing a slide root's layout (other than its background) unlinks that layout from the other slides, so it affects that slide only. The background syncs on its own, so a background change reaches every slide still linked for background. Use \`bind\` to make a field follow a variable declared on that node or a node above it, so changing the variable later changes every field that follows it.`,
    {
      deck: deckId,
      edits: z
        .array(
          z.object({
            node: z.string().uuid(),
            components: patches.optional(),
            bind: z
              .record(z.string())
              .optional()
              .describe(
                'fields that should follow variables, e.g. {"core.shape.fill.value": "{{ accent }}"} or {"core.layout.background.value": "{{ pick(#1A2338, #6B8A95) }}"}; "" unbinds',
              ),
          }),
        )
        .min(1),
    },
    inTx(async (tx, { deck, edits }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const paid = await lockedTypes(userId, typesOf(loaded.nodes), tx);
      const flat = edits.flatMap((edit) =>
        asEdits(edit.node, edit.components, edit.bind),
      );
      const { write, skipped, cleared } = planFields(
        loaded.nodes,
        loaded.rows,
        flat,
        paid,
        aiDeck(loaded),
      );

      await saveFields(tx, loaded, write, flat, cleared);

      return { written: write.length, skipped };
    }),
  );

  tool(
    "set_states",
    [
      "Give nodes states and say when they play. A state is a pose that stores only what differs from the node's Default look, so changing Default later still shows through.",
      "`timeline` moves the node between its poses on the slide's clock, and a pose holds until the next move; sending it replaces the node's whole timeline but leaves its `enter` and its tracks.",
      "For an entrance use `enter`, not a state: it plays once, before any other move, and `stagger` makes several arrive one after another. For a look that lasts while the pointer is over a node use `hover`; a hover handler on core.event replaces it.",
      "Use states for things that move between a few looks, and core.animation tracks only for spins, loops, camera moves and counters. A state hides a track on any field it changes.",
      "To react to a click, add the state here, then a toggleState handler on core.event with set_fields.",
      "An edit with a problem is left out whole and comes back in `skipped` with a reason to tell the user.",
    ].join(" "),
    {
      deck: deckId,
      edits: z
        .array(
          z.object({
            node: z.string().uuid(),
            enter: enterEntry.nullable().optional().describe(NULL_REMOVES),
            hover: hoverEntry.nullable().optional().describe(NULL_REMOVES),
            set: z
              .array(
                z.object({
                  name: stateName,
                  easing: easingSchema.optional(),
                  components: statePatch.optional(),
                  reset: z
                    .array(z.string())
                    .optional()
                    .describe(
                      'fields that should follow Default again, e.g. "core.transform.scale"',
                    ),
                }),
              )
              .optional()
              .describe("states to add or change"),
            remove: z
              .array(stateName)
              .optional()
              .describe("states to delete, with their moves and handlers"),
            timeline: z
              .object({
                start: z
                  .string()
                  .optional()
                  .describe('the pose it begins in; default "Default"'),
                moves: z.array(
                  z.object({
                    state: z.string().describe('a state, or "Default"'),
                    at: z
                      .number()
                      .int()
                      .min(0)
                      .describe("ms the move starts, on a 10 ms grid"),
                    length: z
                      .number()
                      .int()
                      .min(TIME_STEP)
                      .describe("ms the move takes; 400 suits most"),
                    easing: easingSchema
                      .optional()
                      .describe("default the state's easing"),
                  }),
                ),
              })
              .optional(),
          }),
        )
        .default([]),
      stagger: z
        .object({
          nodes: z
            .array(z.string().uuid())
            .min(2)
            .describe("nodes with an `enter`, in the order they arrive"),
          step: ms
            .min(0)
            .describe("ms between one and the next; 80 to 150 suits a list"),
        })
        .optional()
        .describe(
          "spaces entrances out from the first node's delay, after `edits`, pushing later moves back to fit; each slide starts its own count",
        ),
    },
    inTx(async (tx, { deck, edits, stagger }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const paid = await lockedTypes(userId, typesOf(loaded.nodes), tx);
      const states = planStates(
        loaded.nodes,
        loaded.rows,
        edits,
        paid,
        aiDeck(loaded),
      );
      const spaced = stagger
        ? planStagger(
            loaded.nodes,
            merged(loaded.rows, states.write),
            stagger,
            paid,
          )
        : { write: [], skipped: [] };

      await saveFields(tx, loaded, merged(states.write, spaced.write));

      return {
        written: edits.length - states.skipped.length,
        ...(stagger && { staggered: spaced.write.length }),
        skipped: [...states.skipped, ...spaced.skipped],
      };
    }),
  );

  tool(
    "set_text",
    "Replace the text of text boxes, keeping each box's styling. Stay near each box's current length so the layout holds. Boxes that can't be changed come back in `skipped` with a reason to tell the user.",
    {
      deck: deckId,
      edits: z
        .array(z.object({ node: z.string().uuid(), text: z.string() }))
        .min(1),
    },
    inTx(async (tx, { deck, edits }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const { rows } = loaded;
      const text = planText(loaded.nodes, rows, edits, deckScope(loaded));
      const plain = new Map(edits.map((edit) => [edit.node, edit.text]));
      const runs = new Map(
        text.write.map((row) => [row.node, row.data.content]),
      );
      const flat = text.write.map((row) => ({
        node: row.node,
        component: "core.typography" as const,
        patch: { content: plain.get(row.node)! },
      }));
      const fields = planFields(loaded.nodes, rows, flat);
      const write = fields.write.map((row) => ({
        ...row,
        data: { ...row.data, content: runs.get(row.node) },
      }));

      await saveFields(tx, loaded, write, flat, fields.cleared);

      return {
        written: write.length,
        skipped: [...text.skipped, ...fields.skipped],
      };
    }),
  );

  deckTool(
    "set_variables",
    [
      "Change the values of variables that read_deck lists under `variables`, or make new ones by giving a `kind`. `rename` and `remove` run first.",
      "Every field bound to a variable follows it, so this is how to fill a template: set its variables rather than rewriting the bound boxes.",
      "Set a variable on the node that declares it.",
      "Make one on the node whose children should use it, then point fields at it with `bind` in set_fields. Make one when several fields should change together, such as an accent colour.",
      "Linked copies of that node change too, so a variable on a slide root usually reaches every slide.",
      "Values that can't be set come back in `skipped` with a reason to tell the user.",
    ].join(" "),
    {
      deck: deckId,
      edits: z
        .array(
          z.object({
            node: z.string().uuid().describe("the node declaring it"),
            name: z.string().describe("e.g. accent or brand.primary"),
            kind: z
              .enum(VARIABLE_KINDS)
              .optional()
              .describe("needed to make a variable; its kind can't be changed"),
            value: z
              .union([z.string(), z.number()])
              .describe(
                "plain text, a number, a hex colour or a font family, to suit its kind; or an expression in {{ }}, e.g. {{ year + 1 }}",
              ),
          }),
        )
        .default([]),
      rename: z
        .array(
          z.object({
            node: z.string().uuid(),
            name: z.string(),
            to: z.string(),
          }),
        )
        .default([])
        .describe("every field that follows the variable keeps following it"),
      remove: z
        .array(z.object({ node: z.string().uuid(), name: z.string() }))
        .default([])
        .describe(
          "variables to delete; one still in use is skipped, so unbind its fields with set_fields first",
        ),
    },
    inTx(async (tx, { deck, edits, rename, remove }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const paid = await lockedTypes(userId, typesOf(loaded.nodes), tx);
      const names = planNames(loaded, [...rename, ...remove], paid);
      const { rows } = names;
      const values = planVariables(
        loaded.nodes,
        rows,
        edits,
        aiDeck({ ...loaded, rows }),
        paid,
      );
      const skipped = [...names.skipped, ...values.skipped];
      const asked = edits.length + rename.length + remove.length;

      await saveFields(tx, loaded, merged(names.write, values.write));

      return { written: asked - skipped.length, skipped };
    }),
  );

  tool(
    "remove_nodes",
    "Remove nodes and everything inside them. Removing a `shared` node removes it from every slide. A slide root can't be removed; use remove_slides.",
    {
      deck: deckId,
      nodes: z.array(z.string().uuid()).min(1),
    },
    inTx(async (tx, { deck, nodes: ids }) => {
      const loaded = await loadForEdit(tx, userId, deck);
      const byId = new Map(loaded.nodes.map((node) => [node.id, node]));
      const skipped: { node: string; reason: string }[] = [];
      const gone: NodeModel[] = [];

      const refusalFor = (node?: NodeModel) => {
        if (!node) return "not in this deck";
        if (node.path === ROOT_PATH)
          return "a slide root can't be removed; use remove_slides";
        if (node.locked) return "locked in Quartz";
      };

      for (const id of new Set(ids)) {
        const node = byId.get(id);
        const reason = refusalFor(node);

        if (reason) skipped.push({ node: id, reason });
        else gone.push(node!);
      }

      if (gone.length) {
        const before = slideStates(loaded);

        await writeStates(tx, planWrite(before, without(before, gone)));
        await touchDeck(tx, deck);
      }

      return { removed: gone.length, skipped };
    }),
  );

  tool(
    "remove_slides",
    "Remove slides by index. A deck keeps at least one slide.",
    {
      deck: deckId,
      slides: z.array(z.number().int().min(0)).min(1),
    },
    async ({ deck, slides: indexes }) => {
      const loaded = await loadDeck(userId, deck);
      const byIndex = new Map(
        loaded.slides.map((slide) => [slide.index, slide.id]),
      );
      const skipped: { slide: number; reason: string }[] = [];
      let removed = 0;

      for (const index of new Set(indexes)) {
        const id = byIndex.get(index);

        if (!id) {
          skipped.push({ slide: index, reason: "no slide at that index" });
          continue;
        }

        try {
          await deleteSlide(event, deck, id, userId);
          removed++;
        } catch (error) {
          if (errorCode(error) !== "last-slide") throw error;
          skipped.push({
            slide: index,
            reason: REASONS["last-slide"],
          });
        }
      }

      return { removed, skipped };
    },
  );

  deckTool(
    "show_deck",
    "Show the deck to the user: it plays beside the chat, with a link to edit it in Quartz. Call it once after a round of changes, not after each one.",
    { deck: deckId },
    async ({ deck }) => {
      const { title } = await ownedDeck(userId, deck);

      return {
        deck,
        title,
        url: atelierUrl(deck),
      };
    },
  );

  registerDeckApp(server, site);

  registerAppTool(
    server,
    "live_link",
    {
      description: "A one-hour link that plays the deck without signing in.",
      inputSchema: { deck: deckId },
      _meta: { ui: { resourceUri: APP_URI, visibility: ["app"] } },
    },
    guarded(async ({ deck }: { deck: string }) => {
      const { title } = await ownedDeck(userId, deck);
      const pass = signViewPass(deck, useRuntimeConfig(event).viewPassSecret);

      return {
        content: [{ type: "text" as const, text: "Link ready." }],
        structuredContent: {
          live: `${site}/live/${deck}?pass=${encodeURIComponent(pass)}`,
          atelier: atelierUrl(deck),
          title,
        },
      };
    }),
  );

  return server;
}
