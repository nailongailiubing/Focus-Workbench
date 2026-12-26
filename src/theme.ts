const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
function luminance(hex: string) {
  return rgb(hex).reduce((sum, v, i) => {
    const s = v / 255;
    return (
      sum + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}
function mix(a: string, b: string, f: number) {
  const end = rgb(b);
  return (
    '#' +
    rgb(a)
      .map((v, i) =>
        Math.round(v + (end[i] - v) * f)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
export function readable(bg: string, desired?: string, min = 4.5) {
  const base = luminance(bg);
  const ink = base > 0.179 ? '#000000' : '#ffffff';
  if (!desired) return ink;
  for (let i = 0; i < 20; i++) {
    const trial = mix(desired, ink, i / 20),
      c = luminance(trial);
    if ((Math.max(c, base) + 0.05) / (Math.min(c, base) + 0.05) >= min) return trial;
  }
  return ink;
}
