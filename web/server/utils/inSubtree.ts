import { and, eq, sql } from "drizzle-orm";
import { nodes } from "~~/server/db/schema";

export const inSubtree = (slide: string, path: string) =>
  and(eq(nodes.slides, slide), sql`${nodes.path} <@ ${path}::ltree`);

export const belowNode = (slide: string, path: string) =>
  and(inSubtree(slide, path), sql`${nodes.path} <> ${path}::ltree`);
