// ABOUTME: Bundled client runtime for AI-Zemi v2 pages (storage, Manapiko chat, celebration FX, widgets).
// ABOUTME: Uses pure logic from ai-zemi-core.ts; strictly localStorage-only with zero external network calls.

import {
  addDaysToKey,
  collectResetQuizKeys,
  createEmptyStore,
  createResetStorePreservingSettings,
  decodeBackup,
  deriveBadges,
  deriveCurriculumProgress,
  deriveManapikoGrowth,
  deriveMapProgress,
  deriveReviewQueue,
  deriveStreakSummary,
  deriveStudySuggestion,
  deriveTagMastery,
  deriveWeeklyChart,
  encodeBackup,
  getActiveProfile,
  getPetRemainingUses,
  hasSolvedQuestion,
  localDateKey,
  migrateV1ToV2,
  MISSION_AREAS,
  normalizeStore,
  recordAnswer,
  recordMission,
  recordSimulatorRun,
  deriveBaseLevel,
  settleWeeks,
  SHOP_ITEM_MAP,
  STORAGE_KEYS,
  usePetAbility,
  withActiveProfile,
  type AnswerResult,
  type AiZemiProfileV2,
  type AiZemiStoreV2,
  type DerivedCurriculumCategory,
  type DerivedCurriculumUnit,
  type GradeBand,
  type ReviewQueueItem,
  type StampId,
  type ThemeId,
} from './ai-zemi-core';
import { generateWordVariant, variantSeed } from './ai-zemi-word-variants';
import {
  initPhase3Widgets,
  renderPhase3BaseAndAvatar,
  renderPhase3Shop,
} from './ai-zemi-phase3';
import { renderWebGLAdventureMap } from './ai-zemi-webgl';
import { metSeaVisitors, recordSeaVisitor, SEA_VISITOR_ICONS, seaZukanEntries, type SeaVisitorEvent } from './ai-zemi-sea-log';

import { mountLabScene } from './ai-zemi-lab-scenes';
import {
  JUICE_DAY_MAX_LEFTOVER, JUICE_ECO_EXTRA, JUICE_START, JUICE_UNIT_COST, JUICE_WEATHER, JUICE_WEEK, JUICE_WEEK_MAX_LOSS_RATE,
  describeJuiceOutcome, simulateJuiceDay, simulateJuiceWeek, type JuiceDay, type JuicePrediction,
} from './ai-zemi-juice-model';
import { showMap, signed } from './ai-zemi-lab-guide';
import { initDayThreeLabs } from './ai-zemi-labs';
import { dailyRotationStart } from './ai-zemi-rotation';
import { initBaseLab } from './ai-zemi-base-lab';
import { initIslandMapPopout, initIslandMapWindow, renderIslandMapWindow } from './ai-zemi-map-skills-ui';
import { initSpaceTrip, initSpaceTripPopout } from './ai-zemi-space-trip';

type ManapikoMood = 'normal' | 'happy' | 'spark' | 'surprised' | 'cheer';

const STAMP_LABELS: Record<StampId, string> = {
  wakatta: '💡 わかった！',
  omoshiroi: '✨ おもしろかった！',
  shirabetai: '🔎 もっと調べたい',
};

const AREA_TITLES: Record<string, string> = {
  'day-1': 'Day 1：基礎学力ミッション（暗号をとけ！）',
  'day-2': 'Day 2：AI探偵団（まちがいをさがせ！）',
  'day-3': 'Day 3：ワールドシミュレーター（ジューススタンド経営ラボ）',
  'day-4': 'Day 4：リアルワールドミッション（身近なふしぎ調査）',
  'day-5': 'Day 5：こども未来新聞（AIのしくみと未来）',
};

const AREA_URLS: Record<string, string> = {
  'day-1': '/ai-zemi/day-1-foundations/',
  'day-2': '/ai-zemi/day-2-ai-detective/',
  'day-3': '/ai-zemi/day-3-world-simulator/',
  'day-4': '/ai-zemi/day-4-real-world/',
  'day-5': '/ai-zemi/day-5-future-news/',
};

const TAG_TO_AREA: Record<string, string> = {
  calc: 'day-1',
  ratio: 'day-1',
  reading: 'day-1',
  'ai-check': 'day-2',
  system: 'day-3',
};

const THEME_FLAVOR: Record<ThemeId, { kicker: string; greeting: string; worldName: string }> = {
  lab: {
    kicker: '🔭 サイエンス研究所ベース',
    greeting: '研究所へようこそ！まなピコだよ。白衣をきた気分で、きょうの実験をえらぼう！',
    worldName: 'サイエンス研究所',
  },
  space: {
    kicker: '🌌 うちゅうステーション・コマンド',
    greeting: 'スターベースへようこそ！まなピコ船長だよ。星々の航路をたどって、ミッションに出発しよう！',
    worldName: 'うちゅうステーション',
  },
  nature: {
    kicker: '🌿 しぜん探検隊・森のキャンプ',
    greeting: '森のキャンプへようこそ！まなピコだよ。コンパス片手に、ふしぎを探しに出かけよう！',
    worldName: 'しぜん探検キャンプ',
  },
};

type ChallengeMode = 'spark' | 'marubatsu' | 'riddle';

export interface SparkQuestion {
  id: string;
  mode: ChallengeMode;
  band?: GradeBand;
  tag: string;
  tags: string[];
  q: string;
  choices: string[];
  answer: number;
  hint: string;
  explain: string;
  unscored?: boolean;
}

export const CHALLENGE_BANK: SparkQuestion[] = [
  // 1分ひらめき（3〜4年向け：少し歯ごたえアップ）
  {
    id: 'az-spark-34-1',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '120円のパンを3こ買って、500円玉を出しました。おつりはいくら？',
    choices: ['120円', '140円', '160円', '240円'],
    answer: 1,
    hint: '120×3 を「100×3」と「20×3」にわけてから、500から引いてみよう！',
    explain: '120 × 3 ＝ 360円。500 − 360 ＝ 140円！わけて計算すると暗算でもできるね。',
  },
  {
    id: 'az-spark-34-2',
    mode: 'spark',
    band: '3-4',
    tag: 'AIリテラシー',
    tags: ['ai-check'],
    q: 'AIが「この町で一番人気の公園は○○公園です」と答えたよ。まず確かめたいことは？',
    choices: [
      'AIが言ったので、そのまま発表のメモに書く',
      'AIにもう一度聞いて、同じ答えなら正しいとする',
      'その公園が好きな友だち1人に聞いて決める',
      'いつ・だれに聞いたアンケートか、たしかめる',
    ],
    answer: 3,
    hint: '「一番人気」と決めつけるには、どんなデータが必要かな？',
    explain: '「一番」という言葉には根拠が必要！もとのデータや公式情報をたしかめるのが名探偵のワザ。',
  },
  {
    id: 'az-spark-34-3',
    mode: 'spark',
    band: '3-4',
    tag: 'システム思考',
    tags: ['system'],
    q: '暑い日に冷たいジュースを安くしすぎると、お店はどうなりやすい？',
    choices: [
      '安いと、お客さんがかえって買わなくなる',
      'たくさん売れるので、ねだんが安くても必ずもうかる',
      '売れても、1杯のもうけが少なく赤字になることもある',
      'お客さんがふえすぎて、お店をひらく費用が2倍になる',
    ],
    answer: 2,
    hint: 'たくさん売れても、材料費やお店代より売上が少ないとどうなるかな？',
    explain: '安いとお客さんはふえるけれど、材料費とお店代をこえる売上があるか計算するのが大切だよ！',
  },
  {
    id: 'az-spark-34-4',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: 'えんぴつが12本ずつ入った箱が4箱あります。えんぴつは全部で何本？',
    choices: ['16本', '36本', '48本', '52本'],
    answer: 2,
    hint: '12本が4つ分だから、12×4。「10×4」と「2×4」に分けてもいいよ。',
    explain: '12 × 4 ＝ 48本。40と8をあわせて48だね。12＋4＝16 のように、たし算にしないよう気をつけよう。',
  },
  {
    id: 'az-spark-34-5',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '250 mLのジュースを4本あわせると、全部でどれだけ？',
    choices: ['1 L', '1 L 250 mL', '10 L', '100 mL'],
    answer: 0,
    hint: '250 mLが4本で何mLかな？ 1 Lは1000 mLだよ。',
    explain: '250 × 4 ＝ 1000 mL。1000 mL ＝ 1 L だね。',
  },
  {
    id: 'az-spark-34-6',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '午前9時40分に家を出て、35分歩いて図書館に着きました。着いた時こくは？',
    choices: ['午前9時75分', '午前10時5分', '午前10時15分', '午前10時35分'],
    answer: 2,
    hint: 'まず20分歩くと10時ちょうど。のこりは何分かな？',
    explain: '9時40分から20分で10時。のこり15分で10時15分！ 1時間は60分なので、「9時75分」とは言わないよ。',
  },
  {
    id: 'az-spark-34-7',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '23人が、1そうに4人ずつボートに乗ります。全員が乗るには、ボートは何そういる？',
    choices: ['5そう', '7そう', '3そう', '6そう'],
    answer: 3,
    hint: '23÷4 は 5あまり3。あまった3人はどうする？',
    explain: '23 ÷ 4 ＝ 5 あまり 3。のこりの3人が乗るボートも1そういるので、5＋1＝6そう！',
  },
  {
    id: 'az-spark-34-8',
    mode: 'spark',
    band: '3-4',
    tag: 'ことばと根拠',
    tags: ['reading'],
    q: '「わたしは、ねこがいちばんかわいい動物だと思う。」この文はどれ？',
    choices: ['だれが調べても同じになる事実', '書いた人の意見や感想', '本で調べてわかった数字', '自分で数えた記録'],
    answer: 1,
    hint: '「〜と思う」と書いてあるね。ほかの人もかならず同じかな？',
    explain: '「かわいい」と感じるかは人によってちがうので、書いた人の意見や感想だよ。',
  },
  {
    id: 'az-spark-34-9',
    mode: 'spark',
    band: '3-4',
    tag: 'AIリテラシー',
    tags: ['ai-check'],
    q: 'AIに「カブトムシのよう虫は何を食べる？」と聞いて答えが出たよ。いちばんよいたしかめ方は？',
    choices: [
      '図かんや、こん虫館のページにも同じことがあるか見る',
      'AIに「本当？」と聞いて、「本当です」と言えば正しいとする',
      'いちばん長く、くわしく書いてある答えを正しいとする',
      '友だち1人に聞いて、「そうだよ」と言えば正しいとする',
    ],
    answer: 0,
    hint: 'AIの答えとはべつの、たしかな本やページを見るといいね。',
    explain: 'AIの答えは、図かんや、こん虫館などがのせている情報とくらべてたしかめよう。同じAIに聞き直すだけでは、たしかめたことにならないよ。',
  },
  {
    id: 'az-spark-34-10',
    mode: 'spark',
    band: '3-4',
    tag: 'システム思考',
    tags: ['system'],
    q: '雨の日は、ジュース屋さんに来るお客さんが晴れの日より少ないよ。雨の日の仕入れはどうするとよい？',
    choices: ['晴れの日より少なめに仕入れる', '晴れの日と同じ数だけ仕入れる', '売れ残りを考えて多めに仕入れる', '雨の日こそ多めにして安く売る'],
    answer: 0,
    hint: '売れる数より多く仕入れると、のこったジュースはどうなるかな？',
    explain: '来る人が少ない日に多く仕入れると、売れ残りがふえて材料費がむだになるよ。天気に合わせて数を決めよう。',
  },
  {
    id: 'az-spark-34-11',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '□×6＝42 の□にあてはまる数は？',
    choices: ['6', '8', '36', '7'],
    answer: 3,
    hint: '6のだんの九九で、答えが42になるのはどれかな？',
    explain: '7 × 6 ＝ 42。だから□は7。42−6＝36 のように引き算にしないよう気をつけよう。',
  },
  {
    id: 'az-spark-34-12',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '1000円さつで、380円のおかしと450円のジュースを買いました。おつりはいくら？',
    choices: ['170円', '270円', '230円', '70円'],
    answer: 0,
    hint: 'まず、380＋450 で代金を出してから、1000から引こう。',
    explain: '380 ＋ 450 ＝ 830円。1000 − 830 ＝ 170円！ 1000からの引き算は、くり下がりに気をつけよう。',
  },
  {
    id: 'az-spark-34-13',
    mode: 'spark',
    band: '3-4',
    tag: 'データ読解',
    tags: ['reading'],
    q: '3年1組で好きなきゅう食を聞いたら「カレー12人、ラーメン9人、あげパン8人」。ここから言えることは？',
    choices: ['日本中の小学生は、カレーがいちばん好き', '3年1組では、カレーと答えた人がいちばん多い', '3年1組の全員が、カレーを好きだと答えた', 'ラーメンがきらいな人が、クラスに多くいる'],
    answer: 1,
    hint: 'だれに聞いた結果かな？ 聞いていないことまで言っていないかな？',
    explain: 'わかるのは「3年1組で聞いたらカレーがいちばん多い」ことだけ。ほかの学校のことや、きらいな食べ物のことはこの記録からはわからないよ。',
  },
  {
    id: 'az-spark-34-14',
    mode: 'spark',
    band: '3-4',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '1 mのテープを、同じ長さに4つに分けました。1つ分の長さは何m？',
    choices: ['4 m', '0.4 m', '1/4 m', '1/3 m'],
    answer: 2,
    hint: '1 mを4つに同じように分けた1つ分は、分数でどう書くかな？',
    explain: '1 mを4等分した1つ分は 1/4 m（4分の1メートル）。0.4 mだと、4つあわせて1.6 mになってしまうね。',
  },
  {
    id: 'az-spark-34-15',
    mode: 'spark',
    band: '3-4',
    tag: 'AIリテラシー',
    tags: ['ai-check'],
    q: 'AIに作文を手伝ってもらったよ。先生に出すとき、大切なのはどれ？',
    choices: [
      'AIの文を、そのまま自分の作文として出す',
      'AIの文の言葉を、少しだけ入れかえて出す',
      'AIを使ったことは、だれにも言わないでおく',
      'AIを使ったことと、手伝ってもらった所を伝える',
    ],
    answer: 3,
    hint: '読む人が「どこが自分の考えか」をわかるようにするには？',
    explain: 'AIを使ったことと、どこを手伝ってもらったかを伝えると、先生も自分の考えをわかってくれるよ。使ってよいかは、学校のきまりもたしかめよう。',
  },
  // 1分ひらめき（5〜6年向け：応用）
  {
    id: 'az-spark-56-1',
    mode: 'spark',
    band: '5-6',
    tag: '割合チャレンジ',
    tags: ['ratio', 'calc'],
    q: '定価600円のノートを「20%引き」にしたあと、さらに100円引きクーポンを使うと何円？',
    choices: ['380円', '400円', '480円', '500円'],
    answer: 0,
    hint: 'まず 600 × 0.8 を求めて、その金額から 100円を引いてみよう！',
    explain: '600 × 0.8 ＝ 480円。さらに100円引きで 380円！順番に計算するとミスがへるよ。',
  },
  {
    id: 'az-spark-56-2',
    mode: 'spark',
    band: '5-6',
    tag: 'データ読解',
    tags: ['reading', 'ratio'],
    q: 'A組は30人中18人、B組は25人中16人が図書館を使ったよ。使った人の割合が高いのは？',
    choices: ['A組（60%）', 'B組（64%）', 'どちらも同じ', '人数がちがうので比べられない'],
    answer: 1,
    hint: 'A組は 18÷30、B組は 16÷25 を小数や%にして比べてみよう！',
    explain: 'A組は 18÷30＝0.6（60%）、B組は 16÷25＝0.64（64%）。人数だけでなく割合で見ると正確だね！',
  },
  {
    id: 'az-spark-56-3',
    mode: 'spark',
    band: '5-6',
    tag: 'システム思考',
    tags: ['system'],
    q: '材料費80円・売値150円のジュースを30杯仕入れて、20杯売れた（お店代400円）。利益は？',
    choices: ['+200円（黒字）', '+600円（黒字）', '0円', '−200円（赤字）'],
    answer: 0,
    hint: '売上は 150×20、費用は 80×30＋400 だよ。売上 − 費用 を計算してみよう！',
    explain: '売上3000円 − 費用（2400＋400＝2800円）＝ ＋200円！売れ残り10杯分の材料費もかかるのがポイント。',
  },
  {
    id: 'az-spark-56-4',
    mode: 'spark',
    band: '5-6',
    tag: '割合チャレンジ',
    tags: ['ratio', 'calc'],
    q: '定員40人のバスに30人乗っています。乗っている人は、定員の何%？',
    choices: ['30%', '70%', '75%', '133%'],
    answer: 2,
    hint: '定員（もとにする量）は40人。30÷40 を計算してみよう。',
    explain: '30 ÷ 40 ＝ 0.75 → 75%！ もとにする量を40人にするのがポイント。40÷30 にすると約133%になってしまうよ。',
  },
  {
    id: 'az-spark-56-5',
    mode: 'spark',
    band: '5-6',
    tag: '速さチャレンジ',
    tags: ['calc'],
    q: '時速48 kmで走る電車は、15分で何km進む？',
    choices: ['3.2 km', '12 km', '32 km', '720 km'],
    answer: 1,
    hint: '15分は1時間の何分の一かな？ 60分のうちの15分だよ。',
    explain: '15分 ＝ 1/4時間。48 × 1/4 ＝ 12 km！ 48×15 のように、分のままかけると720になってしまうよ。',
  },
  {
    id: 'az-spark-56-6',
    mode: 'spark',
    band: '5-6',
    tag: '分数チャレンジ',
    tags: ['calc'],
    q: '2/3 mのリボンを、1人に1/6 mずつ配ります。何人に配れる？',
    choices: ['2人', '3人', '6人', '4人'],
    answer: 3,
    hint: '2/3 の中に 1/6 がいくつあるか考えよう。2/3 を 6分のいくつにすると？',
    explain: '2/3 ＝ 4/6 なので、1/6 が4つ分。2/3 ÷ 1/6 ＝ 4人！',
  },
  {
    id: 'az-spark-56-7',
    mode: 'spark',
    band: '5-6',
    tag: '比チャレンジ',
    tags: ['ratio', 'calc'],
    q: 'お茶と牛にゅうを 3：2 でまぜて、ミルクティーを500 mL作ります。お茶は何mL？',
    choices: ['200 mL', '250 mL', '300 mL', '375 mL'],
    answer: 2,
    hint: '3＋2＝5 で、全体を5つに分けた3つ分がお茶だよ。',
    explain: '500 ÷ 5 ＝ 100 mL が1つ分。お茶は3つ分で300 mL、牛にゅうは2つ分で200 mL！',
  },
  {
    id: 'az-spark-56-8',
    mode: 'spark',
    band: '5-6',
    tag: 'データ読解',
    tags: ['ratio'],
    q: '4回の計算テストが 70点、80点、90点、60点でした。平均は何点？',
    choices: ['70点', '75点', '80点', '300点'],
    answer: 1,
    hint: '平均 ＝ 合計 ÷ 回数。まず4回分をたそう。',
    explain: '70＋80＋90＋60 ＝ 300点。300 ÷ 4 ＝ 75点！ 合計の300で止めないよう気をつけよう。',
  },
  {
    id: 'az-spark-56-9',
    mode: 'spark',
    band: '5-6',
    tag: 'AIリテラシー',
    tags: ['ai-check'],
    q: 'AIに「この町の人口は？」と聞いたら数字が返ってきた。発表に使う前にすることは？',
    choices: [
      '市や町の公式ページで、いつの数字かをたしかめる',
      'きりのよい数字なら、正しそうなのでそのまま使う',
      'もう一度AIに聞いて、同じ数字ならそのまま使う',
      '見やすくするために、まずその数字をグラフにする',
    ],
    answer: 0,
    hint: '人口は年によって変わるね。だれが、いつ調べた数字かな？',
    explain: '人口などの数字は、市や町の公式ページで「いつの数字か」とあわせてたしかめよう。AIの答えは古かったり、まちがっていたりすることがあるよ。',
  },
  {
    id: 'az-spark-56-10',
    mode: 'spark',
    band: '5-6',
    tag: 'データ読解',
    tags: ['reading', 'ratio'],
    q: '広告に「使った人の90%が満足！」と書いてあった。まずたしかめたいことは？',
    choices: [
      '90%という数字が、十分に大きいかどうか',
      '有名な人が、広告に出ているかどうか',
      '広告の文字が、大きく目立っているかどうか',
      '何人に、どうやって聞いた結果なのか',
    ],
    answer: 3,
    hint: '10人に聞いた90%と、1000人に聞いた90%は同じ重みかな？',
    explain: '割合だけでは、何人に聞いたか、だれに聞いたかがわからないよ。調べ方をたしかめてから信じよう。',
  },
  {
    id: 'az-spark-56-11',
    mode: 'spark',
    band: '5-6',
    tag: 'システム思考',
    tags: ['system'],
    q: '町の人口がへり、バスに乗る人が少なくなった。バス会社が本数をへらすと、どうなりやすい？',
    choices: [
      '本数がへると、バスに乗る人はかならずふえる',
      'バスが不便になり、さらに乗る人がへることがある',
      'バスの本数と乗る人の数は、まったく関係がない',
      '本数がへっても、バスを待つ時間は変わらない',
    ],
    answer: 1,
    hint: 'バスが1時間に1本になったら、きみは乗りたくなる？',
    explain: '本数がへる → 不便になる → 乗る人がへる → また本数がへる…と、くり返しやすいよ。つながりを輪のように考えるのがシステム思考！',
  },
  {
    id: 'az-spark-56-12',
    mode: 'spark',
    band: '5-6',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '1.2 × 0.5 はいくつ？',
    choices: ['6', '0.06', '0.6', '1.7'],
    answer: 2,
    hint: '0.5 は半分のこと。1.2 の半分はいくつかな？',
    explain: '12 × 5 ＝ 60。小数点の右のけた数は合わせて2つなので 0.60 ＝ 0.6！ 1.2の半分と考えてもいいね。',
  },
  {
    id: 'az-spark-56-13',
    mode: 'spark',
    band: '5-6',
    tag: '図形チャレンジ',
    tags: ['calc'],
    q: '底辺8 cm、高さ5 cmの三角形の面積は？',
    choices: ['40 cm²', '13 cm²', '80 cm²', '20 cm²'],
    answer: 3,
    hint: '三角形の面積 ＝ 底辺 × 高さ ÷ 2 だよ。',
    explain: '8 × 5 ÷ 2 ＝ 20 cm²。÷2 をわすれると、平行四辺形と同じ40 cm²になってしまうよ。',
  },
  {
    id: 'az-spark-56-14',
    mode: 'spark',
    band: '5-6',
    tag: '割合チャレンジ',
    tags: ['ratio', 'calc'],
    q: '1000円の同じ品物が、Aの店では「2割引き」、Bの店では「250円引き」。安いのは？',
    choices: ['Aの店', 'どちらも同じ', 'Bの店', 'くらべられない'],
    answer: 2,
    hint: '2割引きは、1000円の何円引きかな？',
    explain: '1000円の2割は200円なので、Aは800円。Bは750円。Bの店のほうが50円安いね。',
  },
  {
    id: 'az-spark-56-15',
    mode: 'spark',
    band: '5-6',
    tag: 'ことばと根拠',
    tags: ['reading'],
    q: '「クラスでは、AよりBの本が人気だ」と書くとき、根拠としていちばん合うのは？',
    choices: [
      'クラスで聞いたら、Bが20人、Aが8人だった',
      'わたしは、Aの本よりBの本のほうが好きだ',
      'Bの本のほうが、表紙の絵がきれいだった',
      '本屋さんで、Bの本を多く見かけた気がする',
    ],
    answer: 0,
    hint: '「クラスで人気」と言うには、クラスのみんなのことがわかる記録がいるね。',
    explain: 'クラスで調べた人数は、「クラスで人気」を支える根拠になるよ。自分の好みや見かけた気がすることだけでは、クラス全体のことは言えないね。',
  },
  // ○×（マルバツ）・2択問題（2択配点：1発+15pt / やり直し+3pt）
  {
    id: 'az-ox-1',
    mode: 'marubatsu',
    tag: '○× AIチェック',
    tags: ['ai-check'],
    q: '○か×か：文章を作るAIは、じぶんで実際に体験して意味を理解しているから、絶対にウソをつかない。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: 'AIは「つぎに来そうなことば」を予想して文章を作っていたよね。',
    explain: 'ばつ！AIは言葉のパターンから予想して作るため、もっともらしい誤り（ハルシネーション）を出すことがあるよ。',
  },
  {
    id: 'az-ox-2',
    mode: 'marubatsu',
    tag: '○× 算数センス',
    tags: ['calc'],
    q: '○か×か：15 × 12 の答えは、「15 × 10」と「15 × 2」をたした数と同じになる。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: '12 を 10 と 2 にわけて考えてみよう！',
    explain: 'まる！150 ＋ 30 ＝ 180。かけ算を分けて計算する（分配法則）と暗算しやすくなるよ。',
  },
  {
    id: 'az-ox-3',
    mode: 'marubatsu',
    tag: '○× ことばと根拠',
    tags: ['reading'],
    q: '○か×か：「きょうは雨が降った」は事実で、「雨の日はつまらない」は意見・感想である。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: 'だれが確かめても同じになるのが「事実」、人によって変わるのが「意見・感想」だよ。',
    explain: 'まる！事実と意見を切り分けて読むと、ニュースやAIの文章にまどわされにくくなるよ。',
  },
  {
    id: 'az-ox-4',
    mode: 'marubatsu',
    tag: '○× お店のしくみ',
    tags: ['system'],
    q: '○か×か：ねだんを2倍にすれば、買いたい人の数は変わらないので売上はかならず2倍になる。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: '150円のジュースが急に300円になったら、同じ人数が買うかな？',
    explain: 'ばつ！ねだんが上がると買いたい人（需要）は減りやすいよ。バランスを見るのがシステム思考！',
  },
  {
    id: 'az-ox-5',
    mode: 'marubatsu',
    tag: '○× 算数センス',
    tags: ['calc'],
    q: '○か×か：0.1を10こ集めた数は、10である。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: '0.1、0.2、0.3…と10こ分数えてみよう。いくつになるかな？',
    explain: 'ばつ！0.1を10こ集めると1になるよ。10になるのは、1を10こ集めたときだね。',
  },
  {
    id: 'az-ox-6',
    mode: 'marubatsu',
    tag: '○× ことばと根拠',
    tags: ['reading'],
    q: '○か×か：「あしたは雨がふるそうです」という文は、だれかから聞いたことを伝えている。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: '「〜そうです」は、天気よほうなどで聞いたことを話すときに使うね。',
    explain: 'まる！「〜そうです」「〜ということです」は、ほかから聞いたことを伝える言い方だよ。だれから聞いたかもたしかめよう。',
  },
  {
    id: 'az-ox-7',
    mode: 'marubatsu',
    tag: '○× AIチェック',
    tags: ['ai-check'],
    q: '○か×か：インターネットにのっている情報は、たくさんの人が見ているので、すべて正しい。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: 'だれでも書きこめるページもあるね。古い情報がのこっていることもあるよ。',
    explain: 'ばつ！見ている人が多くても、まちがいや古い情報がのこっていることがあるよ。だれが、いつ書いたかをたしかめよう。',
  },
  {
    id: 'az-ox-8',
    mode: 'marubatsu',
    tag: '○× 算数センス',
    tags: ['calc'],
    q: '○か×か：三角形の3つの角の大きさをたすと、どんな三角形でも180°になる。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: '三角形の3つの角を切って、ならべるとどうなるかな？',
    explain: 'まる！3つの角をならべると一直線（180°）になるよ。小5で学ぶ三角形のきまりだね。',
  },
  {
    id: 'az-ox-9',
    mode: 'marubatsu',
    tag: '○× お店のしくみ',
    tags: ['system'],
    q: '○か×か：売れのこったパンは次の日にかならず全部売れるので、多く仕入れても損はしない。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: 'パンは日がたつとどうなるかな？ 次の日のお客さんの数も決まっているかな？',
    explain: 'ばつ！売れのこりは、次の日に売れるとはかぎらないし、古くなって売れないこともあるよ。食品ロスにもつながるね。',
  },
  {
    id: 'az-ox-10',
    mode: 'marubatsu',
    tag: '○× 割合と人数',
    tags: ['ratio'],
    q: '○か×か：A組は「賛成60%」、B組は「賛成40%」。賛成した人数は、かならずA組のほうが多い。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: 'A組が10人、B組が40人だったら、賛成は何人ずつかな？',
    explain: 'ばつ！A組10人なら賛成6人、B組40人なら賛成16人。%が大きくても、もとの人数がちがうと人数は逆になることがあるよ。',
  },
  {
    id: 'az-ox-11',
    mode: 'marubatsu',
    tag: '○× 安全チェック',
    tags: ['ai-check'],
    q: '○か×か：自分や友だちの名前・住所・学校名は、AIやインターネットの入力らんに書かないほうがよい。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: '書いたことが、知らない人にとどいたり、のこったりすることはないかな？',
    explain: 'まる！名前や住所などは、自分や友だちを守るために書かないでおこう。こまったときは、おうちの人や先生に相談してね。',
  },
  {
    id: 'az-ox-12',
    mode: 'marubatsu',
    tag: '○× 算数センス',
    tags: ['calc'],
    q: '○か×か：かけ算をすると、答えはかならずもとの数より大きくなる。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: '6 × 1 や、6 × 0.5 はいくつかな？',
    explain: 'ばつ！6 × 1 ＝ 6 で変わらないし、6 × 0.5 ＝ 3 で小さくなるよ。1より小さい数をかけると、もとの数より小さくなるんだ。',
  },
  {
    id: 'az-ox-13',
    mode: 'marubatsu',
    tag: '○× ことばと根拠',
    tags: ['reading'],
    q: '○か×か：アンケートの結果を発表するときは、何人に聞いたかもいっしょに伝えるとよい。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: '「半分の人が賛成」と聞いたら、何人中の半分か知りたくならない？',
    explain: 'まる！聞いた人数がわかると、聞く人が結果をどのくらい信じてよいか考えやすくなるよ。',
  },
  {
    id: 'az-ox-14',
    mode: 'marubatsu',
    tag: '○× まちのしくみ',
    tags: ['system'],
    q: '○か×か：水を大切に使う家がふえると、雨が少ない夏でも、まちの水が足りなくなりにくい。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 0,
    hint: 'ダムや浄水場から送れる水の量が少ない日、使う量がへるとどうなるかな？',
    explain: 'まる！送れる水がへっても、みんなが使う量をへらせば足りやすくなるよ。一人ひとりのくふうが、まち全体につながるね。',
  },
  {
    id: 'az-ox-15',
    mode: 'marubatsu',
    tag: '○× 算数センス',
    tags: ['calc'],
    q: '○か×か：1 kmは、100 mと同じ長さである。',
    choices: ['⭕ まる（正しい）', '❌ ばつ（ちがう）'],
    answer: 1,
    hint: '「キロ」は1000こ分という意味だよ。1 kgは何gだったかな？',
    explain: 'ばつ！1 km ＝ 1000 m だよ。1 kg ＝ 1000 g と同じで、「キロ」は1000倍を表すんだ。',
  },
  // 息抜き枠：なぞなぞ（無得点・リラックス）
  {
    id: 'az-riddle-1',
    mode: 'riddle',
    tag: '息抜きなぞなぞ',
    tags: ['riddle'],
    q: 'なぞなぞ①：食べるとどんどん大きくなるのに、水をあげると消えてしまうものはなーんだ？',
    choices: ['🔥 火（ほのお）', '🌱 たね', '🧊 こおり'],
    answer: 0,
    hint: 'キャンプファイヤーで木をくべると大きくなるよ。水をかけると…？',
    explain: 'こたえは「火」！まきを燃やすと大きくなるけれど、水をかけると消えるね。',
    unscored: true,
  },
  {
    id: 'az-riddle-2',
    mode: 'riddle',
    tag: '息抜きなぞなぞ',
    tags: ['riddle'],
    q: 'なぞなぞ②：パンはパンでも、ぜったいに食べられないパンはなーんだ？',
    choices: ['🥐 クロワッサン', '🍳 フライパン', '🍞 しょくパン'],
    answer: 1,
    hint: 'キッチンで目玉焼きをやくときに使う道具だよ！',
    explain: 'こたえは「フライパン」！定番なぞなぞ、おうちの人にも出してみよう。',
    unscored: true,
  },
  {
    id: 'az-riddle-3',
    mode: 'riddle',
    tag: '息抜きなぞなぞ',
    tags: ['riddle'],
    q: 'なぞなぞ③：朝は4本足、昼は2本足、夜は3本足で歩く生きものはなーんだ？',
    choices: ['🐕 いぬ', '🧑 人間（ひと）', '🦜 とり'],
    answer: 1,
    hint: '1日の時間ではなく、「赤ちゃん→大人→お年寄り」の一生にたとえているよ！',
    explain: 'こたえは「人間」！赤ちゃんはハイハイ（4本）、大人は2本足、お年寄りはつえ（3本）という有名なスフィンクスのなぞなぞだよ。',
    unscored: true,
  },
];

