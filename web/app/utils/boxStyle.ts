type Offset = { x: number; y: number };

export function visualTransform(transform: {
  offset?: Offset;
  rotation: number;
  scale: number;
}) {
  const { x, y } = transform.offset ?? { x: 0, y: 0 };

  return [
    `translate(${x}px, ${y}px) translate(50%, 50%)`,
    `rotate(${transform.rotation}deg) scale(${transform.scale})`,
    "translate(-50%, -50%)",
  ].join(" ");
}

export function boxStyle(
  transform: {
    scale: number;
    rotation: number;
    position: { x: number; y: number; z: number };
    offset?: Offset;
    opacity?: number;
  },
  scale: number,
): Record<string, string | number> {
  return {
    ...offsetStyle(transform.position),
    zIndex: transform.position.z,
    transform: `scale(${scale}) ${visualTransform(transform)}`,
    opacity: transform.opacity ?? 1,
  };
}

export function offsetStyle(position: { x: number; y: number }) {
  return {
    left: `${(position.x / 1920) * 100}%`,
    top: `${(position.y / 1080) * 100}%`,
  };
}

export function sizeStyle(size: {
  width: number | "auto";
  height: number | "auto";
}) {
  return {
    width: size.width === "auto" ? "max-content" : `${size.width}px`,
    height: size.height === "auto" ? "auto" : `${size.height}px`,
  };
}

type Extent = { width: number; height: number };

export function visualCentre(
  position: Offset,
  offset: Offset,
  size: Extent,
): Offset {
  return {
    x: position.x + offset.x + size.width / 2,
    y: position.y + offset.y + size.height / 2,
  };
}

export function positionAt(
  centre: Offset,
  offset: Offset,
  size: Extent,
): Offset {
  return {
    x: centre.x - offset.x - size.width / 2,
    y: centre.y - offset.y - size.height / 2,
  };
}

export function groupLayerStyle(
  position: Offset,
  offset: Offset,
  opacity: number,
  scale: number,
): Record<string, string | number> {
  return {
    ...offsetStyle(position),
    ...((offset.x || offset.y) && {
      transform: `translate(${offset.x * scale}px, ${offset.y * scale}px)`,
    }),
    ...(opacity < 1 && { opacity }),
  };
}

export function rotatePoint(dx: number, dy: number, degrees: number) {
  if (!degrees) return { x: dx, y: dy };

  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

export function refitPosition(box: {
  position: Offset;
  offset: Offset;
  size: Extent;
  next: Extent;
  shift: Offset;
  scale: number;
  rotation: number;
}): Offset {
  const { position, offset, size, next, shift, scale } = box;
  const centre = visualCentre(position, offset, size);
  const moved = rotatePoint(
    scale * (shift.x + (next.width - size.width) / 2),
    scale * (shift.y + (next.height - size.height) / 2),
    box.rotation,
  );

  return positionAt(
    { x: centre.x + moved.x, y: centre.y + moved.y },
    offset,
    next,
  );
}

export function visualShift(
  offset: Offset,
  size: Extent,
  scale: number,
): Offset {
  return {
    x: offset.x + ((1 - scale) * size.width) / 2,
    y: offset.y + ((1 - scale) * size.height) / 2,
  };
}
