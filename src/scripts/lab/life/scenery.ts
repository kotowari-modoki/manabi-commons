// ABOUTME: 森の景色（木・石の置き場所）と、画面に触れたときに動物を放す決まりです。GPU 版と軽量版が同じものを使います。
// ABOUTME: 木や石は景色だけのもので、動物の動きや草の量には関係しません。
import { SIZE } from './model';

export interface Prop { kind: 'pine' | 'broadleaf' | 'rock'; x: number; z: number; size: number; turn: number }

const HALF = SIZE / 2;
function scenery(): Prop[] {
  let a = 77;
  const random = () => {
    a = (a * 48271) % 2147483647;
    return a / 2147483647;
  };
  const props: Prop[] = [];
  while (props.length < 620) {
    const x = (random() - 0.5) * 110, z = (random() - 0.5) * 110, out = Math.max(Math.abs(x), Math.abs(z)) - HALF;
    const wide = Math.hypot(x, z);
    // 森の中は動物が見えるように、まばらにする
    if (out < 1.2 ? random() > 0.085 : random() > 0.72 - wide * 0.004) continue;
    const kind = random() < 0.1 ? 'rock' : random() < 0.55 ? 'pine' : 'broadleaf';
    props.push({ kind, x, z, size: kind === 'rock' ? 0.8 + random() * 1.4 : 1.15 + random() * (out < 0 ? 0.5 : 1.1), turn: random() * 6.28 });
  }
  return props;
}
export const PROPS = scenery();

/** 画面で放した動物の数を、"r5f2" の形で持つ */
export const parseReleased = (text: string) => ({ rabbits: Number(/r(\d+)/.exec(text)?.[1] ?? 0), foxes: Number(/f(\d+)/.exec(text)?.[1] ?? 0) });
export function showReleased(text: string): string {
  const { rabbits, foxes } = parseReleased(text);
  return [rabbits && `ウサギ＋${rabbits}`, foxes && `キツネ＋${foxes}`].filter(Boolean).join('・') || 'なし';
}
