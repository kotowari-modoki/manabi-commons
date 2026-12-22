// ABOUTME: Words for the thinking steps shared by the Day 3 simulators: a guess before the run, and the chain of causes after it.
// ABOUTME: Also fills both parts on the page. The guess is never scored.

export interface GuideStep { key: string; name: string; /** What this step does to the next one. */ next?: string }
export interface GuideMap { chains: GuideStep[][]; back?: string; question: string }

export const GUIDE_MAPS = {
  juice: {
    chains: [[
      { key: 'price', name: 'ねだん', next: '高くすると へる' },
      { key: 'demand', name: '買いたい人', next: '仕入れより少ないと 残る' },
      { key: 'leftover', name: '売れ残り', next: 'ふえると ふえる' },
      { key: 'waste', name: '売れ残りにかかった材料費', next: 'ふえると へる' },
      { key: 'profit', name: '利益' },
    ]],
    question: 'ねだんを上げると、1杯のもうけはふえるけれど、買いたい人はへるね。どちらも考えると、いくらがよさそうかな？',
  },
  'eco-power': {
    chains: [[
      { key: 'generated', name: 'パネルと風車がつくった電気', next: 'まず家で使い、残りをためる' },
      { key: 'stored', name: '電池の残り', next: '足りない時間に出す' },
      { key: 'used', name: '家で使えた電気', next: '必要な分にとどかないと' },
      { key: 'unmet', name: '足りない電気' },
    ]],
    question: '「見たい時間」を動かそう。昼につくった電気は、どの時間の明かりになったかな？',
  },
  ecosystem: {
    chains: [[
      { key: 'grass', name: '草', next: 'たくさんあると ふえる' },
      { key: 'rabbits', name: 'ウサギ', next: 'たくさんいると ふえる' },
      { key: 'foxes', name: 'キツネ' },
    ]],
    back: 'キツネがふえると、ウサギはへる。ウサギがへると、草はのこりやすい。だから、はじめの草にもどって、ぐるぐるつながるよ。',
    question: '「見たいターン」を1つずつ動かそう。1つがふえたあと、次の生き物がふえるまでに、何ターンかかるかな？',
  },
  garden: {
    chains: [[
      { key: 'height', name: 'たて', next: '長くすると、同じだけ短くなる' },
      { key: 'width', name: '横', next: 'たて×横' },
      { key: 'area', name: '面積' },
    ]],
    question: 'たてと横の長さのちがいが小さくなると、面積はどう変わっているかな？',
  },
  lever: {
    chains: [[
      { key: 'plan', name: '右のおもりの数×目もり', next: '計算すると' },
      { key: 'right', name: '右のはたらき', next: '左の 3×2＝6 とくらべる' },
      { key: 'down', name: 'ぼうの向き' },
    ]],
    question: 'おもりを1こへらしたら、目もりをどう変えると同じはたらきになるかな？',
  },
  'town-systems': {
    chains: [[
      { key: 'savers', name: '水を大切に使う家', next: 'ふえると へる' },
      { key: 'used', name: '使いたい水', next: '送れる水をこえると' },
      { key: 'short', name: '足りない水' },
    ], [
      { key: 'sorters', name: '分別する家', next: 'ふえると へる' },
      { key: 'burned', name: '燃やすごみ', next: 'へると うまるのがおそくなる' },
      { key: 'years', name: 'うめ立て地が使える年数' },
    ]],
    question: '1けんだけ変えたときと、7けん変えたときで、まち全体の数はどれくらいちがうかな？',
  },
} satisfies Record<string, GuideMap>;

export const GUESSES = {
  'eco-power': {
    question: '電気が最初に足りなくなるのは？',
    choices: { 0: '朝', 1: '昼', 2: '夕方', 3: '夜', none: '1日じゅう足りる' },
  },
  ecosystem: {
    question: '20ターンのあいだに、最初に0になるのは？',
    choices: { grass: '草', rabbits: 'ウサギ', foxes: 'キツネ', none: '3種類とも残る' },
  },
  garden: {
    question: 'くらべる形より、面積はどうなる？',
    choices: { wider: '広くなる', same: '同じ', narrower: 'せまくなる' },
  },
  lever: {
    question: '手をはなすと、ぼうはどうなる？',
    choices: { left: '左が下がる', level: '水平につり合う', right: '右が下がる' },
  },
  'town-systems': {
    question: 'この計画だと、まちはどうなる？',
    choices: { water: '水が足りない', landfill: '水は足りるが、うめ立て地は15年もたない', fine: '水も足りて、うめ立て地も15年もつ' },
  },
} satisfies Record<string, { question: string; choices: Record<string, string> }>;

export type GuessLab = keyof typeof GUESSES;

export const townGuess = (run: { water: { short: number }; waste: { landfillYears: number } }, goalYears: number) =>
  run.water.short > 0 ? 'water' : run.waste.landfillYears < goalYears ? 'landfill' : 'fine';

export const gardenGuess = (area: number, before: number) => (area > before ? 'wider' : area < before ? 'narrower' : 'same');

export const signed = (n: number) => (n > 0 ? `＋${n}` : n < 0 ? `−${-n}` : '±0');

/** Shows the chain of causes with this run's numbers, or hides it while its numbers are out of date. */
export function showMap(root: ParentNode, values: Record<string, string> | null) {
  const map = root.querySelector<HTMLElement>('[data-guide-map]');
  if (!map) return;
  map.hidden = !values;
  if (!values) return;
  map.querySelectorAll<HTMLElement>('[data-guide-value]').forEach(el => {
    el.textContent = values[el.dataset.guideValue!] ?? '';
  });
}

export function comparison(guess: string, actual: string, hit: boolean, where = '「つながり」'): HTMLElement[] {
  const cell = (title: string, text: string) => {
    const box = document.createElement('div'), head = document.createElement('span'), body = document.createElement('strong');
    box.className = 'az-predict-cell';
    head.textContent = title;
    body.textContent = text;
    box.append(head, body);
    return box;
  };
  const verdict = document.createElement('p');
  verdict.className = 'az-predict-verdict';
  verdict.textContent = hit ? `○ 予想どおり！ どうしてそうなったか、下の${where}を見て説明してみよう。`
    : `△ 予想とちがったね。どうしてちがったのか、下の${where}を見て考えよう。`;
  return [cell('あなたの予想', guess), cell('実験の結果', actual), verdict];
}

/** Wires the guess buttons. The returned function compares the guess with what happened. */
export function initGuess(root: HTMLElement, lab: GuessLab) {
  const choices: Record<string, string> = GUESSES[lab].choices;
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-guess]'));
  const box = root.querySelector<HTMLElement>('[data-guess-result]')!;
  let guess = '';
  const press = (id: string) => {
    guess = id;
    buttons.forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.guess === id));
      b.classList.toggle('az-predict-btn--active', b.dataset.guess === id);
    });
  };
  buttons.forEach(b => b.addEventListener('click', () => {
    press(guess === b.dataset.guess ? '' : b.dataset.guess!);
    box.hidden = true;
  }));
  return {
    compare(actual: string) {
      box.hidden = !guess;
      if (guess) box.replaceChildren(...comparison(choices[guess], choices[actual], guess === actual));
    },
    /** New conditions need a new guess. */
    clear() {
      press('');
      box.hidden = true;
    },
  };
}
