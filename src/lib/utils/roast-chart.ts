import {
  computeMetrics,
  series,
  timeSeries,
  valueAt,
  mmss,
  type KlogLog,
} from "./klog";

/**
 * 焙煎ログのグラフを SVG 文字列で組む。
 *
 * ページに直接埋める前提なので、色は `var(--color-*)` で参照する
 * （@theme のトークンがそのまま効く）。チャートライブラリを足さないのは
 * このリポジトリの方針で、豆カードの SVG 生成と同じ組み立て方にしている。
 *
 * 左軸が温度、右軸が RoR。カラーチェンジと 1 ハゼは豆温度の線上に点で示す。
 */

/** 論理サイズ。ページ側で width:100% にして使う */
const WIDTH = 720;
const HEIGHT = 440;
const PAD = { top: 18, right: 52, bottom: 58, left: 46 };
/** 目盛りと凡例のベースライン（プロット下端からの距離） */
const TICK_BASELINE = 20;
const LEGEND_BASELINE = 44;

const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

/**
 * 豆温度の線の上に点を打つイベントと、その表示名。
 * 焙煎終了はグラフの右端そのものなので、点を打たずに省く。
 */
const EVENT_LABELS: Record<string, string> = {
  colour_change: "CC",
  first_crack: "1C",
  second_crack: "2C",
};

/**
 * RoR 軸の範囲を測る帯。
 * 投入直後は本当に 130〜160℃/min まで跳ね、終了後は冷却で大きく負に振れる。
 * 全部を軸に入れると、読みたい「焙煎中に落ちていく RoR」が下端で潰れるので、
 * 立ち上がりが収まる 90 秒以降だけで軸を決めて、それ以前は枠の外へ逃がす。
 */
const ROR_WINDOW_START = 90;
const ROR_WINDOW_END_MARGIN = 10;

/** イベントの点とラベルの間隔 */
const EVENT_LABEL_GAP = 9;

interface Scale {
  min: number;
  max: number;
  /** 値 → 画面座標 */
  to: (v: number) => number;
}

function linear(min: number, max: number, from: number, to: number): Scale {
  const span = max - min || 1;
  return { min, max, to: (v) => from + ((v - min) / span) * (to - from) };
}

/** 目盛りの刻み幅を、だいたい `count` 本になるようキリの良い数から選ぶ */
function niceStep(span: number, count: number): number {
  const raw = span / Math.max(count, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (raw <= mag * m) return mag * m;
  }
  return mag * 10;
}

/**
 * 欠測（NaN）で切りながら polyline を組む。
 * 1 点しかない区間は線にならないので捨てる。
 */
function polyline(
  xs: number[],
  ys: number[] | undefined,
  x: Scale,
  y: Scale,
  attrs: string,
): string {
  if (!ys) return "";
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length > 1)
      out.push(`<polyline points="${run.join(" ")}" ${attrs}/>`);
    run = [];
  };
  for (let i = 0; i < xs.length; i += 1) {
    const vx = xs[i];
    const vy = ys[i];
    if (
      vx === undefined ||
      vy === undefined ||
      Number.isNaN(vx) ||
      Number.isNaN(vy)
    ) {
      flush();
      continue;
    }
    run.push(`${round(x.to(vx))},${round(y.to(vy))}`);
  }
  flush();
  return out.join("");
}

export interface RoastChartOptions {
  /** 凡例を描くか（一覧のサムネイルでは省く） */
  legend?: boolean;
  /** 目盛りとイベント名を描くか（サムネイルでは省く） */
  axes?: boolean;
  /** アクセシビリティ用の説明 */
  label?: string;
}

