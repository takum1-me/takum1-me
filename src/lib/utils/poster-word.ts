/**
 * 国名を絵として大きく組むとき（global.css の .poster-word）の大きさ決め。
 *
 * 国によって文字数が違うので、幅を文字サイズの何倍（em）使うかをビルド時に
 * 出しておき、CSS 側で「欲しい幅 ÷ em」を文字サイズにする。
 */

import { BEARING, KERNING } from "./poster-word-metrics";

/** Outfit 700 の大文字の送り幅（em） */
const ADVANCE: Record<string, number> = {
  A: 0.729,
  B: 0.641,
  C: 0.689,
  D: 0.754,
  E: 0.615,
  F: 0.59,
  G: 0.785,
  H: 0.73,
  I: 0.293,
  J: 0.532,
  K: 0.705,
  L: 0.561,
  M: 0.858,
  N: 0.738,
  O: 0.806,
  P: 0.628,
  Q: 0.819,
  R: 0.652,
  S: 0.583,
  T: 0.639,
  U: 0.702,
  V: 0.713,
  W: 1.002,
  X: 0.715,
  Y: 0.687,
  Z: 0.608,
  " ": 0.19,
};

/** .poster-word の letter-spacing */
const TRACKING = -0.02;

/** 大文字で組んだときの幅（em） */
export function posterWordEm(word: string): number {
  const width = [...word.toUpperCase()].reduce(
    (sum, letter) => sum + (ADVANCE[letter] ?? 0.7) + TRACKING,
    0,
  );
  return Math.round(width * 1000) / 1000;
}

function kerning(letter: string, next: string | undefined): number {
  if (!next) return 0;
  const found = KERNING[letter]
    ?.split(" ")
    .find((entry) => entry.startsWith(next));
  return found ? Number(found.slice(1)) / 1000 : 0;
}

/**
 * 1 行に組んだときの、左端の字の頭から右端の字の終わりまで。
 * 国名を縦に並べて左右の端をそろえるときに使う。
 */
export function posterWordInk(word: string): {
  /** 見えている幅（em） */
  em: number;
  /** 左端の字の前に空いている幅（em） */
  left: number;
} {
  const letters = [...word.toUpperCase()];
  const kerned = letters.reduce(
    (sum, letter, i) => sum + kerning(letter, letters[i + 1]),
    0,
  );
  const left = (BEARING[letters[0] ?? ""]?.[0] ?? 0) / 1000;
  const right = (BEARING[letters.at(-1) ?? ""]?.[1] ?? 0) / 1000;
  const em = posterWordEm(word) - TRACKING + kerned - left - right;
  return { em: Math.round(em * 1000) / 1000, left };
}