const MANAPIKO_TIPS = [
  'きょうも会えてうれしいな！気になる島をのぞいてみよう。',
  'まちがえてもぜんぜん大丈夫！やり直してわかったら、それが一番のパワーだよ。',
  'おやすみしても大丈夫。じぶんのペースで、週にすこしずつ続けようね。',
  '豆ちしき：AIはときどき「もっともらしいウソ」を言うよ。本や図鑑でたしかめると安心！',
  'Day 3 のジュース屋さんは、実験のまえに「予想」をしてから動かすと発見がふえるよ！',
];

const ISLAND_TIPS: Record<DerivedCurriculumUnit['categoryId'], string> = {
  'day-1': '問題で聞かれているのは何かな？　わかっていることに丸をつけてみよう。',
  'day-2': 'この文、本当かな？　数字や「いつも」「ぜったい」に注目して、もとの資料とくらべよう。',
  'day-3': 'まず結果を予想してみてね。変えるところを一つにしぼると、ちがいが見つけやすいよ。',
  'day-4': '気づいたことを絵にかいて、ふしぎだと思ったところに「？」をつけてみよう。',
  'day-5': '「たしかめられること」と「だれかの考え」を分けてみよう。どの言葉が手がかりかな？',
};

let storageWarningShown = false;
let unknownFutureVersion = false;
let manapikoTapIndex = 0;
let voice: AudioContext | undefined;
let previousTone: OscillatorNode | undefined;
const unsavedSound = new Map<string, boolean>();

function chirp(): void {
  if (!window.AudioContext) return;
  try {
    voice ??= new AudioContext();
    if (voice.state === 'suspended') void voice.resume().catch(() => {});
    const now = voice.currentTime;
    const tone = voice.createOscillator();
    const volume = voice.createGain();
    previousTone?.disconnect();
    tone.frequency.setValueAtTime(523, now);
    tone.frequency.setValueAtTime(784, now + 0.08);
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(0.035, now + 0.015);
    volume.gain.linearRampToValueAtTime(0, now + 0.21);
    tone.connect(volume);
    volume.connect(voice.destination);
    tone.start(now);
    tone.stop(now + 0.22);
    previousTone = tone;
  } catch {
    // Some browsers disable audio. The conversation still works.
  }
}

function renderSound(profile: AiZemiProfileV2): void {
  const enabled = unsavedSound.get(profile.id) ?? profile.settings.soundEnabled;
  document.querySelectorAll<HTMLButtonElement>('[data-az-sound]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(enabled));
    btn.textContent = enabled ? '♪ 音 オン' : '音 オフ';
  });
}
let toastTimer: number | null = null;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    showStorageWarning();
    return false;
  }
}

function safeRemove(key: string): boolean {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function showStorageWarning(customMessage?: string): void {
  const message =
    customMessage ??
    '※ このブラウザ設定ではきろくを保存できませんが、教材やクイズはそのまま使えます。';
  const existing = document.querySelectorAll<HTMLElement>('[data-az-storage-warning]');
  if (existing.length > 0) {
    existing.forEach((el) => {
      el.hidden = false;
      el.textContent = message;
    });
    storageWarningShown = true;
    return;
  }
  if (storageWarningShown) return;
  storageWarningShown = true;
  const host = document.querySelector<HTMLElement>('.sl-markdown-content') ?? document.body;
  const banner = document.createElement('p');
  banner.className = 'az-storage-warning';
  banner.setAttribute('data-az-storage-warning', '');
  banner.setAttribute('role', 'status');
  banner.textContent = message;
  host.prepend(banner);
}

function readV1Snapshot(): {
  hasAny: boolean;
  snapshot: Parameters<typeof migrateV1ToV2>[0];
} {
  const gradeBand = safeGet(STORAGE_KEYS.v1GradeBand);
  const theme = safeGet(STORAGE_KEYS.v1Theme);
  const rawProgress = safeGet(STORAGE_KEYS.v1Progress);
  const rawQuizKeys = safeGet(STORAGE_KEYS.v1QuizKeys);
  const rawSharedQuiz = safeGet(STORAGE_KEYS.sharedQuizProgress);

  let progress: Record<string, { completed?: boolean; stamp?: string; date?: string }> | null = null;
  if (rawProgress) {
    try {
      progress = JSON.parse(rawProgress);
    } catch {
      progress = null;
    }
  }
  let quizKeys: string[] | null = null;
  if (rawQuizKeys) {
    try {
      quizKeys = JSON.parse(rawQuizKeys);
    } catch {
      quizKeys = null;
    }
  }
  let legacyQuizProgress: Record<string, boolean> | null = null;
  if (rawSharedQuiz) {
    try {
      legacyQuizProgress = JSON.parse(rawSharedQuiz);
    } catch {
      legacyQuizProgress = null;
    }
  }

  const hasAny = Boolean(gradeBand || theme || rawProgress || rawQuizKeys);
  return {
    hasAny,
    snapshot: { gradeBand, theme, progress, quizKeys, legacyQuizProgress },
  };
}

let corruptionUnbacked = false;

function loadStore(): AiZemiStoreV2 {
  const raw = safeGet(STORAGE_KEYS.storeV2);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const { store, unknownVersion } = normalizeStore(parsed);
      if (unknownVersion) {
        unknownFutureVersion = true;
        showStorageWarning(
          '※ あたらしいバージョンの記録データが見つかったため、読み取り専用で表示しています。',
        );
        return store;
      }
      unknownFutureVersion = false;
      corruptionUnbacked = false;
      // Pure read: derive settled view without mutating storage during render/tab sync.
      const active = getActiveProfile(store);
      const settled = settleWeeks(active);
      return withActiveProfile(store, settled);
    } catch {
      // Preserve any existing pre-import backup by writing corrupted payloads to a separate key.
      const backupKey = safeGet(STORAGE_KEYS.storeV2Backup)
        ? `${STORAGE_KEYS.storeV2Backup}:corrupt`
        : STORAGE_KEYS.storeV2Backup;
      if (safeSet(backupKey, raw)) {
        const fresh = createEmptyStore();
        safeSet(STORAGE_KEYS.storeV2, JSON.stringify(fresh));
        return fresh;
      }
      corruptionUnbacked = true;
      showStorageWarning(
        '※ 記録データの読み込みに失敗しました。元のデータを守るため、上書きせず表示しています。',
      );
      return createEmptyStore();
    }
  }

  if (safeGet(STORAGE_KEYS.v1Migrated) !== '1') {
    const { hasAny, snapshot } = readV1Snapshot();
    if (hasAny) {
      const migrated = migrateV1ToV2(snapshot);
      if (safeSet(STORAGE_KEYS.storeV2, JSON.stringify(migrated))) {
        safeSet(STORAGE_KEYS.v1Migrated, '1');
      }
      return migrated;
    }
  }

  return createEmptyStore();
}

