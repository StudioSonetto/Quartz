/// <reference lib="dom" />

import type { Component } from "vue";
import type { AnyZodObject } from "zod";

import type { components, decks, nodes, slides } from "~~/server/db/schema";

export type DeckModel = typeof decks.$inferSelect;
export type SlidesModel = typeof slides.$inferSelect;
export type NodeModel = typeof nodes.$inferSelect;
export type ComponentModel = typeof components.$inferSelect;

export type NodeType = NodeModel["type"];
export type ComponentType = ComponentModel["type"];

export interface SlideState {
  nodes: NodeModel[];
  components: ComponentModel[];
}

export type AssetKind = "image" | "video" | "font" | "model" | "shader";

export interface Tree extends NodeModel {
  type: NodeType;
  children: Tree[];
  parent?: Tree;
}

export const isEmptyTree = (tree: Tree) => {
  return (
    tree.slides === EMPTY_TREE.slides &&
    tree.name === EMPTY_TREE.name &&
    tree.path === EMPTY_TREE.path &&
    tree.type === EMPTY_TREE.type &&
    tree.reference === EMPTY_TREE.reference &&
    tree.children.length === EMPTY_TREE.children.length
  );
};

export const EMPTY_TREE: Tree = {
  id: "",
  slides: "",
  name: "",
  path: "",
  type: "core.group",
  reference: "",
  unsynced: null,
  locked: false,
  sort_order: 0,
  children: [],
};

export type AtelierTab = "editor" | "assets" | "exports";

export type SaveStatus = "idle" | "saving" | "saved" | "error" | "offline";

export interface RenderSpan {
  text: string;
  style?: Record<string, string | number>;
}

export type FillRule = "nonzero" | "evenodd";

export interface RenderResult {
  content?: string | RenderSpan[];
  style?: Record<string, string | number>;
  component?: Component;
  inner?: { component: Component; props?: Record<string, unknown> };
}

export interface RenderContext {
  findComponent: (
    node: Tree,
    type: ComponentType,
  ) => ComponentModel | undefined;
  data: (node: Tree, type: ComponentType) => any;
  optional: (node: Tree, type: ComponentType) => any | undefined;
  scale: number;
  presenting: boolean;
  module: <T>(moduleId: string) => T;
  assetUrl: (name: string) => string | undefined;
}

export interface NodeRenderer {
  element: string;
  render: (node: Tree, ctx: RenderContext) => RenderResult;
}

export interface ComponentTypeData {
  type: ComponentType;
  paid?: true;
  // A node's box is fitted to it.
  fitsBox?: true;
  defaultData: () => Record<string, any>;
  optional?: boolean;
  only?: NodeType[];
  // Fields auto-key never animates.
  unkeyed?: string[];
  kinds?: string[];
  units?: Record<string, string>;
  clock?: (
    data: Record<string, any>,
  ) => { end: number; loops: boolean } | undefined;
  // The fields Claude may write.
  ai?: {
    schema: AnyZodObject;
    // Narrows the schema's fields for a node type; default: all of them.
    fields?: (node: NodeType) => string[];
    // Stored fields Claude sees but can't write, each with its meaning.
    readOnly?: Record<string, string>;
    check?: (
      node: NodeType,
      patch: Record<string, unknown>,
      deck?: AiDeck,
    ) => string | undefined;
    // Stored data a Claude write keeps.
    keep?: (
      stored: Record<string, any>,
      patch: Record<string, unknown>,
    ) => Record<string, unknown>;
  };
  fonts?: (data: Record<string, any>) => (string | undefined)[];
  // Fields that sync on their own channel, `<type>.<field>`.
  syncFields?: string[];
  // Sync fields only a slide root has.
  rootFields?: string[];
}

export interface AiDeck {
  fonts: ReadonlySet<string>;
}

export interface ComponentTypeDef extends ComponentTypeData {
  icon: string;
  inspector: Component;
  order?: number;
}

export type DefaultComponent =
  | ComponentType
  | { type: ComponentType; data: Record<string, any> };

