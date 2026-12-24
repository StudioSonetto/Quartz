export function fitWithin(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxWidth, height: maxHeight };

  const ratio = Math.min(1, maxWidth / width, maxHeight / height);

  return {
    width: Math.round(width * ratio),
    height: Math.round(height * ratio),
  };
}

export function fillWithin(
  natural: { width: number; height: number },
  box: { width: number; height: number },
) {
  if (natural.width <= 0 || natural.height <= 0) return box;

  const ratio = Math.min(
    box.width / natural.width,
    box.height / natural.height,
  );

  return {
    width: Math.max(1, Math.round(natural.width * ratio)),
    height: Math.max(1, Math.round(natural.height * ratio)),
  };
}
