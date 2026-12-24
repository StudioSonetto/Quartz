export function fitWithin(natural: Size, box: Size, most = 1): Size {
  if (natural.width <= 0 || natural.height <= 0) return { ...box };

  const ratio = Math.min(
    most,
    box.width / natural.width,
    box.height / natural.height,
  );

  return {
    width: Math.max(1, Math.round(natural.width * ratio)),
    height: Math.max(1, Math.round(natural.height * ratio)),
  };
}