function updateProfile(
  updater: (profile: AiZemiProfileV2) => AiZemiProfileV2,
): { ok: boolean; store: AiZemiStoreV2; profile: AiZemiProfileV2 } {
  const currentStore = loadStore();
  const currentProfile = getActiveProfile(currentStore);
  if (unknownFutureVersion || corruptionUnbacked) {
    return { ok: false, store: currentStore, profile: currentProfile };
  }
  const nextProfile = updater(currentProfile);
  const nextStore = withActiveProfile(currentStore, nextProfile);
  const ok = safeSet(STORAGE_KEYS.storeV2, JSON.stringify(nextStore));
  return { ok, store: ok ? nextStore : currentStore, profile: ok ? nextProfile : currentProfile };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function launchConfetti(): void {
  if (prefersReducedMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'az-confetti-layer';
  layer.setAttribute('aria-hidden', 'true');
  const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6'];
  for (let i = 0; i < 24; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'az-confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
    piece.style.setProperty('--az-drift', `${Math.round((Math.random() - 0.5) * 140)}px`);
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1700);
}

function showToast(message: string, options: { celebrate?: boolean } = {}): void {
  let toast = document.querySelector<HTMLElement>('.az-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'az-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    const host = document.querySelector('.az-lesson-notice') ?? document.body;
    host.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('az-toast--visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast?.classList.remove('az-toast--visible');
  }, 5200);

  if (options.celebrate) {
    launchConfetti();
  }
}

function renderManapikoFace(mood: ManapikoMood): void {
  const faceSvg: Record<ManapikoMood, string> = {
    normal: `
      <circle cx="25" cy="30" r="3.6" fill="#fef08a"/>
      <circle cx="39" cy="30" r="3.6" fill="#fef08a"/>
      <circle cx="26" cy="29" r="1.2" fill="#0f172a"/>
      <circle cx="40" cy="29" r="1.2" fill="#0f172a"/>
      <circle cx="20" cy="35" r="2.2" fill="#fda4af" opacity="0.7"/>
      <circle cx="44" cy="35" r="2.2" fill="#fda4af" opacity="0.7"/>
      <path d="M27 38 Q32 42 37 38" stroke="#5eead4" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    `,
    happy: `
      <path d="M21 30 Q25 25 29 30" stroke="#fef08a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <path d="M35 30 Q39 25 43 30" stroke="#fef08a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <circle cx="20" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <circle cx="44" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <path d="M26 37 Q32 44 38 37" stroke="#5eead4" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
    spark: `
      <polygon points="25,25 26.8,29 31,30 26.8,31.2 25,35 23.2,31.2 19,30 23.2,29" fill="#fde047"/>
      <polygon points="39,25 40.8,29 45,30 40.8,31.2 39,35 37.2,31.2 33,30 37.2,29" fill="#fde047"/>
      <path d="M27 39 Q32 43 37 39" stroke="#5eead4" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    `,
    surprised: `
      <circle cx="25" cy="30" r="4" fill="#fef08a"/>
      <circle cx="39" cy="30" r="4" fill="#fef08a"/>
      <circle cx="32" cy="39" r="3" fill="#5eead4"/>
    `,
    cheer: `
      <circle cx="25" cy="29" r="3.6" fill="#fef08a"/>
      <circle cx="39" cy="29" r="3.6" fill="#fef08a"/>
      <circle cx="20" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <circle cx="44" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <path d="M25 37 Q32 44 39 37" stroke="#fde047" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
  };

  document.querySelectorAll<SVGElement>('[data-az-manapiko-face]').forEach((g) => {
    g.innerHTML = faceSvg[mood] ?? faceSvg.normal;
  });
  const moodEmoji: Record<ManapikoMood, string> = {
    normal: '😊',
    happy: '✨',
    spark: '💡',
    cheer: '🎉',
    surprised: '😮',
  };
  document.querySelectorAll<HTMLElement>('[data-az-manapiko-mood]').forEach((el) => {
    el.textContent = moodEmoji[mood] ?? moodEmoji.normal;
  });
}

interface ManapikoReply {
  text: string;
  mood: ManapikoMood;
  link?: { href: string; label: string };
}

function getManapikoReply(
  profile: AiZemiProfileV2,
  unit: DerivedCurriculumUnit | null,
  topic?: string,
): ManapikoReply {
  if (topic === 'rest') {
    return { mood: 'happy', text: 'ひと休みしよう。お休みしても星はへらないよ。またやりたくなったら、ここで会おうね。' };
  }
  if (!unit) {
    return {
      mood: 'cheer',
      text: topic === 'tip'
        ? 'お気に入りの問題を一つえらんで、答えの理由をまなピコに教えるつもりで話してみよう。'
        : 'ぜんぶの単元をマスターしたね！　もう一度やってみたいのはどれかな？',
      link: { href: '#az-all', label: '単元をえらぶ' },
    };
  }
  const resume = unit.status === 'in_progress';
  const link = { href: studyHref(unit), label: resume ? `${unit.title}のつづきへ` : `${unit.title}へ` };
  if (topic === 'tip') return { mood: 'spark', text: ISLAND_TIPS[unit.categoryId], link };
  if (resume) {
    if (unit.missionId && unit.totalQuestions > 0 && unit.solvedCount === unit.totalQuestions) {
      const task = unit.missionId.startsWith('sim:')
        ? 'つぎは実験のクリアをめざそう！'
        : '気づいたことを思い出して、ふり返りスタンプをえらぼう。';
      return { mood: 'happy', text: 'クイズはぜんぶ正解！　' + task, link };
    }
    if (topic === 'next') {
      return { mood: 'cheer', text: 'この単元がとちゅうだよ。わかるところから、ひとつずつ進めてみよう。', link };
    }
    const progress = unit.solvedCount > 0 ? `${unit.totalQuestions}問のうち${unit.solvedCount}問に正解したよ。` : '';
    return { mood: 'happy', text: `${progress}前にとりくんだ単元のつづき、いっしょにやってみようか？`, link };
  }
  if (topic === 'next') {
    return { mood: 'cheer', text: 'この単元はどうかな？　ほかの島から始めてもいいよ。', link };
  }
  const badges = deriveBadges(profile);
  const unlocked = badges.filter((b) => b.level >= 1).length;
  const streak = deriveStreakSummary(profile);
  const flavor = THEME_FLAVOR[profile.settings.theme] ?? THEME_FLAVOR.lab;

  if (unlocked === 0) {
    return {
      mood: 'normal',
      text: flavor.greeting,
    };
  }
  if (unlocked === MISSION_AREAS.length) {
    return {
      mood: 'spark',
      text: `すごい！${flavor.worldName}の5つの島をぜんぶ探検したよ！ちがう日に復習するとバッジが Lv.4 まで育つよ！`,
    };
  }
  if (streak.achievedThisWeek) {
    return {
      mood: 'happy',
      text: `今週は ${streak.activeDaysThisWeek}日 とりくめたね！もう目標クリアだよ。すきな実験をのんびり楽しもう！`,
    };
  }
  return {
    mood: 'cheer',
    text: `いま ${unlocked}つのバッジが光ってるよ！今週は ${streak.activeDaysThisWeek}日 とりくめたね。つぎはどの島にする？`,
  };
}

function showManapikoReply(reply: ManapikoReply): void {
  const message = document.querySelector<HTMLElement>('[data-az-labot-msg]');
  if (message && message.textContent !== reply.text) message.textContent = reply.text;
  const link = document.querySelector<HTMLAnchorElement>('[data-az-talk-link]');
  if (link) {
    link.hidden = !reply.link;
    if (reply.link) {
      link.href = reply.link.href;
      const label = reply.link.label + ' →';
      if (link.textContent !== label) link.textContent = label;
    }
  }
  renderManapikoFace(reply.mood);
}

function applyTheme(theme: ThemeId): void {
  const flavor = THEME_FLAVOR[theme] ?? THEME_FLAVOR.lab;
  document.querySelectorAll<HTMLElement>('.az-shell').forEach((shell) => {
    shell.setAttribute('data-az-theme', theme);
  });
  document.querySelectorAll<HTMLElement>('[data-az-theme-kicker]').forEach((el) => {
    el.textContent = flavor.kicker;
  });
  document.querySelectorAll<HTMLButtonElement>('[data-az-theme-btn]').forEach((btn) => {
    const active = btn.getAttribute('data-az-theme-btn') === theme;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('az-theme-btn--active', active);
  });
}

function applyGradeBand(band: GradeBand): void {
  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    const active = btn.getAttribute('data-az-grade-btn') === band;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('az-grade-btn--active', active);
  });
  document.querySelectorAll<HTMLElement>('[data-az-band]').forEach((el) => {
    const target = el.getAttribute('data-az-band');
    el.hidden = !(target === band || target === 'all');
  });
  document.querySelectorAll<HTMLElement>('[data-az-band-label]').forEach((el) => {
    el.textContent = band === '3-4' ? '3〜4年生（たんけん）' : '5〜6年生（けんきゅう）';
  });
}

function studyHref(unit: DerivedCurriculumUnit | null): string {
  if (!unit?.href) return '#az-all';
  if (unit.status !== 'in_progress') return unit.href;
  // Resolve progress on the destination device. The fragment identifies only the unit.
  return unit.href.split('#')[0] + '#resume-' + unit.id;
}

function pendingExperiment(unit: DerivedCurriculumUnit): boolean {
  return Boolean(unit.missionId?.startsWith('sim:') && !unit.missionDone);
}

function remainingActivity(unit: DerivedCurriculumUnit): string {
  if (pendingExperiment(unit)) return '実験に挑戦';
  if (unit.missionId && !unit.missionDone && !unit.nextQuestionId) return 'ふり返りスタンプ';
  return '';
}

function nextStepMessage(unit: DerivedCurriculumUnit | null): string {
  if (!unit) return 'ぜんぶマスター！　好きな単元をもう一度やってみよう。';
  if (unit.status !== 'in_progress') return '気になる問題からやってみよう。';
  if (pendingExperiment(unit)) return 'つづきは実験だよ。';
  if (!unit.nextQuestionId) return 'つづきはふり返りだよ。';
  const index = unit.questionIds?.indexOf(unit.nextQuestionId) ?? -1;
  return index >= 0 && unit.totalQuestions > 1 ? `つづきは${index + 1}問目からだよ。` : 'つづきはクイズだよ。';
}

function renderStudyStart(unit: DerivedCurriculumUnit | null): void {
  const root = document.querySelector('[data-az-study]');
  const link = root?.querySelector<HTMLAnchorElement>('[data-az-study-link]');
  if (!root || !link) return;

  const resume = unit?.status === 'in_progress';
  const progress = resume && (remainingActivity(unit) || `${unit.solvedCount} / ${unit.totalQuestions}問 正解`);
  root.querySelector('[data-az-study-label]')!.textContent =
    resume ? `とちゅうの単元　${progress}` : unit ? 'きょうのおすすめ' : '全単元マスター！';
  root.querySelector('h2')!.textContent = unit?.title ?? 'もう一度、どの島に行く？';
  root.querySelector('p')!.textContent = unit?.shortDesc ?? '気になる単元をえらんで、もう一度やってみよう。';
  link.href = studyHref(unit);
  link.querySelector('span')!.textContent = resume ? 'つづきから' : unit ? 'はじめる' : '単元をえらぶ';
}

function islandNavigation(categories: DerivedCurriculumCategory[], index: number) {
  const nav = document.createElement('nav');
  nav.className = 'az-island-nav';
  nav.setAttribute('aria-label', `${categories[index].name}から移動`);
  const previous = categories.at(index - 1)!;
  const next = categories[(index + 1) % categories.length];
  for (const [href, label, name] of [
    [`#island-${previous.id}`, '← 前の島', previous.name],
    ['#az-atlas', '島の地図', ''],
    [`#island-${next.id}`, '次の島 →', next.name],
  ]) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    if (name) link.setAttribute('aria-label', `${label}　${name}`);
    nav.append(link);
  }
  return nav;
}

function renderIslandLink(
  category: DerivedCurriculumCategory,
  suggestion: DerivedCurriculumUnit | null,
  cleared: boolean,
  review: boolean,
) {
  const selected = suggestion?.categoryId === category.id;
  document.querySelector(`[data-az-pin="${category.id}"]`)?.toggleAttribute('data-suggested', selected);
  const link = document.querySelector(`[data-az-island="${category.id}"]`);
  if (!link) return;
  link.toggleAttribute('data-mastered', cleared);
  link.toggleAttribute('data-suggested', selected);
  const guide = link.querySelector('[data-az-island-guide]');
  if (guide) guide.textContent = selected ? (suggestion?.status === 'in_progress' ? 'つづき' : 'おすすめ') : '';
  const count = link.querySelector('[data-az-island-count]');
  if (count) count.textContent = `${category.masteredCount} / ${category.availableCount}`;
  for (const unit of category.units) {
    link.querySelector(`[data-az-segment="${unit.id}"]`)?.setAttribute('data-state', unit.status);
  }
  const status = link.querySelector('[data-az-map-status]');
  if (status) {
    const complete = category.availableCount > 0 && category.masteredCount === category.availableCount;
    const label = complete ? '全単元マスター' : cleared ? 'クリア' : '';
    const partial = !selected && category.units.some(unit => unit.status === 'in_progress');
    status.textContent = [label, partial && 'とちゅう', review && '復習'].filter(Boolean).join('・');
  }
}

function renderIslandShortcut(category: DerivedCurriculumCategory, goal: DerivedCurriculumUnit | null) {
  const link = document.querySelector<HTMLAnchorElement>(`[data-az-island-next="${category.id}"]`);
  if (!link) return;
  if (!goal?.href) {
    link.hidden = true;
    link.removeAttribute('href');
    link.removeAttribute('aria-label');
    link.textContent = '';
    return;
  }
  const action = goal.status === 'in_progress' ? 'つづきから始める' : 'はじめる';
  link.href = studyHref(goal);
  link.textContent = goal.title;
  link.setAttribute('aria-label', `${category.name}　${goal.title}を${action}`);
  link.hidden = false;
}

function updateIslandGoal(link: HTMLAnchorElement, unit: DerivedCurriculumUnit | null) {
  link.hidden = !unit?.href;
  if (!unit?.href) {
    link.removeAttribute('href');
    link.replaceChildren();
    return;
  }
  link.href = studyHref(unit);
  const action = document.createElement('strong');
  action.textContent = unit.status === 'in_progress' ? 'つづきから' : 'つぎの単元';
  const title = document.createElement('span');
  title.textContent = unit.title;
  link.replaceChildren(action, title);
}

function lessonJump(label: string, target: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => {
    let destination = target;
    // Keep the expanded reading mode. Review links would start a new attempt.
    if (target.matches('.az-practice-number')) {
      const problem = document.getElementById(target.getAttribute('aria-controls') ?? '');
      if (!problem || target.parentElement?.querySelector('[aria-current]')) {
        target.click();
        return;
      }
      destination = problem;
    }
    destination.tabIndex = -1;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  });
  return button;
}

function lessonQuestion(id: string) {
  return document.querySelector<HTMLElement>(`.az-practice-number[data-az-question-id="${id}"]`)
    ?? document.querySelector<HTMLElement>(`[data-quiz-id="${id}"]`);
}

function lessonMission(unit: DerivedCurriculumUnit) {
  const mission = unit.missionId;
  if (!mission) return null;
  if (!mission.startsWith('sim:')) {
    return document.querySelector<HTMLElement>(`[data-az-complete-box="${mission}"]`);
  }
  return document.querySelector<HTMLElement>(`[data-az-lab="${mission.slice(4)}"]`)
    ?? document.getElementById(`step-${unit.step}`);
}

function lessonChecks(unit: DerivedCurriculumUnit, multiple: boolean) {
  const row = document.createElement('div');
  row.setAttribute('role', 'group');
  const name = document.createElement('strong');
  name.textContent = multiple ? `Step ${unit.step}` : 'この単元';
  row.setAttribute('aria-label', `${name.textContent}　${unit.title}`);
  row.append(name);
  if (unit.status === 'mastered') {
    row.append('★ マスター！');
    return row;
  }

  const question = unit.nextQuestionId;
  if (question) {
    const target = lessonQuestion(question);
    if (!unit.missionId) row.append(`${unit.solvedCount} / ${unit.totalQuestions}問 正解`);
    if (target) {
      const label = target.matches('.az-practice-number') ? `${target.textContent}問目へ` : 'クイズへ';
      row.append(lessonJump(label, target));
    }
  } else if (unit.totalQuestions) {
    row.append('✓ 全問正解');
  }

  const mission = unit.missionId;
  if (mission) {
    const lab = mission.startsWith('sim:');
    const target = lessonMission(unit);
    if (unit.missionDone) row.append(lab ? '✓ 実験クリア' : '✓ スタンプ');
    else if (target) row.append(lessonJump(lab ? '実験へ' : 'ふり返りへ', target));
  }
  return row;
}

function onCurrentPage(unit: DerivedCurriculumUnit) {
  const path = location.pathname.endsWith('/') ? location.pathname : location.pathname + '/';
  return unit.href?.split('#')[0] === path;
}

