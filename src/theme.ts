import type { Settings } from '../core/model';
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
export function applyColors({ accentColor: accent, backgroundColor: bg }: Settings, dark: boolean) {
  const root = document.documentElement;
  const props: Record<string, string> = {};
  const surface = dark ? '#222c39' : '#ffffff';
  if (bg) {
    props.bg = bg;
    props.sidebar = mix(bg, surface, 0.65);
    props['on-page'] = readable(bg, dark ? '#e1e9f2' : '#243449');
    props['on-page-muted'] = readable(bg, dark ? '#a0afc1' : '#62748a');
  }
  if (accent) {
    props.accent = accent;
    props['on-accent'] = readable(accent);
    props['accent-hover'] = mix(
      accent,
      props['on-accent'] === '#ffffff' ? '#000000' : '#ffffff',
      0.11,
    );
    props['blue-text'] = readable(surface, accent);
    props['accent-bg'] = mix(surface, accent, dark ? 0.19 : 0.12);
    props['panel-color'] = mix('#0b1220', accent, 0.29);
    props['panel-accent'] = readable(props['panel-color'], accent, 4);
  }
  for (const key of [
    'bg',
    'sidebar',
    'on-page',
    'on-page-muted',
    'accent',
    'on-accent',
    'accent-hover',
    'blue-text',
    'accent-bg',
    'panel-color',
    'panel-accent',
  ])
    root.style.setProperty('--' + key, props[key] || '');
  root.toggleAttribute('data-tinted', !!accent);
}
