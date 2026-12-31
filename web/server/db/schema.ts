import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  foreignKey,
  index,
  jsonb,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

const ltree = customType<{ data: string }>({ dataType: () => "ltree" });

export const nodeType = pgEnum("node_type", [
  "core.code",
  "core.group",
  "core.media",
  "core.poll",
  "core.shape",
  "core.text",
  "webgl.canvas",
  "webgl.object",
  "webgl.part",
  "webgl.particles",
]);

export const componentType = pgEnum("component_type", [
  "core.animation",
  "core.base",
  "core.event",
  "core.media",
  "core.layout",
  "core.path",
  "core.poll",
  "core.shape",
  "core.syntax",
  "core.transform",
  "core.transition",
  "core.typography",
  "webgl.camera",
  "webgl.model",
  "webgl.part",
  "webgl.particles",
  "webgl.scene",
  "webgl.shader",
  "webgl.transform",
]);

export const lapidaries = pgTable.withRLS(
  "lapidaries",
  {
    id: uuid("id")
      .default(sql`auth.uid()`)
      .primaryKey(),
    name: text("name"),
    unlocked_modules: text("unlocked_modules")
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (t) => [
    unique("lapidaries_id_key").on(t.id),
    pgPolicy("lapidaries_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.id} = auth.uid()`,
    }),
  ],
);

export const decks = pgTable.withRLS(
  "decks",
  {
    id: uuid("id").defaultRandom().notNull(),
    lapidarist: uuid("lapidarist").notNull(),
    title: text("title").notNull().default("Unnamed Deck"),
    last_modified: timestamp("last_modified", { withTimezone: true })
      .defaultNow()
      .notNull(),
    is_template: boolean("is_template").notNull().default(false),
    is_public: boolean("is_public").notNull().default(false),
    template: uuid("template"),
    module_allowance: jsonb("module_allowance")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
  },
  (t) => [
    primaryKey({ columns: [t.id], name: "slides_pkey" }),
    unique("slides_id_key").on(t.id),
    index("decks_lapidarist_idx").on(t.lapidarist),
    index("decks_is_template_idx").on(t.is_template),
    foreignKey({
      columns: [t.lapidarist],
      foreignColumns: [lapidaries.id],
      name: "decks_lapidarist_fkey",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    foreignKey({
      columns: [t.template],
      foreignColumns: [t.id],
      name: "decks_template_fkey",
    }).onDelete("set null"),
    pgPolicy("decks_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.lapidarist} = auth.uid()`,
    }),
  ],
);

export const discordSessions = pgTable.withRLS(
  "discord_sessions",
  {
    id: text("id").primaryKey(),
    deck: uuid("deck").notNull(),
    presenter: text("presenter").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.deck],
      foreignColumns: [decks.id],
      name: "discord_sessions_deck_fkey",
    }).onDelete("cascade"),
  ],
);

export const votes = pgTable.withRLS(
  "votes",
  {
    deck: uuid("deck").notNull(),
    poll: text("poll").notNull(),
    voter: text("voter").notNull(),
    options: text("options").array().notNull(),
    created_at: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.deck, t.poll, t.voter], name: "votes_pkey" }),
    foreignKey({
      columns: [t.deck],
      foreignColumns: [decks.id],
      name: "votes_deck_fkey",
    }).onDelete("cascade"),
  ],
);

export const slides = pgTable.withRLS(
  "slides",
  {
    id: uuid("id").defaultRandom().notNull(),
    deck: uuid("deck").notNull(),
    index: smallint("index").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id], name: "slides_pkey1" }),
    foreignKey({
      columns: [t.deck],
      foreignColumns: [decks.id],
      name: "slides_deck_fkey",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    index("slides_deck_idx").on(t.deck),
    pgPolicy("slides_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`exists (select 1 from decks d where d.id = ${t.deck} and d.lapidarist = auth.uid())`,
    }),
  ],
);

export const nodes = pgTable.withRLS(
  "nodes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    path: ltree("path").notNull(),
    reference: text("reference"),
    unsynced: text("unsynced").array(),
    locked: boolean("locked").notNull().default(false),
    slides: uuid("slides").notNull(),
    type: nodeType("type").notNull(),
    sort_order: smallint("sort_order").notNull().default(0),
  },
  (t) => [
    foreignKey({
      columns: [t.slides],
      foreignColumns: [slides.id],
      name: "nodes_slides_fkey",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    index("nodes_slides_idx").on(t.slides),
    index("nodes_path_idx").using("gist", t.path),
    uniqueIndex("nodes_one_root")
      .on(t.slides)
      .where(sql`${t.path} = 'root'`),
    pgPolicy("nodes_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`exists (select 1 from slides s join decks d on d.id = s.deck where s.id = ${t.slides} and d.lapidarist = auth.uid())`,
    }),
  ],
);

export const components = pgTable.withRLS(
  "components",
  {
    node: uuid("node").notNull(),
    type: componentType("type").notNull(),
    data: jsonb("data").$type<Record<string, any>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.type, t.node], name: "components_pkey" }),
    foreignKey({
      columns: [t.node],
      foreignColumns: [nodes.id],
      name: "components_node_fkey",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    index("components_node_idx").on(t.node),
    pgPolicy("components_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`exists (select 1 from nodes n join slides s on s.id = n.slides join decks d on d.id = s.deck where n.id = ${t.node} and d.lapidarist = auth.uid())`,
    }),
  ],
);