export interface AssetDropDef {
  kind: AssetKind | AssetKind[];
  apply: (nodeId: string, name: string) => void | Promise<void>;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface HandleGesture<M = (dx: number, dy: number) => void> {
  move: M;
  end?: () => void;
  readout?: () => string | null;
}

export interface HandleDef {
  resize?: (
    node: Tree,
    direction: { x: number; y: number },
    box: Rect,
  ) => HandleGesture | undefined;
  rotate?: (node: Tree) => HandleGesture<(degrees: number) => void> | undefined;
  scaleContents?: (
    node: Tree,
  ) => HandleGesture<(sx: number, sy: number) => void> | undefined;
}

export interface DragGesture extends HandleGesture {
  node: string;
}

export interface NavigateGesture {
  orbit: (dx: number, dy: number) => void;
  pan: (dx: number, dy: number) => void;
  zoom: (delta: number) => void;
}

export interface NodeTypeData {
  type: NodeType;
  label: string;
  paid?: true;
  accepts: NodeType[];
  parents?: NodeType[];
  defaultComponents: DefaultComponent[];
  creatable?: boolean;
  sizing?: "free" | "fixed" | "derived";
  // Claude may create this type.
  ai?: { describe: string };
  // A server write to this field clears the children.
  childrenFrom?: { component: ComponentType; field: string };
  createdWith?: Partial<Record<ComponentType, Record<string, unknown>>>;
}

export interface NodeTypeDef extends NodeTypeData {
  icon: string;
  renderer: NodeRenderer;
  onMount?: (nodeId: string) => void;
  onCreate?: (
    nodeId: string,
    drawn?: { width: number; height: number },
  ) => void | Promise<void>;
  onDelete?: (nodeId: string) => void;
  pick?: (node: Tree, event: MouseEvent) => Tree | undefined;
  drag?: (node: Tree, event: PointerEvent) => DragGesture | undefined;
  navigate?: (node: Tree) => NavigateGesture | undefined;
  snapshot?: (nodeId: string) => (() => void) | void;
  ready?: (nodeId: string) => Promise<void> | void;
  handles?: HandleDef;
  hitTest?: "element" | "contents";
  // Linked copies on different slides share one running instance.
  live?: true;
  // The look on screen where it differs from the node's data.
  shown?: (node: Tree) => Partial<Record<ComponentType, any>> | undefined;
  asset?: AssetDropDef;
  editing?: (node: Tree) => boolean;
}

export type CommandMenu = "node" | "canvas" | "selection";

export interface Command {
  id: string;
  keys?: readonly string[];
  title: string;
  category: string;
  paid?: true;
  icon?: string;
  danger?: boolean;
  menu?: Partial<Record<CommandMenu, number>>;
  submenu?: string;
  when?: (ctx: CommandContext) => boolean;
  native?: boolean;
  fallback?: boolean;
  tool?: string;
  palette?: false;
  run: (ctx: CommandContext) => void | Promise<void>;
  undoable?: boolean;
}

export type AtelierFocus =
  | "canvas"
  | "hierarchy"
  | "inspector"
  | "properties"
  | null;

export interface CommandContext {
  deck: any;
  atelier: any;
  history: any;
  soleSelected: Tree | null;
  selectedNodes: Tree[];
  unlockedNodes: Tree[];
  alignableNodes: Tree[];
  selectedNodeIds: string[];
  activeTab: AtelierTab;
  focus: AtelierFocus;
  deckId: string | null;
}

export interface CheckedShader {
  program?: { vertex: string; fragment: string };
  error?: string;
  offReason?: string;
  stopped?: true;
}

export interface ShaderPreview {
  check: (
    source: string,
    gl: WebGL2RenderingContext,
  ) => CheckedShader | undefined;
  stop: (source: string) => void;
  runAgain: (source: string) => void;
}

export interface ModuleDefinition {
  id: string;
  nodeTypes: NodeTypeDef[];
  componentTypes: ComponentTypeDef[];
  commands?: Command[];
  api?: unknown;
  shaderPreview?: ShaderPreview;
}

export interface ContextMenuItem {
  id?: string;
  label: string;
  action?: () => void;
  children?: ContextMenuItem[];
  icon?: string;
  shortcut?: string;
  danger?: boolean;
}

export interface ContextMenuEvent extends CustomEvent {
  detail: {
    event: MouseEvent;
    menuItems: ContextMenuItem[];
  };
}

export interface TrackKey {
  t: number;
  value: number | string;
  easing?: string;
}

export interface Track {
  type: ComponentType;
  path: string[];
  keys: TrackKey[];
}
