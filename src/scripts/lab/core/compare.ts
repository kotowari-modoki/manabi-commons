// ABOUTME: 二つの記録を比べて、変えた条件と、はかった値の倍率を出します。
// ABOUTME: 二つ以上の条件を同時に変えたときは、どちらの影響か分からないことを伝えます。
import type { Conditions, Control } from './types';

export function changedControls(controls: Control[], a: Conditions, b: Conditions): Control[] {
  return controls.filter((c) => !c.aside && a[c.key] !== b[c.key]);
}

export function describeChange(changed: Control[]): string {
  if (changed.length === 0) return 'AとBは同じ条件です。値の差は、はかるたびに出るばらつきです。';
  const names = changed.map((c) => `「${c.label}」`).join('と');
  return changed.length === 1
    ? `変えたのは${names}だけです。値のちがいを、この条件と結びつけて考えられます。`
    : `${names}の${changed.length}つが変わっています。どの影響かを確かめるには、一つだけ変えて比べましょう。`;
}

/** B が A の何倍か。くらべられないときは空 */
export function ratioText(a: number | null | undefined, b: number | null | undefined): string {
  if (a == null || b == null || !(Math.abs(a) > 1e-9)) return '';
  const ratio = b / a;
  return `約${ratio.toLocaleString('ja-JP', { maximumFractionDigits: Math.abs(ratio) < 10 ? 2 : 0, minimumFractionDigits: Math.abs(ratio) < 10 ? 2 : 0 })}倍`;
}
