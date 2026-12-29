/**
 * 豆の味の色を、文字を載せられるベタの面にするための色決め。
 *
 * microCMS の flavorColors にはどんな色も入りうるので、文字を墨にするか
 * 生成りにするかを豆ごとに選び、読める明るさ（コントラスト比 4.5 以上）まで
 * 面の色のほうを寄せる。元の色からの動きが小さいほうを選ぶ。
 */
import { normalizeHex, type FlavorColor } from "./flavor-color";

type Rgb = [number, number, number];

export interface FlavorField {
  /** 左から順に並べる面の色。味の名前と同じ順 */
  colors: string[];
  /** 面に載せる文字の色 */
  ink: string;
}

const DARK_INK = "#1a1916";
const LIGHT_INK = "#f1ead9";
const MIN_CONTRAST = 4.5;

function toRgb(hex: string): Rgb {
  const h = normalizeHex(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

/** ink が読めるところまで、色を白か黒へ少しずつ寄せる */
function fit(color: Rgb, ink: Rgb, target: 0 | 255) {
  let steps = 0;
  let out = color;
  while (contrast(out, ink) < MIN_CONTRAST && steps < 60) {
    out = out.map((v) => v + (target - v) * 0.05) as Rgb;
    steps += 1;
  }
  return { out, steps };
}

/** 味の色が無い豆は null（面を敷かない） */
export function flavorField(notes: FlavorColor[], max = 3): FlavorField | null {
  const colors = notes
    .filter((note) => note.kind === "flavor")
    .slice(0, max)
    .map((note) => toRgb(note.color));
  if (colors.length === 0) return null;

  const candidates = [
    { ink: DARK_INK, target: 255 as const },
    { ink: LIGHT_INK, target: 0 as const },
  ].map(({ ink, target }) => {
    const fitted = colors.map((color) => fit(color, toRgb(ink), target));
    return {
      ink,
      colors: fitted.map(({ out }) => toHex(out)),
      moved: fitted.reduce((sum, { steps }) => sum + steps, 0),
    };
  });
  const best = candidates.reduce((a, b) => (b.moved < a.moved ? b : a));
  return { colors: best.colors, ink: best.ink };
}
