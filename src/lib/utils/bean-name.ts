/**
 * 国名を別に大きく出す画面で使う、豆の短い名前。
 * 豆の名前は「国 農園や品種 精製」の順なので、同じ情報をくり返さないよう
 * 先頭の国名を外す。
 */
export function withoutCountry(name: string, country: string): string {
  const prefix = `${country} `;
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

/** さらに末尾の精製も外す。外すと何も残らないときは元のまま返す */
export function withoutProcess(name: string, processes: string[]): string {
  const process = processes.find((label) => name.endsWith(` ${label}`));
  return process ? name.slice(0, -process.length - 1) : name;
}