function revealStudyLink(profile: AiZemiProfileV2) {
  const id = location.hash.slice(1);
  if (!id.startsWith('resume-') || document.getElementById(id)) return;
  const unit = deriveCurriculumProgress(profile).categories.flatMap(cat => cat.units)
    .find(entry => onCurrentPage(entry) && id === 'resume-' + entry.id);
  if (!unit?.href) return;

  const start = unit.href.split('#')[1] ?? '_top';
  if (unit.status !== 'in_progress') {
    document.getElementById(start)?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    return;
  }

  let target: HTMLElement | null;
  if (pendingExperiment(unit)) {
    target = lessonMission(unit);
    // The lab's numbered instructions give the goal before the controls.
    const steps = target?.previousElementSibling;
    if (target?.hasAttribute('data-az-lab') && steps instanceof HTMLOListElement) target = steps;
  } else if (unit.nextQuestionId) {
    const question = lessonQuestion(unit.nextQuestionId);
    const practice = question?.closest<HTMLElement>('.az-practice');
    if (question?.matches('.az-practice-number:not([aria-current])')) question.click();
    target = practice ?? question;
  } else {
    // Some lessons have a paper activity between the quiz and the stamp.
    target = document.querySelector<HTMLElement>('[data-az-reflection]') ?? lessonMission(unit);
  }
  if (!target) return;
  document.querySelector('.az-resume')?.remove();
  const banner = document.createElement('div');
  banner.className = 'az-resume';
  banner.id = id;
  banner.tabIndex = -1;
  const label = document.createElement('span');
  label.textContent = 'つづき';
  const title = document.createElement('strong');
  title.textContent = unit.title;
  const intro = document.createElement('a');
  intro.href = '#' + (target.id === start ? '_top' : start);
  intro.textContent = 'はじめから読む ↑';
  banner.append(label, title, intro);
  target.before(banner);
  banner.focus({ preventScroll: true });
  banner.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function renderLessonRoute(profile: AiZemiProfileV2, categories: DerivedCurriculumCategory[]) {
  let route = document.querySelector<HTMLElement>('.az-lesson-route');
  const fallback = document.querySelector<HTMLAnchorElement>('.az-shell > .az-cta:not(.az-cta--secondary)');
  if (!route && !fallback) return;

  const island = categories.find(category => category.units.some(onCurrentPage));
  if (!island) return;

  if (!route && fallback) {
    route = document.createElement('nav');
    route.className = 'az-lesson-route';
    route.setAttribute('aria-label', 'このあとの学習');
    route.innerHTML = `
      <div class="az-lesson-heading">
        <svg viewBox="0 0 160 128" aria-hidden="true">
          <use href="/images/ai-zemi/islands.svg#land"/>
          <use href="/images/ai-zemi/islands.svg#${island.id}"/>
        </svg>
        <strong>${island.name}</strong>
        <span data-az-lesson-total></span>
      </div>
      <div class="az-lesson-checks"></div>
      <a class="az-island-goal"></a>
      <p hidden>のこりの単元は、このページにあるよ。</p>
      <div class="az-lesson-links">
        <a href="/ai-zemi/#island-${island.id}">単元一覧</a>
        <a href="/ai-zemi/#az-atlas">島の地図</a>
      </div>`;
    const other = fallback.parentElement!.querySelector(':scope > .az-cta--secondary');
    if (other) {
      other.classList.remove('az-cta', 'az-cta--secondary');
      route.querySelector('.az-lesson-links')!.append(other);
    }
    const notice = document.createElement('div');
    notice.className = 'az-lesson-notice';
    fallback.replaceWith(notice, route);
  }
  if (!route) return;

  // A Day page can cover two steps. Continue beyond both, then revisit earlier gaps.
  const units = island.units;
  const current = units.filter(onCurrentPage);
  route.querySelector('.az-lesson-checks')!.replaceChildren(...current.map(unit => lessonChecks(unit, current.length > 1)));
  const index = units.findIndex(onCurrentPage);
  const others = [...units.slice(index + 1).filter(unit => !onCurrentPage(unit)), ...units.slice(0, index)];
  const goal = deriveStudySuggestion(profile, { ...island, units: others });
  updateIslandGoal(route.querySelector<HTMLAnchorElement>('.az-island-goal')!, goal);
  const complete = island.masteredCount === island.availableCount;
  route.querySelector('p')!.hidden = complete || Boolean(goal);
  route.querySelector('[data-az-lesson-total]')!.textContent =
    complete ? '★ 全単元マスター！' : `${island.masteredCount} / ${island.availableCount} 単元マスター`;
}

function remainingUnitsFilter(category: DerivedCurriculumCategory, grid: HTMLElement, checked: boolean) {
  const label = document.createElement('label');
  label.className = 'az-remaining';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.setAttribute('aria-controls', grid.id);
  label.append(input, `のこり${category.availableCount - category.masteredCount}単元だけ見る`);
  const hideable = grid.querySelectorAll<HTMLElement>('.az-unit-card--mastered, .az-unit-card--upcoming');
  const apply = () => hideable.forEach(card => { card.hidden = input.checked; });
  input.addEventListener('change', apply);
  apply();
  return label;
}

function renderWeekCalendar(profile: AiZemiProfileV2, week: ReturnType<typeof deriveStreakSummary>) {
  const calendar = document.querySelector<HTMLElement>('[data-az-week-calendar]');
  if (!calendar) return;
  const total = document.querySelector('[data-az-week-total]');
  const goal = document.querySelector('[data-az-week-goal]');
  if (total) total.textContent = `今週は${week.activeDaysThisWeek}日`;
  if (goal) goal.textContent = week.achievedThisWeek ? '★ 目標クリア！' : `目標は週${week.goalDays}日`;
  const today = localDateKey();
  const days = Array.from('月火水木金土日', (weekday, index) => {
    const key = addDaysToKey(week.currentWeekKey, index);
    const [, month, day] = key.split('-').map(Number);
    const active = Boolean(profile.streak.activityLog[key]?.length);
    const item = document.createElement('li');
    item.classList.toggle('is-active', active);
    if (key === today) item.setAttribute('aria-current', 'date');
    item.setAttribute('aria-label', `${month}月${day}日 ${weekday}曜日${active ? '、とりくんだ日' : ''}`);
    const date = document.createElement('time');
    date.dateTime = key;
    date.textContent = `${month}/${day}`;
    const mark = document.createElement('strong');
    mark.textContent = active ? '✓' : '·';
    item.append(weekday, mark, date);
    return item;
  });
  calendar.replaceChildren(...days);
}

function reviewDestination(item: Pick<ReviewQueueItem, 'questionId' | 'area'>, units: DerivedCurriculumUnit[]) {
  const inlineQ = CHALLENGE_BANK.find(q => !q.unscored && q.id === item.questionId);
  const unit = units.find(entry => entry.questionIds?.includes(item.questionId));
  const number = unit?.questionIds && unit.questionIds.length > 1
    ? `${unit.questionIds.indexOf(item.questionId) + 1}問目` : '';
  const page = inlineQ ? '/ai-zemi/' : unit?.href?.split('#')[0];
  const href = page ? page + '#review-' + item.questionId : undefined;
  const title = unit?.title ?? inlineQ?.tag ?? AREA_TITLES[item.area] ?? 'ウォームアップ問題';
  return { inlineQ, number, href, title };
}

function reviewedToday(profile: AiZemiProfileV2) {
  const today = localDateKey();
  // Count each question once, even when the daily XP limit has been reached.
  return Object.entries(profile.questions)
    .filter(([id, record]) => !id.startsWith('legacy:') && record.reviewCorrectDates.includes(today))
    .map(([questionId, record]) => ({ questionId, area: record.area }));
}

function renderReviewRecap(profile: AiZemiProfileV2, units: DerivedCurriculumUnit[]) {
  const recap = document.querySelector<HTMLDetailsElement>('[data-az-review-recap]');
  if (!recap) return;
  const completed = reviewedToday(profile);
  recap.hidden = completed.length === 0;
  if (recap.hidden) recap.open = false;
  recap.querySelector('strong')!.textContent = recap.hidden ? '' : `${completed.length}問`;
  const groups = new Map<string, number>();
  for (const item of completed) {
    const { title, inlineQ } = reviewDestination(item, units);
    const name = inlineQ ? `ミニクイズ・${title}` : title;
    groups.set(name, (groups.get(name) ?? 0) + 1);
  }
  recap.querySelector('ul')!.replaceChildren(...Array.from(groups, ([name, count]) => {
    const row = document.createElement('li');
    const total = document.createElement('span');
    total.textContent = `${count}問`;
    row.append(name, total);
    return row;
  }));
}

// A word problem offered for review shows the same story with new numbers when a safe generator exists (T361).
function applyReviewVariant(problem: HTMLElement, questionId: string) {
  const word = problem.querySelector<HTMLElement>('.az-word');
  const quiz = word?.querySelector<HTMLElement>('.quiz-container');
  if (!word || !quiz || word.dataset.azVariant) return;
  const variant = generateWordVariant(questionId, variantSeed(questionId, localDateKey()));
  const buttons = quiz.querySelectorAll<HTMLButtonElement>('.quiz-choice');
  const body = word.querySelector<HTMLElement>(':scope > p');
  const hints = word.querySelectorAll<HTMLElement>(':scope > details > p');
  if (!variant || !body || hints.length < 3 || buttons.length !== variant.choices.length) return;
  word.dataset.azVariant = 'true';

  body.replaceChildren(...variant.body.map(part => {
    if (typeof part === 'string') return document.createTextNode(part);
    const ruby = document.createElement('ruby');
    const rt = document.createElement('rt');
    rt.textContent = part[1];
    ruby.append(part[0], rt);
    return ruby;
  }));
  hints[0].textContent = variant.focus;
  hints[1].textContent = variant.draw;
  hints[2].textContent = variant.equation;

  const strip = word.querySelector<HTMLElement>('.az-strip');
  if (strip && variant.strip) {
    const { whole, parts } = variant.strip;
    strip.querySelector('.az-strip-whole')!.textContent = whole;
    strip.querySelector('.az-strip-parts')!.replaceChildren(...parts.map(label => {
      const span = document.createElement('span');
      span.textContent = label;
      return span;
    }));
    strip.setAttribute('aria-label', `線分図。${whole}。同じ長さの${parts.length}つに分けて、左から${parts.join('、')}。`);
  }
  const line = word.querySelector<HTMLElement>('.az-dnl');
  const ticks = line?.querySelectorAll<HTMLElement>('.az-dnl-tick');
  if (line && ticks && variant.line && ticks.length === variant.line.ticks.length) {
    const top = line.querySelector('.az-dnl-name--top')?.textContent ?? '';
    const bottom = line.querySelector('.az-dnl-name--bottom')?.textContent ?? '';
    variant.line.ticks.forEach(([at, upper, lower], i) => {
      ticks[i].style.setProperty('--az-at', String(at));
      const [upperEl, lowerEl] = ticks[i].querySelectorAll('b');
      upperEl.textContent = upper;
      lowerEl.textContent = lower;
      upperEl.classList.toggle('az-dnl-unknown', /[？?□]/.test(upper));
      lowerEl.classList.toggle('az-dnl-unknown', /[？?□]/.test(lower));
    });
    line.setAttribute('aria-label', `二本の数直線。上は${top}、下は${bottom}。` +
      variant.line.ticks.map(([, upper, lower]) => `${bottom}が${lower}のとき、${top}は${upper}。`).join(''));
  }

  quiz.dataset.answer = String(variant.answer);
  buttons.forEach((button, i) => {
    button.textContent = variant.choices[i];
    button.disabled = false;
    button.classList.remove('correct', 'incorrect');
  });
  const explanation = quiz.querySelector<HTMLElement>('.quiz-explanation');
  if (explanation) {
    explanation.textContent = variant.explanation;
    explanation.hidden = true;
  }
  const feedback = quiz.querySelector<HTMLElement>('.quiz-feedback');
  if (feedback) {
    feedback.hidden = true;
    feedback.replaceChildren();
  }
  const note = document.createElement('p');
  note.className = 'az-variant-note';
  note.textContent = '復習用に、数字をかえた問題だよ。考え方は同じ。';
  word.prepend(note);
}

function renderReviewRoute(profile: AiZemiProfileV2, categories: DerivedCurriculumCategory[]) {
  const previous = document.querySelector<HTMLElement>('.az-review-route');
  const target = location.hash.startsWith('#review-') ? document.getElementById(location.hash.slice(1)) : null;
  if (!target?.matches('.az-problem, .quiz-container')) {
    previous?.remove();
    return;
  }
  const id = target.id.slice('review-'.length);
  const queue = deriveReviewQueue(profile);
  const pending = queue.some(item => item.questionId === id);
  if (pending) applyReviewVariant(target, id);
  // Only announce completion for a review that was offered in this view.
  if (!pending && (previous?.parentElement !== target || profile.questions[id]?.lastCorrectAt !== localDateKey())) {
    previous?.remove();
    return;
  }

  const route = previous ?? document.createElement('nav');
  route.className = 'az-review-route';
  route.setAttribute('aria-label', 'きょうの復習');
  const heading = document.createElement('strong');
  heading.textContent = 'きょうの復習';
  const back = document.createElement('a');
  back.href = '/ai-zemi/#az-review-title';
  back.textContent = '復習の一覧へ';
  route.replaceChildren(heading, back);
  target.append(route);
  if (pending) return;

  const status = document.createElement('strong');
  status.textContent = '✓ 復習できたね！';
  heading.after(status);
  if (queue.length) {
    const next = reviewDestination(queue[0], categories.flatMap(category => category.units));
    if (next.href) {
      const link = document.createElement('a');
      link.className = 'az-review-next';
      link.href = next.href;
      const label = document.createElement('small');
      label.textContent = ['つぎの復習', next.inlineQ ? 'ミニクイズ' : next.number].filter(Boolean).join(' ・ ');
      link.append(label, next.title);
      route.append(link);
    } else {
      status.textContent = `つぎは「${next.title}」`;
    }
  } else {
    const count = reviewedToday(profile).length;
    status.textContent = count ? `✓ きょうの復習　${count}問クリア` : '✓ きょうの復習はここまで';
    back.textContent = 'つぎの一歩へ';
  }
}

function selectInlineReview(list: Element, selected: HTMLElement | null) {
  list.querySelectorAll('.az-review-item').forEach(item => {
    const panel = item.querySelector<HTMLElement>('.az-review-inline');
    const button = item.querySelector<HTMLButtonElement>('[aria-expanded]');
    if (!panel || !button) return;
    const open = item === selected;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'とじる' : 'いま解く ▶';
  });
  if (!selected) return;
  const result = document.querySelector<HTMLElement>('[data-az-review-result]');
  if (result) result.hidden = true;
  // Closing a taller question above this one can move it out of view.
  selected.querySelector<HTMLElement>('.az-spark-q')?.focus({ preventScroll: true });
  selected.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function revealInlineReview() {
  if (!location.hash.startsWith('#review-')) return;
  const list = document.querySelector('[data-az-review-list]');
  if (!list) return;
  // A bookmark may refer to a question that has already left the review list.
  const question = document.getElementById(location.hash.slice(1));
  const item = question?.closest<HTMLElement>('.az-review-item');
  if (item && list.contains(item)) {
    selectInlineReview(list, item);
  } else {
    selectInlineReview(list, null);
    const heading = document.querySelector<HTMLElement>('[data-az-review-heading]');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }
}

function showInlineReviewResult(result: HTMLElement, question: SparkQuestion, points: number) {
  const prompt = document.createElement('p');
  prompt.textContent = question.q;
  const answer = document.createElement('strong');
  answer.textContent = `★ 正解！ ${question.choices[question.answer]}`;
  appendPointsBadge(answer, points);
  const explanation = document.createElement('p');
  explanation.textContent = question.explain;
  result.replaceChildren(prompt, answer, explanation);
  result.hidden = false;
  result.focus({ preventScroll: true });
  result.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function renderSeaZukan(profile: AiZemiProfileV2): void {
  const entries = seaZukanEntries(profile);
  const metCount = entries.filter((e) => e.met).length;
  document.querySelectorAll<HTMLElement>('[data-az-sea-zukan]').forEach((zukan) => {
    // The 図鑑 itself is a discovery: it appears once the first creature has been met.
    zukan.hidden = metCount === 0;
    const count = zukan.querySelector<HTMLElement>('[data-az-zukan-count]');
    if (count) count.textContent = `${metCount} / ${entries.length}`;
    entries.forEach((entry) => {
      const slot = zukan.querySelector<HTMLElement>(`[data-az-zukan-slot="${entry.name}"]`);
      if (!slot) return;
      slot.classList.toggle('az-zukan-slot--met', entry.met);
      slot.querySelector('.az-zukan-icon')!.textContent = entry.met ? SEA_VISITOR_ICONS[entry.name] : '？';
      slot.querySelector('.az-zukan-name')!.textContent = entry.met
        ? entry.name + (entry.observed ? ' ★' : '')
        : 'まだ会っていない';
      slot.querySelector('.az-zukan-note')!.textContent = entry.met
        ? '見るところ：' + entry.clue
        : '';
    });
  });
}

// Saves a sea creature that came to the map or was observed, and says so when it is new to the 図鑑.
function recordVisitor(name: string, event: SeaVisitorEvent): void {
  const before = getActiveProfile(loadStore());
  const wasMet = Boolean(before.seaLog?.[name as keyof NonNullable<typeof before.seaLog>]);
  const { profile, ok } = updateProfile((p) => recordSeaVisitor(p, name, event));
  if (!ok) return;
  renderSeaZukan(profile);
  if (!wasMet) {
    const icon = SEA_VISITOR_ICONS[name as keyof typeof SEA_VISITOR_ICONS] ?? '';
    showToast(`${icon} ${name}が海の生き物図鑑にのったよ！`);
  }
}

function renderAll(profile: AiZemiProfileV2): void {
  applyTheme(profile.settings.theme);
  applyGradeBand(profile.settings.gradeBand);
  renderSound(profile);
  renderPractice(profile);
  renderSeaZukan(profile);

  const badges = deriveBadges(profile);
  const badgeMap = new Map(badges.map((b) => [b.area, b]));
  const completedCount = badges.filter((b) => b.level >= 1).length;
  const streak = deriveStreakSummary(profile);
  const isLower = profile.settings.gradeBand === '3-4';

  const curriculum = deriveCurriculumProgress(profile);
  const suggestion = deriveStudySuggestion(profile, curriculum);
  renderLessonRoute(profile, curriculum.categories);
  renderReviewRoute(profile, curriculum.categories);
  renderWeekCalendar(profile, streak);
  const mastered = document.querySelector('[data-az-mastered-total]');
  if (mastered) mastered.textContent = `${curriculum.masteredCount} / ${curriculum.availableCount}単元`;
  renderStudyStart(suggestion);
  const growth = deriveManapikoGrowth(profile, curriculum);
  document.querySelectorAll<HTMLElement>('[data-az-manapiko-btn]').forEach(btn => {
    btn.dataset.stage = String(growth.stage);
    btn.querySelector('[data-az-sprout]')?.setAttribute('href', '#az-plant-' + growth.stage);
  });
  document.querySelectorAll<HTMLElement>('[data-az-growth-step]').forEach((step, index) => {
    step.classList.toggle('is-grown', index < growth.stage);
    if (index + 1 === growth.stage) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  document.querySelectorAll<HTMLElement>('[data-az-growth]').forEach(el => {
    const text = `今は「${growth.name}」　★ ${growth.stars}こ`;
    if (el.textContent !== text) el.textContent = text;
  });
  document.querySelectorAll<HTMLElement>('[data-az-growth-goal]').forEach(el => {
    const text = growth.next ? `あと${growth.next.min - growth.stars}こで「${growth.next.name}」` : '星の花がさいたよ！';
    if (el.textContent !== text) el.textContent = text;
  });
  document.querySelectorAll<HTMLElement>('.az-topbar').forEach(nav => {
    let link = nav.querySelector<HTMLAnchorElement>('.az-growth-link');
    if (!link) {
      link = document.createElement('a');
      link.className = 'az-growth-link';
      link.href = '/ai-zemi/#manapiko';
      nav.append(link);
    }
const caption = document.createElement('small');
caption.textContent = 'まなピコの育ち';
const stage = document.createElement('span');
stage.textContent = `いまは「${growth.name}」・★ ${growth.stars}こ`;
link.replaceChildren(caption, stage);
  });

  document.querySelectorAll<HTMLElement>('[data-az-progress-count]').forEach((el) => {
    el.textContent = `${completedCount} / ${MISSION_AREAS.length}`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-progress-bar]').forEach((el) => {
    const ratio = curriculum.availableCount > 0 ? curriculum.masteredCount / curriculum.availableCount : 0;
    el.style.width = `${Math.round(ratio * 100)}%`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-xp-total]').forEach((el) => {
    el.textContent = `${profile.points.totalEarned} XP`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-week-days]').forEach((el) => {
    el.textContent = `${streak.activeDaysThisWeek} / ${streak.goalDays}日`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-week-streak]').forEach((el) => {
    el.textContent = `${streak.consecutiveWeeks}週`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-rest-tickets]').forEach((el) => {
    el.textContent = `${streak.restTickets}枚`;
  });

  if (document.querySelector('[data-az-labot-msg]')) {
    const selected = document.querySelector<HTMLElement>('[data-az-topic][aria-pressed="true"]');
    showManapikoReply(getManapikoReply(profile, suggestion, selected?.dataset.azTopic));
  }

  const mapProgress = deriveMapProgress(profile);
  const completedAreaSet = new Set<string>(badges.filter((b) => b.level >= 1).map((b) => b.area));
  curriculum.categories.forEach((cat) => {
    if (cat.masteredCount >= 1) completedAreaSet.add(cat.id);
    renderIslandLink(cat, suggestion, completedAreaSet.has(cat.id), mapProgress.reviewAreas.includes(cat.id));
  });
  const completedAreaIds = [...completedAreaSet];
  const mapState = {
    theme: profile.settings.theme,
    completedAreas: completedAreaIds,
    reviewAreas: mapProgress.reviewAreas,
    boatUnlocked: mapProgress.boatUnlocked,
    growthStage: growth.stage,
  };
  document.querySelectorAll<HTMLElement>('[data-az-map-webgl]').forEach((el) => {
    el.hidden = false;
    const ok = renderWebGLAdventureMap(
      el,
      mapState,
      () => {
        el.hidden = true;
      },
      { metVisitors: metSeaVisitors(profile), onVisitor: recordVisitor },
    );
    if (!ok) el.hidden = true;
  });
  renderIslandMapWindow(mapState);
  document.querySelectorAll<HTMLElement>('[data-az-boat-banner]').forEach((el) => {
    el.textContent = mapProgress.boatUnlocked
      ? '⛵ 探検ボート出航！Day 4・Day 5 の島へも波をこえて冒険しよう（どの島からでも入れるよ）'
      : '⛵ Day 1〜3 のうち2つクリアすると探検ボートが出航！（いまも全エリア自由に入れるよ）';
    el.classList.toggle('az-boat-banner--unlocked', mapProgress.boatUnlocked);
  });

  document.querySelectorAll<HTMLElement>('[data-az-map-boat]').forEach((el) => {
    el.classList.toggle('az-map-boat--sailing', mapProgress.boatUnlocked);
  });

  document.querySelectorAll<HTMLElement>('[data-az-curriculum-summary]').forEach((el) => {
    el.textContent = `${curriculum.masteredCount} / ${curriculum.availableCount} 単元マスター`;
  });
  document.querySelectorAll<HTMLElement>('[data-az-curriculum-map]').forEach((container) => {
    curriculum.categories.forEach((cat, index) => {
      // Replacing the fragment target would close the selected island on every update.
      const id = `island-${cat.id}`;
      let catEl = container.querySelector<HTMLElement>(`#${id}`);
      if (!catEl) {
        catEl = document.createElement('div');
        catEl.className = 'az-curriculum-cat';
        catEl.id = id;
        catEl.tabIndex = -1;
        container.appendChild(catEl);
      }

      const head = document.createElement('div');
      head.className = 'az-curriculum-cat-head';
      const title = document.createElement('h3');
      title.className = 'az-curriculum-cat-title';
      title.textContent = `Day ${index + 1}　${cat.name}`;
      const sub = document.createElement('span');
      sub.className = 'az-curriculum-cat-sub';
      sub.textContent = `${cat.subtitle}（${cat.masteredCount}/${cat.availableCount} マスター）`;
      head.append(title, sub);

      const goal = deriveStudySuggestion(profile, cat);
      renderIslandShortcut(cat, goal);
      const intro = [islandNavigation(curriculum.categories, index), head];
      if (goal?.href && goal.status === 'in_progress') {
        const start = document.createElement('a');
        start.className = 'az-island-goal';
        updateIslandGoal(start, goal);
        intro.push(start);
      }

      const unitGrid = document.createElement('div');
      unitGrid.className = 'az-unit-grid';
      unitGrid.id = 'units-' + cat.id;

      cat.units.forEach((unit) => {
        const isAvailable = Boolean(unit.href);
        const card = document.createElement(isAvailable ? 'a' : 'div');
        card.className = `az-unit-card az-unit-card--${isAvailable ? unit.status : 'upcoming'}`;
        if (unit === goal) card.classList.add('az-unit-card--recommended');
        if (isAvailable && unit.href) {
          (card as HTMLAnchorElement).href = studyHref(unit);
        }

        const top = document.createElement('div');
        top.className = 'az-unit-top';
        const stepBadge = document.createElement('span');
        stepBadge.className = 'az-unit-step';
        stepBadge.textContent = unit.step === 'special' ? '特集' : `Step ${unit.step}`;

        const stateBadge = document.createElement('span');
        stateBadge.className = 'az-unit-state';
        if (!isAvailable) {
          stateBadge.textContent = '🔒 じゅんび中';
        } else if (unit.status === 'mastered') {
          stateBadge.textContent = '★ マスター';
        } else if (unit.status === 'in_progress') {
          stateBadge.textContent = '▶ ' + (remainingActivity(unit) || `${unit.solvedCount}/${unit.totalQuestions}問 正解`);
        } else if (unit === goal) {
          stateBadge.textContent = 'つぎはここ！';
        } else {
          stateBadge.textContent = 'ひらく →';
        }
        top.append(stepBadge, stateBadge);

        const uTitle = document.createElement('div');
        uTitle.className = 'az-unit-title';
        uTitle.textContent = unit.title;

        const uDesc = document.createElement('div');
        uDesc.className = 'az-unit-desc';
        uDesc.textContent = unit.shortDesc;

        card.append(top, uTitle, uDesc);
        unitGrid.appendChild(card);
      });

      if (cat.masteredCount > 0 && cat.masteredCount < cat.availableCount) {
        const checked = catEl.querySelector<HTMLInputElement>('.az-remaining input')?.checked ?? false;
        head.append(remainingUnitsFilter(cat, unitGrid, checked));
      }
      catEl.replaceChildren(...intro, unitGrid);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-az-map-node]').forEach((node) => {
    const id = node.getAttribute('data-az-map-node');
    const b = id ? badgeMap.get(id) : undefined;
    const done = Boolean(b && b.level >= 1);
    const needsReview = Boolean(id && mapProgress.reviewAreas.includes(id));
    node.classList.toggle('az-map-node--done', done);
    node.classList.toggle('az-map-node--review', needsReview);
    const stateEl = node.querySelector<HTMLElement>('[data-az-map-state]');
    if (stateEl) {
      if (needsReview) {
        stateEl.textContent = done ? `★ Lv.${b?.level}・🔄復習` : '🔄 ふっかつ';
      } else {
        stateEl.textContent = done ? `★ Lv.${b?.level}` : 'GO →';
      }
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-badge]').forEach((badgeEl) => {
    const id = badgeEl.getAttribute('data-az-badge');
    const b = id ? badgeMap.get(id) : undefined;
    const level = b?.level ?? 0;
    const done = level >= 1;
    badgeEl.classList.toggle('az-badge--unlocked', done);
    badgeEl.classList.toggle('az-badge--lv2', level === 2);
    badgeEl.classList.toggle('az-badge--lv3', level === 3);
    badgeEl.classList.toggle('az-badge--lv4', level >= 4);
    badgeEl.setAttribute('data-unlocked', done ? 'true' : 'false');
    badgeEl.setAttribute('data-level', String(level));
    const statusEl = badgeEl.querySelector<HTMLElement>('[data-az-badge-state]');
    if (statusEl) {
      if (level >= 4) {
        statusEl.textContent = '🌈 Lv.4 マスター';
      } else if (level === 3) {
        statusEl.textContent = '👑 Lv.3 ゴールド';
      } else if (level === 2) {
        statusEl.textContent = isLower ? '★★ Lv.2 パワーアップ！' : '★★ Lv.2 シルバー';
      } else if (level === 1) {
        statusEl.textContent = isLower ? '★ Lv.1 ゲット！' : '★ Lv.1 獲得ずみ';
      } else {
        statusEl.textContent = isLower ? '○ これから' : '○ 未獲得';
      }
    }
  });

  // 4-week activity bar chart
  const weeklyChart = deriveWeeklyChart(profile);
  document.querySelectorAll<HTMLElement>('[data-az-weekly-chart]').forEach((container) => {
    container.textContent = '';
    weeklyChart.forEach((bar) => {
      const col = document.createElement('div');
      col.className = `az-chart-col az-chart-col--${bar.status}`;
      const count = document.createElement('span');
      count.className = 'az-chart-val';
      const mark = bar.activeDays >= bar.goalDays ? '★' : bar.status === 'protected' ? '🎫' : '';
      count.textContent = `${bar.activeDays}日${mark}`;
      const track = document.createElement('div');
      track.className = 'az-chart-track';
      const fill = document.createElement('div');
      fill.className = 'az-chart-fill';
      fill.style.height = `${Math.round((bar.activeDays / 7) * 100)}%`;
      track.appendChild(fill);
      const lbl = document.createElement('span');
      lbl.className = 'az-chart-label';
      lbl.textContent = bar.label;
      col.append(count, track, lbl);
      container.appendChild(col);
    });
  });

  // Tag mastery grid (aggregated across all steps without grade walls)
  const mastery = deriveTagMastery(profile, 'all');
  const masteryLabelMap: Record<string, string> = {
    new: '🌱 これから',
    growing: '🌿 のびているよ',
    strong: '⭐ とくい！',
    master: '🏆 マスター',
  };
  document.querySelectorAll<HTMLElement>('[data-az-mastery-grid]').forEach((grid) => {
    grid.textContent = '';
    mastery.tags.forEach((item) => {
      const card = document.createElement('div');
      card.className = `az-mastery-card az-mastery-card--${item.level}`;
      const title = document.createElement('strong');
      title.textContent = item.label;
      const lvl = document.createElement('span');
      lvl.className = 'az-mastery-lvl';
      lvl.textContent = item.attempted && item.level === 'new' ? '🌱 挑戦中' : masteryLabelMap[item.level];
      const stats = document.createElement('small');
      stats.textContent =
        item.attempted > 0
          ? `${item.attempted}問中${item.solved}問に正解（1回めで${item.firstTryCorrect}問）`
          : 'まだ問題をといていないよ';
      card.append(title, lvl, stats);
      grid.appendChild(card);
    });
  });
  document.querySelectorAll<HTMLElement>('[data-az-mastery-recommend]').forEach((el) => {
    if (!mastery.recommendedTag) {
      el.textContent = '✨ どの分野もバランスよく進んでいるよ！';
      return;
    }
    const found = mastery.tags.find((t) => t.tag === mastery.recommendedTag);
    const areaId = TAG_TO_AREA[mastery.recommendedTag] ?? 'day-1';
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = `「${found?.label ?? mastery.recommendedTag}」をためしてみよう。 `;
    const link = document.createElement('a');
    link.href = AREA_URLS[areaId] ?? '/ai-zemi/day-1-foundations/';
    link.textContent = `${AREA_TITLES[areaId] ?? areaId} へ`;
    el.append(span, link);
  });

  // The calendar and review links use existing records, including questions from the mini challenge.
  document.querySelectorAll<HTMLElement>('[data-az-review-list]').forEach((list) => {
    const reviewQueue = deriveReviewQueue(profile).slice(0, 3);
    const units = curriculum.categories.flatMap(category => category.units);
    renderReviewRecap(profile, units);
    const heading = document.querySelector('[data-az-review-heading]');
    if (heading) heading.textContent = reviewQueue.length ? 'きょうの復習' : 'つぎの一歩';
    const result = document.querySelector<HTMLElement>('[data-az-review-result]');
    if (result) result.hidden = true;
    list.textContent = '';
    if (reviewQueue.length === 0) {
      const li = document.createElement('li');
      li.className = 'az-record-next';
      const link = document.createElement('a');
      const resume = suggestion?.status === 'in_progress';
      link.href = studyHref(suggestion);
      link.textContent = suggestion ? `${suggestion.title}${resume ? 'のつづきへ' : 'へ'} →` : '単元をえらぶ →';
      li.append(nextStepMessage(suggestion), link);
      list.appendChild(li);
      return;
    }
    reviewQueue.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'az-log-item az-review-item';
      const head = document.createElement('div');
      head.className = 'az-review-item-head';
      const title = document.createElement('span');
      title.className = 'az-log-title';
      title.id = 'az-review-label-' + index;
      const { inlineQ, number, href, title: name } = reviewDestination(item, units);
      const reviewHref = href ?? AREA_URLS[item.area];
      const label = document.createElement('small');
      label.textContent = item.reason === 'resurrect' ? 'ふっかつ問題' : 'おさらい';
      if (number) label.textContent += ` ・ ${number}`;
      title.append(label, name);

      if (inlineQ) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'az-reset-btn';
        openBtn.textContent = 'いま解く ▶';
        openBtn.setAttribute('aria-expanded', 'false');
        openBtn.setAttribute('aria-describedby', title.id);
        const panel = document.createElement('div');
        panel.id = 'az-review-panel-' + index;
        openBtn.setAttribute('aria-controls', panel.id);
        panel.className = 'az-review-inline';
        panel.hidden = true;

        openBtn.addEventListener('click', () => selectInlineReview(list, panel.hidden ? li : null));

        const qText = document.createElement('p');
        qText.id = 'review-' + inlineQ.id;
        qText.className = 'az-spark-q';
        qText.tabIndex = -1;
        qText.textContent = inlineQ.q;
        const choicesWrap = document.createElement('div');
        choicesWrap.className = 'az-spark-choices';
        choicesWrap.classList.toggle('az-short-choices', inlineQ.choices.every(choice => choice.length <= 8));
        const fb = document.createElement('p');
        fb.className = 'az-spark-feedback';
        fb.hidden = true;
        fb.setAttribute('aria-live', 'polite');

        inlineQ.choices.forEach((choice, idx) => {
          const cBtn = document.createElement('button');
          cBtn.type = 'button';
          cBtn.className = 'az-spark-choice';
          cBtn.setAttribute('aria-pressed', 'false');
          cBtn.textContent = choice;
          cBtn.addEventListener('click', () => {
            const isCorrect = idx === inlineQ.answer;
            choicesWrap.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
            cBtn.setAttribute('aria-pressed', 'true');
            let points = 0;
            const { ok: saved, profile: nextP } = updateProfile((p) => {
              const answer = recordAnswer(p, {
                questionId: inlineQ.id,
                band: p.questions[inlineQ.id]?.band ?? p.settings.gradeBand,
                area: item.area,
                tags: inlineQ.tags,
                correct: isCorrect,
                choiceCount: inlineQ.choices.length,
                mode: item.reason === 'resurrect' ? 'revival' : 'review',
              });
              points = answer.pointsAwarded;
              return answer.profile;
            });
            if (isCorrect && saved) {
              renderAll(nextP);
              launchConfetti();
              // The solved question leaves the queue. Keep its explanation outside the replaced list.
              if (result) showInlineReviewResult(result, inlineQ, points);
              return;
            }
            fb.hidden = false;
            fb.className = `az-spark-feedback ${isCorrect ? 'az-spark-feedback--ok' : 'az-spark-feedback--ng'}`;
            fb.textContent = isCorrect
              ? `★ 正解！ ${inlineQ.explain} 今回のきろくは保存できなかったよ。`
              : `△ おしい！ヒント：${inlineQ.hint}`;
            fb.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
          });
          choicesWrap.appendChild(cBtn);
        });

        panel.append(qText, choicesWrap, fb);
        head.append(title, openBtn);
        li.append(head, panel);
      } else if (reviewHref) {
        const a = document.createElement('a');
        a.className = 'az-reset-btn';
        a.href = reviewHref;
        a.setAttribute('aria-describedby', title.id);
        a.textContent = '問題をひらく →';
        head.append(title, a);
        li.append(head);
      } else {
        head.append(title);
        li.append(head);
      }
      list.appendChild(li);
    });
  });

  // Printable parent discovery card summary
  document.querySelectorAll<HTMLElement>('[data-az-discovery-summary]').forEach((el) => {
    const solvedTotal = Object.values(profile.questions).filter((q) => Boolean(q.lastCorrectAt)).length;
    el.textContent = `クリア済みエリア：${completedCount} / ${MISSION_AREAS.length} ・ 解いた問題：${solvedTotal}問 ・ 今週の取り組み：${streak.activeDaysThisWeek}日 ・ たんけんXP：${profile.points.totalEarned}`;
  });

  renderPhase3BaseAndAvatar(profile);
  renderPhase3Shop(profile, updateProfile, renderAll, showToast);
  syncSparkPetButtonFn?.();

  document.querySelectorAll<HTMLElement>('[data-az-mission-card]').forEach((card) => {
    const id = card.getAttribute('data-az-mission-card');
    const badge = card.querySelector<HTMLElement>('[data-az-mission-status]');
    const entry = id ? profile.missions[id] : undefined;
    const b = id ? badgeMap.get(id) : undefined;
    if (b && b.level >= 1) {
      card.classList.add('az-card--done');
      if (badge) {
        const stampLabel = entry?.stamp ? STAMP_LABELS[entry.stamp] : entry ? '完了' : '単元マスター';
        badge.textContent = `✓ Lv.${b.level}（${stampLabel}）`;
        badge.classList.add('az-status--done');
      }
    } else {
      card.classList.remove('az-card--done');
      if (badge) {
        const island = curriculum.categories.find(category => category.id === id);
        const started = island?.units.some(unit => unit.status === 'in_progress');
        badge.textContent = started ? '▶ とちゅうの単元あり' : '○ これから';
        badge.classList.remove('az-status--done');
      }
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-log-list]').forEach((list) => {
    list.textContent = '';
    const completedAreas = MISSION_AREAS.filter((id) => {
      const m = profile.missions[id];
      return Boolean(m && (m.completedAt || m.legacyRecordedAt));
    });
    if (completedAreas.length === 0) {
      const li = document.createElement('li');
      li.className = 'az-log-empty';
      li.textContent = 'ミッションのスタンプを集めると、ここにならぶよ。';
      list.appendChild(li);
      return;
    }
    completedAreas.forEach((id) => {
      const entry = profile.missions[id];
      const b = badgeMap.get(id);
      const li = document.createElement('li');
      li.className = 'az-log-item';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'az-log-title';
      titleSpan.textContent = AREA_TITLES[id] ?? id;
      const metaSpan = document.createElement('span');
      metaSpan.className = 'az-log-meta';
      const stampLabel = entry.stamp ? STAMP_LABELS[entry.stamp] : '✅ クリア';
      const dateText =
        entry.completedDates[entry.completedDates.length - 1] ??
        entry.completedAt ??
        entry.legacyRecordedAt ??
        '';
      metaSpan.textContent = `Lv.${b?.level ?? 1}・${stampLabel}${dateText ? `・${dateText}` : ''}`;
      li.append(titleSpan, metaSpan);
      list.appendChild(li);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-az-complete-box]').forEach((box) => {
    const id = box.getAttribute('data-az-complete-box');
    const parentId = box.getAttribute('data-az-parent-mission');
    const statusEl = box.querySelector<HTMLElement>('[data-az-complete-status]');
    const entry = id ? profile.missions[id] : undefined;
    const badgeArea = parentId ?? (id?.match(/^(day-[1-5])/)?.[1] ?? id);
    const b = badgeArea ? badgeMap.get(badgeArea) : undefined;
    if (statusEl) {
      statusEl.dataset.azPrompt ??= statusEl.textContent?.trim() || 'スタンプを1つえらんで、きろくに残そう！';
      if (entry) {
        const stampLabel = entry.stamp ? STAMP_LABELS[entry.stamp] : '✅ クリア';
        const dateText =
          entry.completedDates[entry.completedDates.length - 1] ??
          entry.completedAt ??
          entry.legacyRecordedAt ??
          '';
        const lvPrefix = b && b.level >= 1 ? `Lv.${b.level}・` : '';
        statusEl.textContent = `✓ きろく済み（${lvPrefix}${stampLabel}${dateText ? `・${dateText}` : ''}）`;
        statusEl.classList.add('az-complete-status--done');
      } else {
        statusEl.textContent = statusEl.dataset.azPrompt;
        statusEl.classList.remove('az-complete-status--done');
      }
    }
    box.querySelectorAll<HTMLButtonElement>('[data-az-stamp-btn]').forEach((btn) => {
      const stamp = btn.getAttribute('data-az-stamp-btn');
      const selected = Boolean(entry && entry.stamp === stamp);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      btn.classList.toggle('az-stamp-btn--selected', selected);
    });
  });
}

