import type { SnapLine } from "./snapping";

export const MARGIN_SIDES = ["top", "right", "bottom", "left"] as const;

export type MarginSide = (typeof MARGIN_SIDES)[number];

export interface MarginGuides extends Record<MarginSide, number> {
  show: boolean;
  linked: boolean;
}

export interface MarginLine extends SnapLine {
  side: MarginSide;
}

const DEFAULTS: MarginGuides = {
  show: false,
  linked: true,
  top: 80,
  right: 80,
  bottom: 80,
  left: 80,
};

const sideAxis = (side: MarginSide) =>
  side === "left" || side === "right" ? "x" : "y";

const sideLength = (side: MarginSide, canvas: Size) =>
  sideAxis(side) === "x" ? canvas.width : canvas.height;

export function readMarginGuides(layout?: Record<string, any>): MarginGuides {
  return { ...DEFAULTS, ...layout?.guides };
}

export const maxMargin = (side: MarginSide, canvas: Size) =>
  Math.floor(sideLength(side, canvas) / 2);

export function marginAt(side: MarginSide, pos: number, canvas: Size) {
  return side === "top" || side === "left"
    ? pos
    : sideLength(side, canvas) - pos;
}

export function marginLines(margins: MarginGuides, canvas: Size): MarginLine[] {
  if (!margins.show) return [];

  return MARGIN_SIDES.map((side) => ({
    side,
    axis: sideAxis(side),
    pos: marginAt(side, margins[side], canvas),
  }));
}
