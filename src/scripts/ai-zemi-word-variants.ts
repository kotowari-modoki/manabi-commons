// ABOUTME: Pure generators that change the numbers of selected AI-Zemi word problems for spaced review (T361).
// ABOUTME: Answers and plausible wrong choices are recomputed; problems without a generator fall back to the original.

/** Text with optional ruby: a plain string, or [base, reading]. */
export type RubyText = Array<string | [string, string]>;

export interface WordVariant {
  questionId: string;
  numbers: Record<string, number>;
  answerValue: number;
  body: RubyText;
  focus: string;
  draw: string;
  equation: string;
  /** Bar model labels, when the original problem draws one. */
  strip?: { whole: string; parts: string[] };
  /** Double number line ticks [position 0..1, top, bottom], when the original problem draws one. */
  line?: { ticks: Array<[number, string, string]> };
  choices: string[];
  answer: number;
  explanation: string;
}

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function int(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Puts the correct value at a seeded position among the two wrong ones. */
function arrange(rng: Rng, correct: number, wrong: [number, number], unit: string) {
  const answer = int(rng, 0, 2);
  const values = [...wrong];
  values.splice(answer, 0, correct);
  return { choices: values.map((v) => `${v}${unit}`), answer };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

type Generator = (rng: Rng) => WordVariant | null;

// Each generator returns null when the drawn numbers are unusable; the caller draws again.
const GENERATORS: Record<string, Generator> = {
  // 小3 かけ算: 1ふくろ a こずつ b ふくろ。
  'az-words-3-1': (rng) => {
    const perBag = int(rng, 3, 9);
    const bags = int(rng, 3, 9);
    if (perBag === bags || (perBag === 6 && bags === 4)) return null;
    const total = perBag * bags;
    return {
      questionId: 'az-words-3-1',
      numbers: { perBag, bags, total },
      answerValue: total,
      body: [`1ふくろにクッキーが${perBag}こずつ入っています。${bags}ふくろでは、全部で何こありますか。`],
      focus: `聞かれたのは、1ふくろの数かな。${bags}ふくろを合わせた数かな。`,
      draw: `長い線を同じ長さに${bags}つに分けよう。1つが1ふくろ分だよ。どの区切りにも「${perBag}こ」と書こう。`,
      strip: { whole: '全部で ？こ', parts: Array.from({ length: bags }, () => `${perBag}こ`) },
      equation: `${perBag}こが${bags}つ分。${perBag}を${bags}回たす式を、かけ算で書くと${perBag}×${bags}だよ。`,
      ...arrange(rng, total, [perBag + bags, perBag * (bags - 1)], 'こ'),
      explanation: `${perBag}×${bags}＝${total}。${total}こを${bags}ふくろに同じ数ずつ分けると、${total}÷${bags}＝${perBag}。1ふくろ${perBag}こにもどったよ。`,
    };
  },
  // 小3 わり算（九九の範囲）: total まいを people 人で同じ数ずつ。
  'az-words-3-2': (rng) => {
    const people = int(rng, 2, 9);
    const each = int(rng, 3, 9);
    if (people === each || (people === 3 && each === 7)) return null;
    const total = people * each;
    return {
      questionId: 'az-words-3-2',
      numbers: { people, each, total },
      answerValue: each,
      body: [`おまけのシールが${total}まいあります。${people}人に同じ数ずつ分けると、1人分は何まいですか。`],
      focus: '今度は全部の数がわかっているよ。聞かれたのは1人分だね。',
      draw: `全部の${total}まいを1本の線にして、同じ長さに${people}つに分けよう。1つ分に「？」を書こう。`,
      strip: { whole: `全部で ${total}まい`, parts: Array.from({ length: people }, () => '？まい') },
      equation: `1人分が${people}つで${total}まい。□×${people}＝${total}の□は、${total}÷${people}でもとめられるよ。`,
      ...arrange(rng, each, [total - people, total * people], 'まい'),
      explanation: `${total}÷${people}＝${each}。${each}まいずつ${people}人にくばると、${each}×${people}＝${total}まい。あまりはないね。`,
    };
  },
  // 小3 何倍の長さ: 青 blue cm の times 倍。
  'az-words-3-3': (rng) => {
    const blue = int(rng, 4, 9);
    const times = int(rng, 2, 5);
    if (blue === 8 && times === 3) return null;
    const red = blue * times;
    return {
      questionId: 'az-words-3-3',
      numbers: { blue, times, red },
      answerValue: red,
      body: [`青いリボンは${blue} cmです。赤いリボンを青いリボンの${times}`, ['倍', 'ばい'], 'の長さに切ります。赤いリボンは何 cmになりますか。'],
      focus: '赤の長さが知りたいね。青の長さを1つ分にしよう。',
      draw: `青の${blue} cmと同じ長さの線を、すきまなく${times}つつなごう。つないだ線が赤の長さだよ。`,
      strip: { whole: '赤は ？cm', parts: Array.from({ length: times }, () => `${blue} cm`) },
      equation: `${times}倍は同じ長さが${times}つ分。${blue}＋${times}でいいかな？　${blue}×${times}で考えよう。`,
      ...arrange(rng, red, [blue + times, blue * (times - 1)], ' cm'),
      explanation: `${blue}×${times}＝${red}で、赤は${red} cm。${red}÷${blue}＝${times}だから、たしかに青の${times}倍だね。`,
    };
  },
  // 小3 いくつ分をもとめるわり算（九九の範囲）。
  'az-words-3-10': (rng) => {
    const perSheet = int(rng, 3, 9);
    const sheets = int(rng, 3, 9);
    if (perSheet === sheets || (perSheet === 8 && sheets === 6)) return null;
    const total = perSheet * sheets;
    return {
      questionId: 'az-words-3-10',
      numbers: { perSheet, sheets, total },
      answerValue: sheets,
      body: [`1まいに${perSheet}こずつシールがはってある台紙が、何まいかあります。シールは全部で${total}こです。台紙は何まいありますか。`],
      focus: `1まいに${perSheet}こずつ。わからないのは台紙のまい数、つまり「いくつ分」だね。`,
      draw: `${total}こを1本の線にして、${perSheet}こずつ区切ろう。いくつに分かれるかわからないから、とちゅうは「…」にしよう。`,
      strip: { whole: `全部で ${total}こ`, parts: [`${perSheet}こ`, `${perSheet}こ`, '…', `${perSheet}こ`] },
      equation: `台紙のまい数を□にすると、${perSheet}×□＝${total}。□は${total}÷${perSheet}でもとめられるよ。`,
      ...arrange(rng, sheets, [total - perSheet, total + perSheet], 'まい'),
      explanation: `${total}÷${perSheet}＝${sheets}で、${sheets}まい。${perSheet}×${sheets}＝${total}で、お話に合うね。${total - perSheet}は${total}−${perSheet}、${total + perSheet}は${total}＋${perSheet}で、どちらも「いくつ分」をもとめていないよ。`,
    };
  },
  // 小4 何倍かをもとめる: 赤 red cm は 青 blue cm の何倍。
  'az-words-4-8': (rng) => {
    const blue = int(rng, 3, 9);
    const times = int(rng, 3, 9);
    if (blue === times || (blue === 9 && times === 4)) return null;
    const red = blue * times;
    return {
      questionId: 'az-words-4-8',
      numbers: { blue, times, red },
      answerValue: times,
      body: [`赤いテープは${red} cm、青いテープは${blue} cmです。赤いテープの長さは、青いテープの長さの何倍ですか。`],
      focus: '聞かれたのは「何 cm長いか」ではなく、「何倍か」だね。もとにするのは青いテープだよ。',
      draw: `上に長さ、下に倍をかこう。青の${blue} cmが「1」だよ。赤の${red} cmは、いくつにあたるかな。`,
      line: { ticks: [[0, '0', '0'], [round2(1 / times), String(blue), '1'], [1, String(red), '？']] },
      equation: `${red} cmの中に、${blue} cmがいくつ入るかを考えよう。${red}÷${blue}だよ。`,
      ...arrange(rng, times, [red - blue, red + blue], '倍'),
      explanation: `${red}÷${blue}＝${times}で、${times}倍。${blue}×${times}＝${red}で、たしかめられるね。${red - blue}は${red}−${blue}で、長さのちがい（${red - blue} cm）だよ。`,
    };
  },
  // 小4 もとにする量をもとめる: ゆい yui まいは そうた の times 倍。
  'az-words-4-10': (rng) => {
    const times = int(rng, 2, 5);
    const sota = int(rng, 12, 30);
    if (times === 3 && sota === 24) return null;
    const yui = sota * times;
    return {
      questionId: 'az-words-4-10',
      numbers: { times, sota, yui },
      answerValue: sota,
      body: [`ゆいさんはカードを${yui}まい持っています。これは、そうたさんが持っているカードのまい数の${times}倍です。そうたさんは、カードを何まい持っていますか。`],
      focus: `${yui}まいは、そうたさんのまい数の${times}倍だね。もとにする「1」は、そうたさんのまい数だよ。`,
      draw: `上にまい数、下に倍をかこう。${times}倍のところが${yui}まい。1のところが「？」だよ。`,
      line: { ticks: [[0, '0', '0'], [round2(1 / times), '？', '1'], [1, String(yui), String(times)]] },
      equation: `そうたさんのまい数を□にすると、□×${times}＝${yui}。□は${yui}÷${times}でもとめられるよ。`,
      ...arrange(rng, sota, [yui - times, yui * times], 'まい'),
      explanation: `${yui}÷${times}＝${sota}で、${sota}まい。${sota}×${times}＝${yui}で、お話に合うね。${yui * times}は${yui}×${times}で、${yui}まいのほうを「1」にしてしまった答えだよ。`,
    };
  },
};

export const WORD_VARIANT_IDS: readonly string[] = Object.keys(GENERATORS);

export function hasWordVariant(questionId: string): boolean {
  return Object.prototype.hasOwnProperty.call(GENERATORS, questionId);
}

/** A variant with new numbers for a review, or null to show the original problem. Same seed, same variant. */
export function generateWordVariant(questionId: string, seed: number): WordVariant | null {
  if (!hasWordVariant(questionId)) return null;
  const rng = mulberry32(seed);
  for (let i = 0; i < 50; i += 1) {
    const variant = GENERATORS[questionId](rng);
    if (variant && new Set(variant.choices).size === variant.choices.length) return variant;
  }
  return null;
}

/** A seed that stays the same for one question on one day, so a reload shows the same variant. */
export function variantSeed(questionId: string, dateKey: string): number {
  let hash = 2166136261;
  for (const ch of `${questionId}|${dateKey}`) {
    hash ^= ch.codePointAt(0)!;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