function initControls(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-az-theme-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-az-theme-btn') as ThemeId | null;
      if (!target) return;
      const { profile } = updateProfile((p) => ({
        ...p,
        settings: { ...p.settings, theme: target },
      }));
      renderAll(profile);
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-az-grade-btn') as GradeBand | null;
      if (!target) return;
      const { profile } = updateProfile((p) => ({
        ...p,
        settings: { ...p.settings, gradeBand: target },
      }));
      renderAll(profile);
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-sound]').forEach((btn) => {
    if (btn.dataset.azBound) return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const soundEnabled = btn.getAttribute('aria-pressed') !== 'true';
      const { ok, profile } = updateProfile(p => ({
        ...p, settings: { ...p.settings, soundEnabled },
      }));
      if (ok) unsavedSound.delete(profile.id);
      else unsavedSound.set(profile.id, soundEnabled);
      renderSound(profile);
    });
  });

  const topics = document.querySelectorAll<HTMLButtonElement>('[data-az-topic]');
  topics.forEach(btn => {
    if (btn.dataset.azBound) return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      topics.forEach(other => other.setAttribute('aria-pressed', String(other === btn)));
      const profile = getActiveProfile(loadStore());
      const suggestion = deriveStudySuggestion(profile, deriveCurriculumProgress(profile));
      showManapikoReply(getManapikoReply(profile, suggestion, btn.dataset.azTopic));
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-manapiko-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const profile = getActiveProfile(loadStore());
      if (unsavedSound.get(profile.id) ?? profile.settings.soundEnabled) chirp();
      const streak = deriveStreakSummary(profile);
      const dynamicLines = [
        deriveManapikoGrowth(profile).line,
        ...MANAPIKO_TIPS,
        `いまのたんけん経験値は ${profile.points.totalEarned} XP だよ！`,
        `おやすみチケットは ${streak.restTickets}枚 もっているよ。休みたいときは休んでOK！`,
      ];
      const msg = dynamicLines[manapikoTapIndex % dynamicLines.length];
      manapikoTapIndex += 1;
      const moods: ManapikoMood[] = ['happy', 'spark', 'cheer', 'surprised', 'normal'];
      topics.forEach(topic => topic.setAttribute('aria-pressed', 'false'));
      showManapikoReply({ text: msg, mood: moods[manapikoTapIndex % moods.length] });
      btn.classList.remove('az-manapiko-bounce');
      void btn.offsetWidth;
      btn.classList.add('az-manapiko-bounce');
    });
  });
}

