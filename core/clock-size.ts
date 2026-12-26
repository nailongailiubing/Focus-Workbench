export type Style = 'digital' | 'dial';
export type Size = { width: number; height: number };
export const original: Record<Style, Size> = {
  dial: { width: 224, height: 260 },
  digital: { width: 222, height: 112 },
};
export function scaleClock(style: Style, requestedWidth: number, area: Size) {
  const ratio = original[style].height / original[style].width;
  const width = Math.min(
    Math.max(172, Math.round(requestedWidth)),
    area.width,
    Math.floor((area.height + 0.499999) / ratio),
  );
  return { width, height: Math.round(width * ratio) };
}
export type Rect = Size & { x: number; y: number };
export const edges = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type Edge = (typeof edges)[number];
export type Resize = { edge: Edge | 'move'; dx: number; dy: number; begin?: boolean };
export type Anchor = { style: Style; bounds: Rect; area: Rect };

// Work in screen DIPs. Never feed rounded window bounds into the next sample.
export function resizeClock({ style, bounds: b, area: a }: Anchor, { edge, dx, dy }: Resize): Rect {
  if (edge === 'move') return { ...b, x: Math.round(b.x + dx), y: Math.round(b.y + dy) };
  const sx = edge.includes('w') ? -1 : edge.includes('e') ? 1 : 0;
  const sy = edge.includes('n') ? -1 : edge.includes('s') ? 1 : 0;
  const k = original[style].height / original[style].width;
  // Project corner movement onto the fixed diagonal. A change of dominant
  // axis, even when dx and dy have opposite signs, cannot introduce a jump.
  const delta = (sx * dx + k * sy * dy) / (sx * sx + k * k * sy * sy);
  const right = b.x + b.width,
    bottom = b.y + b.height;
  const capacity = {
    width: Math.max(b.width, sx < 0 ? right - a.x : a.x + a.width - b.x),
    height: Math.max(b.height, sy < 0 ? bottom - a.y : a.y + a.height - b.y),
  };
  const { width, height } = scaleClock(style, b.width + delta, capacity);
  return { x: sx < 0 ? right - width : b.x, y: sy < 0 ? bottom - height : b.y, width, height };
}
