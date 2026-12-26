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
    Math.floor(area.height / ratio),
  );
  return { width, height: Math.round(width * ratio) };
}
export function dragWidth(style: Style, size: Size, current: Size) {
  const dx = size.width - current.width,
    dy = size.height - current.height;
  return Math.abs(dx) >= Math.abs(dy)
    ? size.width
    : (size.height * original[style].width) / original[style].height;
}