function initCompletionAndReset(): void {
  document.querySelectorAll<HTMLElement>('[data-az-complete-box]').forEach((box) => {
    const id = box.getAttribute('data-az-complete-box');
    const parentId = box.getAttribute('data-az-parent-mission');
    box.querySelectorAll<HTMLButtonElement>('[data-az-stamp-btn]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        const stamp = btn.getAttribute('data-az-stamp-btn') as StampId | null;
        if (!id || !stamp) return;
        let missionRes: ReturnType<typeof recordMission> | null = null;
        const { ok, profile } = updateProfile((p) => {
          const stepRes = recordMission(p, { missionId: id, stamp });
          if (parentId && parentId !== id) {
            const parentRes = recordMission(stepRes.profile, { missionId: parentId, stamp });
            missionRes = {
              ...parentRes,
              pointsAwarded: stepRes.pointsAwarded,
              profile: {
                ...parentRes.profile,
                points: stepRes.profile.points,
              },
            };
            return missionRes.profile;
          }
          missionRes = stepRes;
          return stepRes.profile;
        });
        renderAll(profile);
        if (!ok || !missionRes) return;
        const res = missionRes as ReturnType<typeof recordMission>;
        if (res.badgeLeveledUp) {
          const xpText = res.pointsAwarded > 0 ? `（+${res.pointsAwarded} XP）` : '';
          showToast(`🎉 バッジが Lv.${res.newBadgeLevel} にアップしたよ！${xpText}`, { celebrate: true });
        } else {
          showToast('✓ ふりかえりスタンプをきろくしたよ！');
        }
      });
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const confirmBox = document.querySelector<HTMLElement>('[data-az-reset-confirm]');
      if (confirmBox) confirmBox.hidden = false;
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-no]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const confirmBox = document.querySelector<HTMLElement>('[data-az-reset-confirm]');
      if (confirmBox) confirmBox.hidden = true;
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-yes]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      // Step 1: Load and reject reset if an unknown future schema version is present.
      const store = loadStore();
      if (unknownFutureVersion || corruptionUnbacked) {
        document.querySelectorAll<HTMLElement>('[data-az-reset-status]').forEach((el) => {
          el.hidden = false;
          el.textContent =
            '⚠ あたらしいバージョンまたは保護中のデータがあるため、安全のためリセットを中止しました。';
        });
        return;
      }

      const rawShared = safeGet(STORAGE_KEYS.sharedQuizProgress);
      let shared: Record<string, boolean> = {};
      if (rawShared) {
        try {
          const parsed = JSON.parse(rawShared);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            shared = parsed;
          }
        } catch {
          shared = {};
        }
      }
      const targetKeys = collectResetQuizKeys(store, [], Object.keys(shared));

      // Step 2: Remove only AI-Zemi keys from shared quiz progress FIRST.
      // Abort before touching v2 if shared write fails so data never becomes inconsistent.
      let sharedChanged = false;
      targetKeys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(shared, key)) {
          delete shared[key];
          sharedChanged = true;
        }
      });
      const sharedOk = sharedChanged
        ? safeSet(STORAGE_KEYS.sharedQuizProgress, JSON.stringify(shared))
        : true;

      if (!sharedOk) {
        document.querySelectorAll<HTMLElement>('[data-az-reset-status]').forEach((el) => {
          el.hidden = false;
          el.textContent = '⚠ クイズ記録の更新に失敗したため、リセットを中止しました（元の記録はそのままです）。';
        });
        return;
      }

      // Step 3: Preserve user settings (gradeBand, theme, weeklyGoalDays) in a fresh v2 store
      // and keep v1Migrated='1' so legacy v1 settings are never re-migrated.
      const resetStore = createResetStorePreservingSettings(store);
      const writeOk =
        safeSet(STORAGE_KEYS.storeV2, JSON.stringify(resetStore)) &&
        safeSet(STORAGE_KEYS.v1Migrated, '1') &&
        safeRemove(STORAGE_KEYS.studyTimer) &&
        safeRemove(STORAGE_KEYS.v1Progress) &&
        safeRemove(STORAGE_KEYS.v1QuizKeys);

      if (writeOk) {
        window.location.reload();
      } else {
        document.querySelectorAll<HTMLElement>('[data-az-reset-status]').forEach((el) => {
          el.hidden = false;
          el.textContent = '⚠ リセットを完了できませんでした。ブラウザの設定を確認してください。';
        });
      }
    });
  });
}

function initBackupWidget(): void {
  const exportBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-export]');
  const codeArea = document.querySelector<HTMLTextAreaElement>('[data-az-backup-code]');
  const copyBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-copy]');
  const importBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-import]');
  const statusEl = document.querySelector<HTMLElement>('[data-az-backup-status]');

  if (exportBtn && exportBtn.dataset.azBound !== 'true') {
    exportBtn.dataset.azBound = 'true';
    exportBtn.addEventListener('click', () => {
      const code = encodeBackup(loadStore());
      if (codeArea) codeArea.value = code;
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = '✓ バックアップコードを作ったよ。メモ帳などに保存しておくと安心！';
      }
    });
  }

  if (copyBtn && copyBtn.dataset.azBound !== 'true') {
    copyBtn.dataset.azBound = 'true';
    copyBtn.addEventListener('click', async () => {
      const code = codeArea?.value.trim() || encodeBackup(loadStore());
      if (codeArea && !codeArea.value.trim()) codeArea.value = code;
      try {
        await navigator.clipboard.writeText(code);
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = '✓ クリップボードにコピーしたよ！';
        }
      } catch {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = 'コードを選択して手動でコピーしてね。';
        }
      }
    });
  }

  if (importBtn && importBtn.dataset.azBound !== 'true') {
    importBtn.dataset.azBound = 'true';
    importBtn.addEventListener('click', () => {
      const input = codeArea?.value ?? '';
      const decoded = decodeBackup(input);
      if (!decoded.ok) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `⚠ ${decoded.error}`;
        }
        return;
      }
      // Back up existing store before overwriting; abort if backup cannot be saved.
      const prevRaw = safeGet(STORAGE_KEYS.storeV2);
      if (prevRaw && !safeSet(STORAGE_KEYS.storeV2Backup, prevRaw)) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = '⚠ 元の記録を退避できなかったため、復元を中止しました。';
        }
        return;
      }
      if (safeSet(STORAGE_KEYS.storeV2, JSON.stringify(decoded.store))) {
        safeSet(STORAGE_KEYS.v1Migrated, '1');
        window.location.reload();
      } else if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = '⚠ 復元データを保存できませんでした。';
      }
    });
  }
}

function clearPracticePicks(buttons: NodeListOf<HTMLButtonElement>) {
  buttons.forEach(button => {
    button.classList.remove('az-claim--found', 'az-claim--retry', 'az-fact-btn--selected');
    button.querySelector('.az-claim-label')?.remove();
    button.setAttribute('aria-pressed', 'false');
  });
}

function offerPracticeRetry(feedback: HTMLElement) {
  const problem = feedback.closest<HTMLElement>('.az-problem') ?? feedback.closest<HTMLElement>('.quiz-container');
  if (!problem || feedback.querySelector('.az-redo')) return;
  problem.querySelector('.az-redo-note')?.remove();

  // Quiz supplies its own reset button when restoring a saved answer.
  const restored = feedback.querySelector<HTMLButtonElement>('.quiz-retry');
  const retry = restored ?? document.createElement('button');
  retry.type = 'button';
  retry.classList.add('az-redo');
  retry.textContent = 'もう一度とく';
  if (!restored) feedback.append(retry);
  retry.addEventListener('click', () => {
    if (!restored) {
      problem.querySelectorAll<HTMLButtonElement>('.quiz-choice').forEach(choice => {
        choice.disabled = false;
        choice.classList.remove('correct', 'incorrect');
      });
      clearPracticePicks(problem.querySelectorAll('[data-az-claim-btn], [data-az-fact-btn]'));
    }
    feedback.hidden = true;
    feedback.replaceChildren();
    const explanation = problem.querySelector<HTMLElement>('.quiz-explanation');
    if (explanation) explanation.hidden = true;
    // Keep reference material (e.g. a comparison graph) open while closing only hints.
    problem.querySelectorAll<HTMLDetailsElement>('details.az-hint, .az-hint details, .az-word details')
      .forEach(hint => { hint.open = false; });
    const note = document.createElement('div');
    note.className = 'az-redo-note';
    note.textContent = 'もう一度といてみよう';
    note.tabIndex = -1;
    problem.prepend(note);
    note.focus({ preventScroll: true });
    const nav = problem.closest('.az-practice')?.querySelector('.az-practice-nav:has([aria-current])');
    (nav ?? note).scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, { once: true });
}

function initPracticeQuizzes(): void {
  document.querySelectorAll<HTMLElement>('.az-shell .quiz-container').forEach(quiz => {
    if (quiz.dataset.azPracticeBound) return;
    quiz.dataset.azPracticeBound = 'true';
    const hint = quiz.previousElementSibling;
    if (hint?.matches('.az-hint')) quiz.querySelector('.quiz-question')?.after(hint);
    const choices = Array.from(quiz.querySelectorAll('.quiz-choice'));
    quiz.classList.toggle('az-short-choices', choices.every(btn => (btn.textContent?.trim().length ?? 0) <= 8));

    // Quiz restores the right choice on reload. Keep its explanation available until a new attempt.
    const feedback = quiz.querySelector<HTMLElement>('.quiz-feedback');
    if (feedback?.querySelector('.quiz-retry')) {
      const explanation = quiz.querySelector<HTMLElement>('.quiz-explanation');
      if (explanation) explanation.hidden = false;
      offerPracticeRetry(feedback);
    }
    if (!quiz.closest('.az-problem') && quiz.dataset.quizId) {
      quiz.id ||= 'review-' + quiz.dataset.quizId;
      if (location.hash === '#' + quiz.id) revealLinkedProblem();
    }
  });
}

function practiceQuestionId(problem: HTMLElement): string {
  if (problem.dataset.azCaseId) return `az-detective-${problem.dataset.azCaseId}`;
  if (problem.dataset.azFactId) return `az-d5-${problem.dataset.azFactId}`;
  return problem.querySelector<HTMLElement>('[data-quiz-id]')?.dataset.quizId ?? '';
}

function appendPointsBadge(feedback: HTMLElement, amount: number) {
  if (amount <= 0) return;
  const points = document.createElement('span');
  points.className = 'az-practice-points';
  points.textContent = `+${amount} XP`;
  feedback.append(' ', points);
}

// A correct answer after a wrong try on the same day is welcome, but it counts once reviewed on another day.
function appendReviewLaterNote(target: HTMLElement, profile: AiZemiProfileV2, questionId: string) {
  if (hasSolvedQuestion(profile, questionId) || target.querySelector('.az-review-later')) return;
  const note = document.createElement('p');
  note.className = 'az-review-later';
  note.textContent = 'よく考えたね！　この問題は、べつの日の復習でもう一度とけたら「クリア」になるよ。';
  target.append(note);
}

function appendPracticePoints(feedback: HTMLElement, result: AnswerResult) {
  if (result.pointsAwarded <= 0) return;
  appendPointsBadge(feedback, result.pointsAwarded);
  if (result.isFirstTry) launchConfetti();
}

function practiceFinish(group: HTMLElement, count: number) {
  const finish = document.createElement('div');
  finish.className = 'az-practice-finish';
  finish.hidden = true;
  finish.innerHTML = `
    <img alt="" width="48" height="48" src="/images/ai-zemi/manapiko-icon.webp">
    <div>ここまでのきろく<strong>全${count}問正解！</strong></div>`;

  // A step can end with optional reading. Keep the next step's introduction and paper tasks intact.
  const target = (group.closest('.az-step-section') ?? group).nextElementSibling;
  if (!(target instanceof HTMLElement)) return finish;
  const step = target.id.match(/^step-(\d+)$/);
  if (step) finish.append(lessonJump(`Step ${step[1]} へ`, target));
  else if (target.hasAttribute('data-az-reflection')) finish.append(lessonJump('紙で考える', target));
  else if (target.hasAttribute('data-az-complete-box')) finish.append(lessonJump('ふり返りへ', target));
  else if (target.matches('h2') || target.querySelector('h2')) finish.append(lessonJump('先を読む', target));
  return finish;
}

function renderPracticeButtons(group: HTMLElement, numbers: HTMLButtonElement[]) {
  const prev = group.querySelector<HTMLButtonElement>('.az-practice-prev');
  const next = group.querySelector<HTMLButtonElement>('.az-practice-next');
  const finish = group.querySelector<HTMLElement>('.az-practice-finish');
  if (!prev || !next || !finish) return;
  const current = numbers.findIndex(number => number.hasAttribute('aria-current'));
  const solved = numbers.map(number => number.classList.contains('is-solved'));
  const first = solved.indexOf(false);
  finish.hidden = first !== -1;

  // Keep the current explanation open. Offer an earlier gap only after solving this question.
  let destination = solved.indexOf(false, current + 1);
  if (destination === -1) destination = solved[current] && first !== -1 ? first : current + 1;
  prev.hidden = current <= 0 || destination === current - 1;
  prev.classList.toggle('is-review', Boolean(solved[current - 1]));
  prev.textContent = solved[current - 1] ? `← ${current}問目を見直す` : '← 前の問題';
  next.hidden = current < 0 || destination >= numbers.length;
  next.value = String(destination);
  next.classList.toggle('is-review', Boolean(solved[destination]));
  if (destination < current) next.textContent = `← ${destination + 1}問目にもどる`;
  else if (solved[destination]) next.textContent = `${destination + 1}問目を見直す →`;
  else if (destination > current + 1) next.textContent = `${destination + 1}問目へ →`;
  else next.textContent = '次の問題 →';
}

function mountPractice(group: HTMLElement, profile: AiZemiProfileV2): void {
  const problems = Array.from(group.querySelectorAll<HTMLElement>(':scope > .az-problem'));
  if (problems.length < 2) return;
  const ids = problems.map(practiceQuestionId);
  problems.forEach((problem, index) => {
    if (ids[index]) problem.id ||= 'review-' + ids[index];
  });
  let current = Math.max(0, ids.findIndex(id => !hasSolvedQuestion(profile, id)));
  let showAll = false;

  function button(name: string, label: string, action: () => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'az-practice-' + name;
    el.textContent = label;
    el.addEventListener('click', action);
    return el;
  }

  const nav = document.createElement('div');
  nav.className = 'az-practice-nav';
  nav.setAttribute('role', 'group');
  const step = group.closest('.az-step-section')?.id;
  nav.setAttribute('aria-label', step ? step.replace('step-', 'ステップ') + 'の問題' : '問題をえらぶ');
  const numbers = ids.map((id, i) => {
    const number = button('number', String(i + 1), () => select(i));
    number.dataset.azQuestionId = id;
    if (problems[i].id) number.setAttribute('aria-controls', problems[i].id);
    return number;
  });
  const toggle = button('toggle', '', () => {
    showAll = !showAll;
    display();
  });
  nav.append('問題', ...numbers, toggle);
  const footer = document.createElement('div');
  footer.className = 'az-practice-footer';
  const prev = button('prev', '← 前の問題', () => select(current - 1));
  const next = button('next', '', () => select(Number(next.value)));
  footer.append(prev, next);
  group.prepend(nav);
  group.append(footer, practiceFinish(group, problems.length));

  function display() {
    problems.forEach((problem, i) => {
      problem.hidden = !showAll && current !== i;
      if (!showAll && current === i) numbers[i].setAttribute('aria-current', 'step');
      else numbers[i].removeAttribute('aria-current');
    });
    toggle.textContent = showAll ? '1問ずつ見る' : 'まとめて見る';
    renderPracticeButtons(group, numbers);
    footer.hidden = showAll;
  }

  function select(index: number) {
    document.querySelector('.az-toast--visible')?.classList.remove('az-toast--visible');
    current = index;
    showAll = false;
    display();
    numbers[index].focus({ preventScroll: true });
    nav.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }

  display();
  revealLinkedProblem();
}

function revealLinkedProblem(): void {
  if (!location.hash) return;
  let id: string;
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    return;
  }
  const target = document.getElementById(id);
  if (!target) return;
  const review = id.startsWith('review-');
  if (review) {
    target.querySelector<HTMLButtonElement>('.az-redo')?.click();
    if (target.matches('.quiz-container')) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      return;
    }
  }
  const problem = target.closest<HTMLElement>('.az-problem');
  const group = problem?.closest('.az-practice');
  if (!group || !problem || (!problem.hidden && !review)) return;
  const index = Array.from(group.querySelectorAll(':scope > .az-problem')).indexOf(problem);
  group.querySelectorAll<HTMLButtonElement>('.az-practice-number')[index]?.click();
}