/** 焙煎ログ 1 件分のグラフ SVG */
export function buildRoastChartSvg(
  log: KlogLog,
  options: RoastChartOptions = {},
): string {
  const { legend = true, axes = true, label = "焙煎ログのグラフ" } = options;

  const time = timeSeries(log);
  const temp = series(log, "temp");
  const meanTemp = series(log, "mean_temp");
  const target = series(log, "profile");
  const ror = series(log, "actual_ROR");
  const metrics = computeMetrics(log);

  // 終了イベントがあればそこまで、無ければ最終行まで
  const endSec = metrics.roastEndSec ?? time[time.length - 1] ?? 0;
  const x = linear(0, Math.max(endSec, 60), PAD.left, PAD.left + PLOT_W);

  const tempMax = Math.max(metrics.peakTemp ?? 0, ...finite(target)) || 240;
  const y = linear(0, Math.ceil(tempMax / 25) * 25, PAD.top + PLOT_H, PAD.top);

  // RoR の軸は焙煎中の帯だけから決める。投入直後のスパイクと、終了後の
  // 冷却で出る大きな負の値をそのまま入れると、肝心の焙煎中がほぼ直線に潰れる。
  const body: number[] = [];
  for (let i = 0; i < time.length; i += 1) {
    const t = time[i];
    const v = ror?.[i];
    if (t === undefined || v === undefined || !Number.isFinite(v)) continue;
    if (t >= ROR_WINDOW_START && t <= endSec - ROR_WINDOW_END_MARGIN)
      body.push(v);
  }
  const r = linear(
    Math.min(Math.floor(Math.min(...body, 0) / 10) * 10, 0),
    Math.max(Math.ceil(Math.max(...body, 10) / 10) * 10, 10),
    PAD.top + PLOT_H,
    PAD.top,
  );

  const out: string[] = [];

  // --- 目盛りとグリッド ---
  if (axes) {
    const tempStep = niceStep(y.max - y.min, 5);
    for (let v = y.min; v <= y.max + 0.001; v += tempStep) {
      const py = round(y.to(v));
      out.push(
        `<line x1="${PAD.left}" y1="${py}" x2="${PAD.left + PLOT_W}" y2="${py}" class="grid"/>`,
        `<text x="${PAD.left - 8}" y="${py + 4}" class="tick tick--y">${v}</text>`,
      );
    }

    // 時間軸は 1 分刻みを基本に、長い焙煎では間引く
    const minuteStep = endSec > 900 ? 120 : 60;
    for (let s = 0; s <= x.max; s += minuteStep) {
      const px = round(x.to(s));
      out.push(
        `<line x1="${px}" y1="${PAD.top}" x2="${px}" y2="${PAD.top + PLOT_H}" class="grid"/>`,
        `<text x="${px}" y="${PAD.top + PLOT_H + TICK_BASELINE}" class="tick tick--x">${mmss(s)}</text>`,
      );
    }

    const rorStep = niceStep(r.max - r.min, 5);
    for (let v = r.min; v <= r.max + 0.001; v += rorStep) {
      out.push(
        `<text x="${PAD.left + PLOT_W + 8}" y="${round(r.to(v)) + 4}" class="tick tick--ror">${round(v)}</text>`,
      );
    }
  }

  // --- 系列 ---
  // 軸の外へ出る区間（RoR のスパイク、終了後の冷却）は枠で切り落とす
  out.push(
    `<g clip-path="url(#roast-plot)">`,
    polyline(time, target, x, y, 'class="line line--target"'),
    polyline(time, ror, x, r, 'class="line line--ror"'),
    polyline(time, meanTemp, x, y, 'class="line line--mean"'),
    polyline(time, temp, x, y, 'class="line line--temp"'),
    `</g>`,
  );

  // --- イベントの点 ---
  // 豆温度の線上に打って、その少し上に名前と時刻を出す
  for (const ev of log.events) {
    if (ev.kind !== "time") continue;
    const name = EVENT_LABELS[ev.name];
    if (!name || ev.value > x.max) continue;
    const at = valueAt(time, temp, ev.value);
    if (at === undefined) continue;

    const cx = round(x.to(ev.value));
    const cy = round(y.to(at));
    out.push(`<circle cx="${cx}" cy="${cy}" r="4" class="event-dot"/>`);
    if (!axes) continue;

    const text = `${name} ${mmss(ev.value)}`;
    const half = textWidth(text, 11) / 2;
    // 枠から出ないよう、端では寄せ方を変える
    let anchor = "middle";
    let tx = cx;
    if (cx - half < PAD.left) {
      anchor = "start";
      tx = PAD.left;
    } else if (cx + half > PAD.left + PLOT_W) {
      anchor = "end";
      tx = PAD.left + PLOT_W;
    }
    // 上に出すと枠から出る位置なら、点の下へ回す
    const above = cy - EVENT_LABEL_GAP - 11 > PAD.top;
    const ty = above ? cy - EVENT_LABEL_GAP : cy + EVENT_LABEL_GAP + 8;
    out.push(
      `<text x="${tx}" y="${round(ty)}" class="event-label" text-anchor="${anchor}">${esc(text)}</text>`,
    );
  }

  // --- 枠と凡例 ---
  out.push(
    `<rect x="${PAD.left}" y="${PAD.top}" width="${PLOT_W}" height="${PLOT_H}" class="frame"/>`,
  );
  if (legend) out.push(legendMarks(target !== undefined));

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" class="roast-chart" role="img" aria-label="${esc(label)}">`,
    style(),
    `<defs><clipPath id="roast-plot"><rect x="${PAD.left}" y="${PAD.top}" width="${PLOT_W}" height="${PLOT_H}"/></clipPath></defs>`,
    out.join(""),
    `</svg>`,
  ].join("");
}

/**
 * 目盛りも枠も無い、線だけのグラフ（トップページの豆のマスの背景）。
 * position: relative; isolation: isolate のマスに端まで敷き、縦横比に合わせて伸び縮みする。
 * 線の太さは変わらない。
 */
