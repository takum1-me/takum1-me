import { toArray, type Bean } from "../microcms/beans-list";
import { roastLabel } from "../../data/bean-meta";
import {
  flavorColors,
  joinColorSlot,
  splitFlavorColors,
  splitFlavorNotes,
  type FlavorColor,
} from "./flavor-color";

/** 焙煎度ごとのノートを入れる microCMS のフィールド。浅い順に並べて、この順で表示する */
const ROAST_NOTE_FIELDS = [
  { id: "light", field: "flavorNoteLight" },
  { id: "medium", field: "flavorNoteMedium" },
  { id: "mediumDark", field: "flavorNoteMediumDark" },
  { id: "dark", field: "flavorNoteDark" },
] as const;

/** 焙煎度 1 つぶんの味 */
export interface BeanRoast {
  /** 焙煎度の表示名。焙煎度が未入力の豆では undefined */
  label?: string;
  notes: FlavorColor[];
}

/**
 * 豆の味を焙煎度ごとに分ける。1 件の豆を複数の焙煎度で焼いているとき用。
 *
 * - flavorNoteLight などに書いてある焙煎度だけを、浅い順に返す（空欄の焙煎度は出さない）
 * - これまでの flavorNote は roastLevel で選んだ焙煎度のノートとして扱う
 * - 焙煎度ごとのノートが 1 つも無い豆は、roastLevel と flavorNote をそのまま 1 件で返す
 */
export function beanRoasts(bean: Bean): BeanRoast[] {
  const levels = toArray(bean.roastLevel);
  const base = flavorColors(bean.flavorNote, bean.flavorColors);

  if (!ROAST_NOTE_FIELDS.some(({ field }) => bean[field]?.trim())) {
    return [
      { label: levels.map(roastLabel).join(" / ") || undefined, notes: base },
    ];
  }

  const colors = colorsByNote(bean);
  return ROAST_NOTE_FIELDS.flatMap(({ id, field }) => {
    const own = bean[field]?.trim();
    if (own) {
      // 色の指定は flavorNote と同じ語があれば引き継ぎ、無ければ自動で決める
      const override = splitFlavorNotes(own)
        .map((note) => colors.get(note.toLowerCase()) ?? "")
        .join(",");
      return [{ label: roastLabel(id), notes: flavorColors(own, override) }];
    }
    if (levels.includes(id)) return [{ label: roastLabel(id), notes: base }];
    return [];
  });
}

/**
 * すべての焙煎度の味を 1 本にまとめる。どの焙煎度の味も前のほうに出るよう、
 * 各焙煎度の 1 語目、2 語目…の順に取り、重なる語は 1 度だけ残す。
 */
export function mergeRoastNotes(roasts: BeanRoast[]): FlavorColor[] {
  const merged = new Map<string, FlavorColor>();
  const longest = Math.max(0, ...roasts.map((r) => r.notes.length));
  for (let i = 0; i < longest; i += 1) {
    for (const { notes } of roasts) {
      const note = notes[i];
      const key = note?.label.toLowerCase();
      if (note && key && !merged.has(key)) merged.set(key, note);
    }
  }
  return [...merged.values()];
}

/** flavorNote の語 → flavorColors で指定した色 */
function colorsByNote(bean: Bean): Map<string, string> {
  const slots = splitFlavorColors(bean.flavorColors);
  const colors = new Map<string, string>();
  splitFlavorNotes(bean.flavorNote).forEach((note, i) => {
    const slot = slots[i];
    if (slot) colors.set(note.toLowerCase(), joinColorSlot(slot));
  });
  return colors;
}
