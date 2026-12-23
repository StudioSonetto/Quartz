import { clamp } from "@vueuse/core";

const GAP = 8;

function moveTo(popover: HTMLElement, left: number, top: number) {
  const maxLeft = Math.max(GAP, innerWidth - popover.offsetWidth - GAP);
  const maxTop = Math.max(GAP, innerHeight - popover.offsetHeight - GAP);

  popover.style.left = `${clamp(left, GAP, maxLeft)}px`;
  popover.style.top = `${clamp(top, GAP, maxTop)}px`;
}

export function placeAbove(popover: HTMLElement, anchor: Element) {
  const { top, bottom, left, width } = anchor.getBoundingClientRect();
  const above = top - popover.offsetHeight - GAP;

  moveTo(
    popover,
    left + (width - popover.offsetWidth) / 2,
    above < GAP ? bottom + GAP : above,
  );
}

export function placeBelow(popover: HTMLElement, anchor: Element) {
  const { top, bottom, left, width } = anchor.getBoundingClientRect();

  popover.style.minWidth = `${width}px`;

  const below = bottom + GAP / 2;
  const fits = below + popover.offsetHeight <= innerHeight - GAP;

  moveTo(popover, left, fits ? below : top - popover.offsetHeight - GAP / 2);
}

export function placeBeside(
  popover: HTMLElement,
  anchor: Element,
  panel: Element,
) {
  moveTo(
    popover,
    panel.getBoundingClientRect().right + GAP,
    anchor.getBoundingClientRect().top,
  );
}