export function buildRoastCurveSvg(log: KlogLog, label: string): string {
  const time = timeSeries(log);
  const ror = series(log, "actual_ROR");
  const metrics = computeMetrics(log);
  const endSec = metrics.roastEndSec ?? time[time.length - 1] ?? 0;
  const inRoast = time.filter((t) => t <= endSec).length;
  const xs = time.slice(0, inRoast);

  const x = linear(0, Math.max(endSec, 60), 0, WIDTH);
  // 上の 3 割は豆の名前が載るので、どちらの線もその下に収める
  const y = linear(0, (metrics.peakTemp ?? 240) * 1.45, HEIGHT, 0);
  const settled = (ror ?? []).filter(
    (v, i) => (xs[i] ?? 0) >= ROR_WINDOW_START && Number.isFinite(v),
  );
  const r = linear(0, Math.max(...settled, 10) * 1.45, HEIGHT, 0);
  // 投入直後の跳ねは文字に重なるだけなので描かない
  const settledRor = ror?.map((v, i) =>
    (time[i] ?? 0) >= ROR_WINDOW_START ? v : NaN,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" class="roast-curve" role="img" aria-label="${esc(label)}">`,
    `<style>
.roast-curve { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; }
.roast-curve polyline { fill: none; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.roast-curve__temp { stroke: var(--color-line-strong); stroke-width: 2.5; }
.roast-curve__ror { stroke: var(--color-roast-ror); stroke-width: 1.5; opacity: 0.45; }
/* スマホはマスが低く文字に重なるので、温度の線だけにする */
@media (width <= 48rem) { .roast-curve__ror { display: none; } }
</style>`,
    polyline(xs, settledRor, x, r, 'class="roast-curve__ror"'),
    polyline(xs, series(log, "temp"), x, y, 'class="roast-curve__temp"'),
    `</svg>`,
  ].join("");
}

/**
 * 凡例。系列の色と線種をそのまま小さく再現する。
 * 目標カーブを持たないログ（LINK）では「目標」を出さない。
 */
function legendMarks(hasTarget: boolean): string {
  const items: [string, string][] = [
    ["line--temp", "Bean temp"],
    ["line--mean", "Mean temp"],
    ...(hasTarget ? ([["line--target", "Target"]] as [string, string][]) : []),
    ["line--ror", "RoR ℃/min"],
  ];
  const y = PAD.top + PLOT_H + LEGEND_BASELINE;
  let x = PAD.left;
  return items
    .map(([cls, text]) => {
      const mark = `<line x1="${round(x)}" y1="${y - 4}" x2="${round(x + 16)}" y2="${y - 4}" class="line ${cls}"/>`;
      const labelEl = `<text x="${round(x + 21)}" y="${y}" class="legend">${esc(text)}</text>`;
      x += 21 + textWidth(text, 11) + 20;
      return mark + labelEl;
    })
    .join("");
}

/**
 * 文字の描画幅の概算。canvas が無い環境（ビルド時）でも要るので、
 * 全角は 1em、半角は 0.55em として数えるだけに留める。
 */
// 全角とみなす範囲。リテラルで書くと先頭が U+3000（全角スペース）で
// 見分けが付かないため、コードポイントで明示する。
// U+3000-30FF: 全角スペース・約物・かな / U+3400-9FFF: 漢字 / U+FF00-FF60: 全角英数
const FULL_WIDTH = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uff60]/;

function textWidth(text: string, size: number): number {
  let width = 0;
  for (const ch of text) {
    width += FULL_WIDTH.test(ch) ? size : size * 0.55;
  }
  return width;
}

/**
 * SVG 内のスタイル。色は @theme のトークンを参照するので、
 * ページに埋め込んだときにサイトの配色とずれない。
 */
function style(): string {
  return `<style>
.roast-chart { display: block; width: 100%; height: auto; }
.roast-chart .grid { stroke: var(--color-line); stroke-width: 1; }
.roast-chart .frame { fill: none; stroke: var(--color-line-strong); stroke-width: 1; }
.roast-chart .event-dot { fill: var(--color-surface); stroke: var(--color-accent-strong); stroke-width: 2; }
.roast-chart .line { fill: none; stroke-linejoin: round; stroke-linecap: round; }
.roast-chart .line--temp { stroke: var(--color-accent-strong); stroke-width: 2.5; }
.roast-chart .line--mean { stroke: var(--color-accent); stroke-width: 1.2; }
.roast-chart .line--target { stroke: var(--color-ink-faint); stroke-width: 1.2; stroke-dasharray: 5 4; }
.roast-chart .line--ror { stroke: var(--color-roast-ror); stroke-width: 1.4; }
.roast-chart text { font-family: var(--font-sans); fill: var(--color-ink-faint); }
.roast-chart .tick { font-size: 13px; }
.roast-chart .tick--y { text-anchor: end; }
.roast-chart .tick--x { text-anchor: middle; }
.roast-chart .tick--ror { text-anchor: start; fill: var(--color-roast-ror); }
.roast-chart .event-label { font-size: 13px; font-weight: 600; fill: var(--color-ink); }
.roast-chart .legend { font-size: 13px; fill: var(--color-ink-muted); }
</style>`;
}

/** NaN を落とした値だけ返す（軸の範囲決めに使う） */
function finite(values: number[] | undefined): number[] {
  return (values ?? []).filter((v) => Number.isFinite(v));
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