function renderPractice(profile: AiZemiProfileV2): void {
  document.querySelectorAll<HTMLElement>('.az-practice').forEach(group => {
    if (!group.querySelector('.az-practice-nav')) mountPractice(group, profile);
    const numbers = Array.from(group.querySelectorAll<HTMLButtonElement>('.az-practice-number'));
    numbers.forEach((number, i) => {
      const solved = hasSolvedQuestion(profile, number.dataset.azQuestionId!);
      number.classList.toggle('is-solved', solved);
      number.setAttribute('aria-label', `${numbers.length}問中の${i + 1}問目${solved ? '、クリア済み' : ''}`);
    });
    renderPracticeButtons(group, numbers);
  });
}

function initQuizEventBridge(): void {
  const win = window as unknown as { __azQuizBridgeBound?: boolean };
  if (win.__azQuizBridgeBound) return;
  win.__azQuizBridgeBound = true;

  document.addEventListener('manabi:quiz-answer', (event) => {
    const detail = (event as CustomEvent).detail as
      | {
          id?: string;
          key?: string;
          area?: string;
          tags?: string[];
          correct?: boolean;
          choiceCount?: number;
        }
      | undefined;
    if (!detail) return;
    const questionId = detail.id ?? detail.key;
    if (!questionId || !questionId.startsWith('az-')) return;

    let res: ReturnType<typeof recordAnswer> | null = null;
    const { ok, profile } = updateProfile((p) => {
      res = recordAnswer(p, {
        questionId,
        band: p.settings.gradeBand,
        area: detail.area || 'day-1',
        tags: detail.tags && detail.tags.length > 0 ? detail.tags : ['general'],
        correct: Boolean(detail.correct),
        choiceCount: detail.choiceCount ?? 4,
      });
      return res.profile;
    });
    renderAll(profile);
    if (!detail.correct) return;
    const feedback = document.getElementById('review-' + questionId)?.querySelector<HTMLElement>('.quiz-feedback:not([hidden])');
    if (feedback) {
      if (ok && res) appendPracticePoints(feedback, res);
      if (ok) appendReviewLaterNote(feedback, profile, questionId);
      offerPracticeRetry(feedback);
    } else if (ok && res) {
      const answerRes = res as AnswerResult;
      const suffix = answerRes.pointsAwarded > 0 ? `（+${answerRes.pointsAwarded} XP）` : '';
      const later = hasSolvedQuestion(profile, questionId) ? '' : '　べつの日の復習でクリアになるよ。';
      showToast(`⭐ ナイス発見！${suffix}${later}`, { celebrate: answerRes.isFirstTry });
    }
  });
}

let syncSparkPetButtonFn: (() => void) | null = null;

function initSparkWidget(): void {
  const root = document.querySelector<HTMLElement>('[data-az-spark]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  let mode: ChallengeMode = 'spark';
  let level: 'all' | '3-4' | '5-6' = 'all';
  // Steps from today's first question; the first question moves by one each day.
  let index = 0;

  const tagEl = root.querySelector<HTMLElement>('[data-spark-tag]');
  const qEl = root.querySelector<HTMLElement>('[data-spark-q]');
  const choicesEl = root.querySelector<HTMLElement>('[data-spark-choices]');
  const feedbackEl = root.querySelector<HTMLElement>('[data-spark-feedback]');
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-spark-next]');
  const petBtn = root.querySelector<HTMLButtonElement>('[data-spark-pet]');
  const modeBtns = root.querySelectorAll<HTMLButtonElement>('[data-spark-mode]');
  const levelBtns = root.querySelectorAll<HTMLButtonElement>('[data-spark-level]');

  // Persist pet assistance per question ID across tab switches/re-renders.
  const petAssistByQuestion = new Map<
    string,
    { assisted: boolean; rewardProtected: boolean; eliminatedIndex?: number; message?: string }
  >();
  let renderedItem: SparkQuestion | null = null;

  function currentList(): SparkQuestion[] {
    const byMode = CHALLENGE_BANK.filter((q) => q.mode === mode);
    if (level === 'all') return byMode;
    const filtered = byMode.filter((q) => !q.band || q.band === level);
    return filtered.length > 0 ? filtered : byMode;
  }

  function updatePetButton(item: SparkQuestion | null): void {
    if (!petBtn) return;
    if (!item || item.unscored) {
      petBtn.hidden = true;
      return;
    }
    const profile = getActiveProfile(loadStore());
    const pet = profile.pet.activePetId ? SHOP_ITEM_MAP.get(profile.pet.activePetId) : null;
    if (!pet) {
      petBtn.hidden = true;
      return;
    }
    const assist = petAssistByQuestion.get(item.id);
    const persistedToday =
      profile.pet.abilityUsedDate === localDateKey() &&
      (profile.pet.assistedQuestionIds ?? []).includes(item.id);
    const alreadyUsed = Boolean(assist?.assisted) || persistedToday;
    const rem = getPetRemainingUses(profile);
    petBtn.hidden = false;
    petBtn.disabled = rem <= 0 || alreadyUsed;
    petBtn.textContent = alreadyUsed
      ? `${pet.icon} 特技をつかったよ！`
      : `${pet.icon} ${pet.abilityName ?? 'とくぎ'}を使う（残り${rem}回）`;
  }

  syncSparkPetButtonFn = () => updatePetButton(renderedItem);

  function render(): void {
    const renderedBand = getActiveProfile(loadStore()).settings.gradeBand;
    const list = currentList();
    if (list.length === 0) return;
    const position = (dailyRotationStart(localDateKey(), list.length) + index) % list.length;
    const item = list[position];
    renderedItem = item;
    const existingAssist = petAssistByQuestion.get(item.id);
    updatePetButton(item);
    modeBtns.forEach((btn) => {
      const active = btn.getAttribute('data-spark-mode') === mode;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('az-spark-tab--active', active);
    });
    if (tagEl) tagEl.textContent = `${item.tag}（${position + 1} / ${list.length}）`;
    if (qEl) qEl.textContent = item.q;
    if (feedbackEl) {
      if (existingAssist?.message) {
        feedbackEl.hidden = false;
        feedbackEl.className = 'az-spark-feedback';
        feedbackEl.textContent = existingAssist.message;
      } else {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
        feedbackEl.className = 'az-spark-feedback';
      }
    }
    if (choicesEl) {
      choicesEl.textContent = '';
      item.choices.forEach((choice, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'az-spark-choice';
        btn.dataset.choiceIndex = String(i);
        btn.textContent = choice;
        if (existingAssist?.eliminatedIndex === i) {
          btn.disabled = true;
          btn.classList.add('az-spark-choice--eliminated');
        }
        btn.addEventListener('click', () => {
          const ok = i === item.answer;
          choicesEl.querySelectorAll('button').forEach((b) => {
            b.classList.remove('az-spark-choice--ok', 'az-spark-choice--ng');
          });
          btn.classList.add(ok ? 'az-spark-choice--ok' : 'az-spark-choice--ng');

          const assist = petAssistByQuestion.get(item.id);
          let answerRes: ReturnType<typeof recordAnswer> | null = null;
          let saved = true;
          if (!item.unscored) {
            const res = updateProfile((p) => {
              answerRes = recordAnswer(p, {
                questionId: item.id,
                band: renderedBand,
                area: mode === 'marubatsu' ? 'marubatsu' : 'spark',
                tags: item.tags,
                correct: ok,
                choiceCount: item.choices.length,
                assisted: Boolean(assist?.assisted),
                rewardProtected: Boolean(assist?.rewardProtected),
              });
              return answerRes.profile;
            });
            saved = res.ok;
            renderAll(res.profile);
          }

          if (feedbackEl) {
            feedbackEl.hidden = false;
            feedbackEl.className = `az-spark-feedback ${ok ? 'az-spark-feedback--ok' : 'az-spark-feedback--ng'}`;
            if (ok) {
              const pts = saved ? ((answerRes as ReturnType<typeof recordAnswer> | null)?.pointsAwarded ?? 0) : 0;
              const xpNote = pts > 0 ? `（+${pts} XP）` : '';
              feedbackEl.textContent = `★ せいかい！ ${item.explain} ${xpNote}`.trim();
              showToast(
                item.unscored ? '🧩 なぞなぞクリア！ナイスひらめき！' : `✨ ひらめきクリア！${xpNote}`,
                { celebrate: item.unscored || (saved && Boolean((answerRes as ReturnType<typeof recordAnswer> | null)?.isFirstTry)) },
              );
            } else {
              feedbackEl.textContent = `△ おしい！ヒント：${item.hint}`;
            }
          }
          updatePetButton(item);
        });
        choicesEl.appendChild(btn);
      });
    }
  }

  petBtn?.addEventListener('click', () => {
    // Always target the currently displayed question, even if grade band changed in another tab.
    const item = renderedItem;
    if (!item || item.unscored) return;
    if (petAssistByQuestion.get(item.id)?.assisted) return;

    let abilityRes: ReturnType<typeof usePetAbility> | null = null;
    const { ok: saved, profile } = updateProfile((p) => {
      abilityRes = usePetAbility(p, new Date(), item.id);
      return abilityRes.profile;
    });
    if (!saved || !abilityRes || !(abilityRes as ReturnType<typeof usePetAbility>).ok) {
      showToast('🐾 ペットの特技はきょうの回数を使い切ったよ！');
      updatePetButton(item);
      return;
    }

    const petId = (abilityRes as ReturnType<typeof usePetAbility>).petId;
    if (petId === 'pet-owl' && choicesEl && item.choices.length >= 3) {
      const wrongBtns = Array.from(choicesEl.querySelectorAll<HTMLButtonElement>('button')).filter(
        (b) => Number(b.dataset.choiceIndex) !== item.answer,
      );
      let eliminatedIndex: number | undefined;
      if (wrongBtns.length > 0) {
        const pick = wrongBtns[Math.floor(Math.random() * wrongBtns.length)];
        pick.disabled = true;
        pick.classList.add('az-spark-choice--eliminated');
        eliminatedIndex = Number(pick.dataset.choiceIndex);
      }
      const message = '🦉 フクロウがまちがいの選択肢を1つしぼってくれたよ！';
      petAssistByQuestion.set(item.id, { assisted: true, rewardProtected: false, eliminatedIndex, message });
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.className = 'az-spark-feedback';
        feedbackEl.textContent = message;
      }
    } else if (petId === 'pet-fox') {
      const message = '🦊 キツネがまもってくれたよ！1回まちがえても初回ボーナスが守られるよ。';
      petAssistByQuestion.set(item.id, { assisted: true, rewardProtected: true, message });
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.className = 'az-spark-feedback';
        feedbackEl.textContent = message;
      }
    } else if (petId === 'pet-penguin') {
      const message = `🐧 ペンギンのヒント：${item.hint}`;
      petAssistByQuestion.set(item.id, { assisted: true, rewardProtected: false, message });
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.className = 'az-spark-feedback';
        feedbackEl.textContent = message;
      }
    } else {
      const message = `🦉 フクロウのヒント：${item.hint}`;
      petAssistByQuestion.set(item.id, { assisted: true, rewardProtected: false, message });
      if (feedbackEl) {
        feedbackEl.hidden = false;
        feedbackEl.className = 'az-spark-feedback';
        feedbackEl.textContent = message;
      }
    }
    renderAll(profile);
    updatePetButton(item);
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-spark-mode') as ChallengeMode | null;
      if (!target) return;
      mode = target;
      index = 0;
      render();
    });
  });

  levelBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-spark-level') as 'all' | '3-4' | '5-6' | null;
      if (!target) return;
      level = target;
      index = 0;
      levelBtns.forEach((b) => {
        const active = b.getAttribute('data-spark-level') === level;
        b.classList.toggle('az-spark-tab--active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      render();
    });
  });

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      index += 1;
      render();
    });
  }

  // Re-render when grade band changes so 3-4 / 5-6 spark questions switch immediately.
  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    if (btn.dataset.azSparkGradeBound === 'true') return;
    btn.dataset.azSparkGradeBound = 'true';
    btn.addEventListener('click', () => {
      index = 0;
      window.setTimeout(render, 0);
    });
  });

  render();
}

// The print card lives on the records page, which has no mini challenge, so it is bound on its own.
function initPrintButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-az-print-card]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => window.print());
  });
}

function initDetectiveCards(): void {
  function updateDetectiveCounter(): void {
    const profile = getActiveProfile(loadStore());
    const visibleCases = document.querySelectorAll<HTMLElement>('[data-az-detective-case]');
    const total = visibleCases.length;
    if (total === 0) return;
    let found = 0;
    visibleCases.forEach((el, idx) => {
      const cid = el.getAttribute('data-az-case-id') || `case-${idx}`;
      const solvedInStore = Boolean(profile.questions[`az-detective-${cid}`]?.lastCorrectAt);
      if (solvedInStore) el.classList.add('az-detective-case--solved');
      if (el.classList.contains('az-detective-case--solved')) found += 1;
    });
    document.querySelectorAll<HTMLElement>('[data-az-detective-score]').forEach((el) => {
      el.textContent =
        found === total
          ? `🎉 事件解決！（${found} / ${total} 発見）`
          : `🔎 まちがい発見：${found} / ${total}`;
      el.classList.toggle('az-detective-score--done', found === total);
    });
  }

  document.querySelectorAll<HTMLElement>('[data-az-detective-case]').forEach((caseEl, idx) => {
    if (caseEl.dataset.azBound === 'true') return;
    caseEl.dataset.azBound = 'true';
    const caseId = caseEl.getAttribute('data-az-case-id') || `case-${idx}`;
    caseEl.setAttribute('data-az-case-id', caseId);

    const buttons = caseEl.querySelectorAll<HTMLButtonElement>('[data-az-claim-btn]');
    const feedback = caseEl.querySelector<HTMLElement>('[data-az-detective-feedback]');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const isBug = btn.getAttribute('data-az-is-bug') === 'true';
        const reason = btn.getAttribute('data-az-reason') || '';

        clearPracticePicks(buttons);
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add(isBug ? 'az-claim--found' : 'az-claim--retry');
        const label = document.createElement('span');
        label.className = 'az-claim-label';
        label.textContent = isBug ? '✓ 正解！ AIのまちがい' : '○ これは正しい文';
        btn.append(label);

        let answerRes: ReturnType<typeof recordAnswer> | null = null;
        const { ok: detSaved, profile } = updateProfile((p) => {
          answerRes = recordAnswer(p, {
            questionId: `az-detective-${caseId}`,
            band: p.settings.gradeBand,
            area: 'day-2',
            tags: ['ai-check'],
            correct: isBug,
            choiceCount: buttons.length,
          });
          return answerRes.profile;
        });
        renderAll(profile);

        if (isBug) {
          caseEl.classList.add('az-detective-case--solved');
          updateDetectiveCounter();
        }

        if (feedback) {
          feedback.hidden = false;
          feedback.className = `az-detective-feedback ${isBug ? 'az-detective-feedback--found' : 'az-detective-feedback--hint'}`;
          feedback.textContent = '';
          const strong = document.createElement('strong');
          strong.textContent = isBug
            ? '✓ 正解！ AIのまちがいを見つけたね。'
            : '○ これは正しい文だよ。まちがいはほかにあるよ。';
          if (isBug && detSaved && answerRes) appendPracticePoints(strong, answerRes);
          const p = document.createElement('p');
          p.textContent = reason;
          feedback.append(strong, p);
          if (isBug && detSaved) appendReviewLaterNote(feedback, profile, `az-detective-${caseId}`);
          if (isBug) offerPracticeRetry(feedback);
        }
      });
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    if (btn.dataset.azDetectiveBound === 'true') return;
    btn.dataset.azDetectiveBound = 'true';
    btn.addEventListener('click', () => window.setTimeout(updateDetectiveCounter, 0));
  });
  updateDetectiveCounter();
}

function initJuiceSimulator(): void {
  const root = document.querySelector<HTMLElement>('[data-az-simulator="juice"]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  const state = {
    price: JUICE_START.price as number,
    stock: JUICE_START.stock as number,
    weekStocks: JUICE_WEEK.map(() => JUICE_START.stock as number),
    weatherMode: 'sunny' as keyof typeof JUICE_WEATHER,
    ecoCup: false,
    prediction: '' as '' | JuicePrediction,
  };

  const priceVal = root.querySelector<HTMLElement>('[data-sim-price-val]');
  const stockVal = root.querySelector<HTMLElement>('[data-sim-stock-val]');
  const priceInput = root.querySelector<HTMLInputElement>('[data-sim-price-input]');
  const stockInput = root.querySelector<HTMLInputElement>('[data-sim-stock-input]');
  const weekStockSelects = root.querySelectorAll<HTMLSelectElement>('[data-sim-week-stock]');
  const weatherSelect = root.querySelector<HTMLSelectElement>('[data-sim-weather]');
  const ecoCheckbox = root.querySelector<HTMLInputElement>('[data-sim-eco]');
  const runDayBtn = root.querySelector<HTMLButtonElement>('[data-sim-run-day]');
  const runWeekBtn = root.querySelector<HTMLButtonElement>('[data-sim-run-week]');
  const resultBox = root.querySelector<HTMLElement>('[data-sim-result]');
  const barsBox = root.querySelector<HTMLElement>('[data-sim-bars]');
  const insightBox = root.querySelector<HTMLElement>('[data-sim-insight]');
  const predictBtns = root.querySelectorAll<HTMLButtonElement>('[data-sim-predict]');
  const predictResultBox = root.querySelector<HTMLElement>('[data-sim-predict-result]');
  const stageSky = root.querySelector<SVGElement>('[data-sim-stage-sky]');
  const stageWeather = root.querySelector<SVGElement>('[data-sim-stage-weather]');
  const stagePrice = root.querySelector<SVGElement>('[data-sim-stage-price]');
  const stageEco = root.querySelector<SVGElement>('[data-sim-stage-eco]');
  const stageCrowd = root.querySelector<SVGElement>('[data-sim-stage-crowd]');

  const skyIcons = root.querySelectorAll<SVGElement>('[data-sim-sky-icon]');
  const scene = mountLabScene(root);
  const revenueLabel = root.querySelector<HTMLElement>('[data-sim-stage-revenue]')!;

  // Before a run the stand shows only the chosen conditions; customers and sales stay hidden
  // so the prediction above the run buttons still means something.
  function updateStageVisual(
    weather: keyof typeof JUICE_WEATHER = state.weatherMode,
    sales: JuiceDay | null = null,
    caption = '',
  ): void {
    const skyMap: Record<string, string> = { sunny: '#bae6fd', cloudy: '#cbd5e1', rainy: '#94a3b8' };
    if (stageSky) stageSky.setAttribute('fill', skyMap[weather]);
    for (const icon of skyIcons) {
      const type = icon.dataset.simSkyIcon;
      const visible = (type === 'sunny' && weather === 'sunny')
        || (type === 'cloud' && weather !== 'sunny')
        || (type === 'rain' && weather === 'rainy');
      icon.style.display = visible ? 'inline' : 'none';
    }
    if (stageWeather) stageWeather.textContent = JUICE_WEATHER[weather].label;
    if (stagePrice) stagePrice.textContent = `${state.price}円`;
    if (stageEco) stageEco.textContent = state.ecoCup ? '🌱 エコ容器' : '🥤 ふつう容器';
    if (stageCrowd) stageCrowd.textContent = sales ? `買いたい人 ${sales.demand}人` : '買いたい人 ？人';
    revenueLabel.textContent = sales ? `${caption}・売上 ${sales.revenue}円` : '開店前：売上とお客さんの数は、うごかすまでひみつ';
    scene({
      kind: 'juice', weather, people: sales?.demand ?? 0, revenue: sales?.revenue ?? 0, eco: state.ecoCup,
      sold: sales?.sold ?? 0, leftover: sales?.leftover ?? 0,
    });
  }

  function hidePrediction(): void {
    if (predictResultBox) {
      predictResultBox.hidden = true;
      predictResultBox.replaceChildren();
    }
    showMap(root!, null);
  }

  /** The chain of causes with the numbers of this run. */
  function showJuiceMap(run: { demand: number; leftover: number; profit: number }): void {
    const unitCost = JUICE_UNIT_COST + (state.ecoCup ? JUICE_ECO_EXTRA : 0);
    showMap(root!, {
      price: `${state.price}円`, demand: `${run.demand}人`, leftover: `${run.leftover}杯`,
      waste: `${run.leftover * unitCost}円`, profit: `${signed(run.profit)}円`,
    });
  }

  function syncLabels(): void {
    if (priceVal) priceVal.textContent = `${state.price}円`;
    if (stockVal) stockVal.textContent = `${state.stock}杯`;
    hidePrediction();
    updateStageVisual();
  }

  const predictionLabels: Record<JuicePrediction, string> = {
    profit: '📈 黒字でうまくいく',
    leftover: '🥤 売れ残りがふえる',
    soldout: '🏃 売り切れになる',
  };

  function renderPredictionFeedback(outcome: ReturnType<typeof describeJuiceOutcome>): void {
    if (!predictResultBox) return;
    if (!state.prediction) {
      hidePrediction();
      return;
    }
    const hit = outcome.facts[state.prediction];
    const cell = (title: string, lines: string[]) => {
      const box = document.createElement('div');
      box.className = 'az-predict-cell';
      const head = document.createElement('span');
      head.textContent = title;
      const list = document.createElement('ul');
      for (const line of lines) {
        const item = document.createElement('li');
        item.textContent = line;
        list.append(item);
      }
      box.append(head, list);
      return box;
    };
    const verdict = document.createElement('p');
    verdict.className = 'az-predict-verdict';
    verdict.textContent = hit
      ? '○ 予想どおり！ なぜそうなったか、言葉で説明してみよう。'
      : '△ 予想とちがったね。条件を1つだけ変えて、もう一度くらべてみよう。';
    predictResultBox.replaceChildren(
      cell('あなたの予想', [predictionLabels[state.prediction]]),
      cell('じっけん結果', outcome.lines),
      verdict,
    );
    predictResultBox.hidden = false;
  }

  function renderBars(rows: Array<JuiceDay & { label: string }>): void {
    if (!barsBox) return;
    const maxVal = Math.max(1000, ...rows.map((r) => Math.max(r.revenue, r.totalCost)));
    barsBox.innerHTML = rows
      .map((r) => {
        const revW = Math.min(100, Math.round((r.revenue / maxVal) * 100));
        const costW = Math.min(100, Math.round((r.totalCost / maxVal) * 100));
        const profitSign = r.profit >= 0 ? `+${r.profit}` : `${r.profit}`;
        const profitStatus = r.profit >= 0 ? '○ 黒字' : '△ 赤字';
        return `
          <div class="az-sim-row">
            <div class="az-sim-row-head">
              <strong>${r.label}</strong>
              <span>買いたい人：${r.demand}人 / 売れた：${r.sold}杯 / 売れ残り：${r.leftover}杯 / 利益：<strong>${profitSign}円（${profitStatus}）</strong></span>
            </div>
            <div class="az-sim-bar-track">
              <span class="az-sim-bar-label">売上 ${r.revenue}円</span>
              <div class="az-sim-bar az-sim-bar--rev" style="width:${revW}%"></div>
            </div>
            <div class="az-sim-bar-track">
              <span class="az-sim-bar-label">費用 ${r.totalCost}円</span>
              <div class="az-sim-bar az-sim-bar--cost" style="width:${costW}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function runSingle(): void {
    const weather = JUICE_WEATHER[state.weatherMode];
    const res = simulateJuiceDay({ price: state.price, stock: state.stock, weather: weather.demand, eco: state.ecoCup });

    if (resultBox) {
      resultBox.hidden = false;
      resultBox.innerHTML = `
        <strong>1日テストの結果（${weather.label}・${state.price}円・仕入れ${state.stock}杯・${state.ecoCup ? 'エコ容器' : 'ふつう容器'}）</strong>
        <div class="az-sim-kpis">
          <div class="az-sim-kpi"><span>買いたい人</span><strong>${res.demand}人</strong></div>
          <div class="az-sim-kpi"><span>売れた数</span><strong>${res.sold}杯</strong></div>
          <div class="az-sim-kpi"><span>売れ残り（ロス）</span><strong>${res.leftover}杯 (${res.lossRate}%)</strong></div>
          <div class="az-sim-kpi"><span>利益（売上 − 費用）</span><strong>${res.profit >= 0 ? '+' : ''}${res.profit}円</strong></div>
          <div class="az-sim-kpi"><span>Step 1（黒字・売れ残り${JUICE_DAY_MAX_LEFTOVER}杯以下）</span><strong>${res.achieved ? '★ たっせい！' : '○ もう一工夫！'}</strong></div>
        </div>
      `;
    }
    renderBars([{ ...res, label: `1日テスト（${weather.label}）` }]);
    renderPredictionFeedback(describeJuiceOutcome(res, 'day'));
    updateStageVisual(state.weatherMode, res, '1日テストの結果');
    showJuiceMap(res);

    const { ok: simSaved, profile } = updateProfile((p) => recordSimulatorRun(p, 'juice-1day', res.achieved).profile);
    renderAll(profile);
    if (simSaved && res.achieved) {
      showToast('🍋 1日テスト目標クリア！売れ残り5杯以下で黒字だよ！', { celebrate: true });
    }

    if (insightBox) {
      let tip = '';
      if (res.profit <= 0) {
        tip = 'ヒント：費用（材料費＋お店代400円）が売上より多かったよ。ねだんを少し上げるか、売れ残りをへらしてもう一度ためそう！';
      } else if (res.leftover > JUICE_DAY_MAX_LEFTOVER) {
        tip = `ヒント：黒字になったけれど、売れ残りが${res.leftover}杯あるよ。買いたい人は${res.demand}人だったね。仕入れの数を買いたい人の数に近づけると、利益もふえて食品ロスもへるよ！`;
      } else if (res.missed >= 8) {
        tip = `ヒント：売り切れで${res.missed}人が買えなかったよ！もう少し仕入れをふやすとどうなるかな？`;
      } else {
        tip = 'すばらしいバランス！黒字で、売れ残りも少ないね。天気を変えたときも同じ作戦でうまくいくか試してみよう！';
      }
      insightBox.hidden = false;
      insightBox.textContent = tip;
    }
  }

  function runFiveDays(): void {
    const week = simulateJuiceWeek({ price: state.price, stocks: state.weekStocks, eco: state.ecoCup });
    const rows = week.days.map((d, i) => ({
      ...d,
      label: `${JUICE_WEEK[i].day}日目（${JUICE_WEEK[i].label}・仕入れ${state.weekStocks[i]}杯）`,
    }));

    if (resultBox) {
      resultBox.hidden = false;
      resultBox.innerHTML = `
        <strong>5日間実験の結果（${state.price}円・仕入れ 合計${week.totalStock}杯・${state.ecoCup ? 'エコ容器' : 'ふつう容器'}）</strong>
        <div class="az-sim-kpis">
          <div class="az-sim-kpi"><span>5日間の合計販売</span><strong>${week.totalSold}杯</strong></div>
          <div class="az-sim-kpi"><span>5日間の売れ残り</span><strong>${week.totalLeftover}杯 (${week.lossRate}%)</strong></div>
          <div class="az-sim-kpi"><span>5日間の合計利益</span><strong>${week.totalProfit >= 0 ? '+' : ''}${week.totalProfit}円</strong></div>
          <div class="az-sim-kpi"><span>Step 2（黒字・ロス${JUICE_WEEK_MAX_LOSS_RATE}%以下）</span><strong>${week.achieved ? '★ たっせい！' : '○ もう一工夫！'}</strong></div>
        </div>
      `;
    }
    renderBars(rows);
    updateStageVisual('sunny', rows[4], '5日間実験の最終日');
    renderPredictionFeedback(describeJuiceOutcome(week, 'week'));
    showJuiceMap({ demand: rows.reduce((sum, day) => sum + day.demand, 0), leftover: week.totalLeftover, profit: week.totalProfit });

    let simRes: ReturnType<typeof recordSimulatorRun> | null = null;
    const { ok, profile } = updateProfile((p) => {
      simRes = recordSimulatorRun(p, 'juice-5day', week.achieved);
      return simRes.profile;
    });
    renderAll(profile);
    if (ok && week.achieved && simRes && (simRes as ReturnType<typeof recordSimulatorRun>).pointsAwarded > 0) {
      showToast(`🎉 5日間チャレンジたっせい！（+${(simRes as ReturnType<typeof recordSimulatorRun>).pointsAwarded} XP）`, {
        celebrate: true,
      });
    }

    if (insightBox) {
      const worst = rows.reduce((a, b) => (b.leftover > a.leftover ? b : a));
      insightBox.hidden = false;
      insightBox.textContent = week.achieved
        ? `おみごと！天気のへんかがある5日間でも、利益を出しつつ食品ロスを${JUICE_WEEK_MAX_LOSS_RATE}%以下におさえられたね。「なぜこの数字がうまくいったか」を言葉にしてみよう！`
        : week.totalProfit <= 0
        ? '5日間の合計が赤字だよ。ねだんと、日ごとの仕入れ数のどちらを先に見直すとよいかな？'
        : `売れ残りがいちばん多かったのは${worst.label.replace(/（.*/, '')}（${worst.leftover}杯）。下の日ごとの「買いたい人」を見て、その日の仕入れ数を近づけてみよう。`;
    }
  }

  predictBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = (btn.getAttribute('data-sim-predict') || '') as typeof state.prediction;
      state.prediction = state.prediction === val ? '' : val;
      predictBtns.forEach((b) => {
        const selected = b.getAttribute('data-sim-predict') === state.prediction;
        b.setAttribute('aria-pressed', selected ? 'true' : 'false');
        b.classList.toggle('az-predict-btn--active', selected);
      });
    });
  });

  // Presets change only the weather and the cup, so price and stock stay as the learner set them.
  const presets = {
    sunny: { weatherMode: 'sunny', ecoCup: false },
    rainy: { weatherMode: 'rainy', ecoCup: false },
    festival: { weatherMode: 'sunny', ecoCup: true },
  } as const;
  root.querySelectorAll<HTMLButtonElement>('[data-sim-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = presets[btn.dataset.simPreset as keyof typeof presets];
      Object.assign(state, preset);
      if (weatherSelect) weatherSelect.value = state.weatherMode;
      if (ecoCheckbox) ecoCheckbox.checked = state.ecoCup;
      if (insightBox) {
        insightBox.hidden = true;
        insightBox.textContent = '';
      }
      if (resultBox) {
        resultBox.hidden = true;
        resultBox.innerHTML = '';
      }
      if (barsBox) barsBox.replaceChildren();
      syncLabels();
    });
  });

  if (priceInput) {
    priceInput.value = String(state.price);
    priceInput.addEventListener('input', () => {
      state.price = Number(priceInput.value);
      syncLabels();
    });
  }
  if (stockInput) {
    stockInput.value = String(state.stock);
    stockInput.addEventListener('input', () => {
      state.stock = Number(stockInput.value);
      syncLabels();
    });
  }
  weekStockSelects.forEach((select) => {
    const index = Number(select.dataset.simWeekStock);
    select.value = String(state.weekStocks[index]);
    select.addEventListener('change', () => {
      state.weekStocks[index] = Number(select.value);
      hidePrediction();
    });
  });
  if (weatherSelect) {
    weatherSelect.value = state.weatherMode;
    weatherSelect.addEventListener('change', () => {
      state.weatherMode = weatherSelect.value as keyof typeof JUICE_WEATHER;
      syncLabels();
    });
  }
  if (ecoCheckbox) {
    ecoCheckbox.checked = state.ecoCup;
    ecoCheckbox.addEventListener('change', () => {
      state.ecoCup = ecoCheckbox.checked;
      syncLabels();
    });
  }
  if (runDayBtn) runDayBtn.addEventListener('click', runSingle);
  if (runWeekBtn) runWeekBtn.addEventListener('click', runFiveDays);

  syncLabels();
}

function initFactCheckers(): void {
  document.querySelectorAll<HTMLElement>('[data-az-fact-item]').forEach((item, idx) => {
    if (item.dataset.azBound === 'true') return;
    item.dataset.azBound = 'true';

    const factId = item.getAttribute('data-az-fact-id') || `fact-${idx + 1}`;
    const expected = item.getAttribute('data-az-fact-answer');
    const explanation = item.getAttribute('data-az-fact-explain') || '';
    const resultEl = item.querySelector<HTMLElement>('[data-az-fact-result]');
    const btns = item.querySelectorAll<HTMLButtonElement>('[data-az-fact-btn]');

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.getAttribute('data-az-fact-btn');
        const ok = picked === expected;
        clearPracticePicks(btns);
        btn.classList.add('az-fact-btn--selected');
        btn.setAttribute('aria-pressed', 'true');

        let answerRes: ReturnType<typeof recordAnswer> | null = null;
        const { ok: saved, profile } = updateProfile((p) => {
          answerRes = recordAnswer(p, {
            questionId: `az-d5-${factId}`,
            band: p.settings.gradeBand,
            area: 'day-5',
            tags: ['ai-check'],
            correct: ok,
            choiceCount: btns.length,
          });
          return answerRes.profile;
        });
        renderAll(profile);

        if (resultEl) {
          resultEl.hidden = false;
          resultEl.className = `az-fact-result ${ok ? 'az-fact-result--ok' : 'az-fact-result--retry'}`;
          if (ok) {
            resultEl.textContent = '○ せいかい！';
            if (saved && answerRes) appendPracticePoints(resultEl, answerRes);
            resultEl.append(' ', explanation);
            if (saved) appendReviewLaterNote(resultEl, profile, `az-d5-${factId}`);
            offerPracticeRetry(resultEl);
          } else {
            resultEl.textContent =
              '△ おしい！ヒント：「いつ・どこで起きたことか、今たしかめられるか？」それとも「予想や意見かな？」もういちど考えてみよう！';
          }
        }
      });
    });
  });
}

export function bootAiZemi(): void {
  // Request persistent storage to mitigate Safari ITP 7-day eviction when supported.
  navigator.storage?.persist?.().catch(() => {});

  initControls();
  initCompletionAndReset();
  initBackupWidget();
  initPracticeQuizzes();
  initQuizEventBridge();
  initSparkWidget();
  initPrintButtons();
  initDetectiveCards();
  initJuiceSimulator();
  initDayThreeLabs((lab, cleared) => {
    const { profile, ok } = updateProfile(p => recordSimulatorRun(p, lab, cleared).profile);
    renderAll(profile);
    return ok;
  });
  const refreshBaseLab = initBaseLab({
    getLevel: () => {
      const current = getActiveProfile(loadStore());
      const stage = deriveBaseLevel(current);
      return {
        level: stage.level,
        name: stage.name,
        icon: stage.icon,
        totalXp: current.points.totalEarned,
        theme: current.settings.theme,
        placedItems: current.base.placedItems,
      };
    },
    record: (experiment) => {
      const { profile, ok } = updateProfile(p => recordSimulatorRun(p, `base-lab-${experiment}`, true).profile);
      renderAll(profile);
      return ok;
    },
  });
  initIslandMapPopout();
  initIslandMapWindow({
    getGradeBand: () => getActiveProfile(loadStore()).settings.gradeBand,
    record: (activity) => {
      const { profile, ok } = updateProfile(p => recordSimulatorRun(p, `island-map-${activity}`, true).profile);
      renderAll(profile);
      return ok;
    },
    getMetVisitors: () => metSeaVisitors(getActiveProfile(loadStore())),
    recordVisitor,
  });
  // 宇宙旅行（space-trip）: the avatar's rocket trip with the Moon phase, night sky and planet activities.
  initSpaceTripPopout();
  initSpaceTrip({
    getCrew: () => {
      const current = getActiveProfile(loadStore());
      return { equipped: current.avatar.equipped, petId: current.pet.activePetId };
    },
    isCleared: (activity) => Boolean(getActiveProfile(loadStore()).missions[`sim:space-${activity}`]?.completedAt),
    record: (activity) => {
      const { profile, ok } = updateProfile(p => recordSimulatorRun(p, `space-${activity}`, true).profile);
      renderAll(profile);
      return ok;
    },
  });
  initFactCheckers();
  initPhase3Widgets(() => getActiveProfile(loadStore()), updateProfile, renderAll, showToast);
  const profile = getActiveProfile(loadStore());
  renderAll(profile);
  revealStudyLink(profile);
  revealInlineReview();

  const win = window as unknown as { __azGlobalListenersBound?: boolean };
  if (!win.__azGlobalListenersBound) {
    win.__azGlobalListenersBound = true;
    window.addEventListener('hashchange', () => {
      if (location.hash.startsWith('#resume-')) revealStudyLink(getActiveProfile(loadStore()));
      else revealLinkedProblem();
      revealInlineReview();
      if (location.hash.startsWith('#review-') || document.querySelector('.az-review-route')) {
        const active = getActiveProfile(loadStore());
        renderReviewRoute(active, deriveCurriculumProgress(active).categories);
      }
    });
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEYS.storeV2) {
        renderAll(getActiveProfile(loadStore()));
        refreshBaseLab();
      }
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) {
        renderAll(getActiveProfile(loadStore()));
        refreshBaseLab();
      }
    });
  }
}
