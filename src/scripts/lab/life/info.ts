// ABOUTME: 生命の世界の、問い・手順・操作・はかる値・グラフの一覧です。
// ABOUTME: モデルは全レベル共通です。ここの文章はビルド時に静的な HTML になり、JavaScript がなくても読めます。
import type { Level, WorldInfo } from '../core/types';
import { showReleased } from './scenery';

const whole = (v: number) => Math.round(v).toLocaleString('ja-JP');
const fixed = (digits: number) => (v: number) => v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const save = (key: 'A' | 'B') => `36か月（ふつうの進み方で約18秒）以上待ち、「いまの結果を${key}に残す」を<ruby>押<rt>お</rt></ruby>します。`;

const levels: Level[] = [
  {
    id: 'junior', label: '中学生',
    question: 'キツネがいなくなると、ウサギは増え続ける？',
    choices: ['どこまでも増え続ける', '増えるが、どこかで止まる', 'ほとんど変わらない'],
    steps: [
      ['森には、草、草を食べるウサギ、ウサギを食べるキツネがいます。', 'はじめのキツネを0匹にすると、ウサギと草の量はどうなると思いますか。'],
      [`キツネが12匹のまま、${save('A')}`, `次に、はじめのキツネの数だけを0匹に変えて、${save('B')}`],
      ['ウサギの平均の数は何倍になりましたか。草の量はどうなりましたか。', '森の地面の色も見くらべてみましょう。茶色い所は、草が食べられて少なくなった所です。'],
      ['キツネは、ウサギだけでなく草の量にも関係していました。「食べる」「食べられる」ということばを使って、三つのつながりを説明してみましょう。'],
      ['草の育つ速さを50%にすると、ウサギとキツネはどうなりますか。先に予想してから試しましょう。'],
    ],
    hints: ['ウサギが増えると、一匹が食べられる草は減ります。食べ物が足りないウサギは、子をふやせません。', '草 → ウサギ → キツネ、とつながっています。一つが変わると、となりの生き物から順にえいきょうが伝わります。'],
  },
  {
    id: 'high', label: '高校生',
    question: '草の生産量が増えたとき、増えるのはウサギ？　それともキツネ？',
    choices: ['ウサギだけが増える', 'キツネだけが増える', '両方が同じ割合で増える', '条件によって変わる'],
    steps: [
      ['草は生産者、ウサギは一次消費者、キツネは二次消費者です。草の育つ速さを150%にしたとき、それぞれの平均の数がどう変わるかを予想しましょう。'],
      [`草の育つ速さが100%のとき、${save('A')}`, `草の育つ速さだけを150%に変えて、${save('B')}`],
      ['ウサギ・キツネ・草の平均は、それぞれ何倍になりましたか。', '数のグラフで、ウサギが多い時期とキツネが多い時期は、どちらが先に来ますか。'],
      ['「一月に食べられた数」も使って、増えたぶんのエネルギーがどの段階へ渡ったかを説明しましょう。'],
      ['同じ実験を、キツネ0匹でも行いましょう。キツネがいるときと、草とウサギの増え方はどうちがいますか。'],
    ],
    hints: ['ウサギが増えるとキツネが増え、キツネが増えるとウサギが減ります。上の段階が、下の段階の増え方をおさえることがあります。', '一回の結果には偶然のばらつきがあります。何度か記録を取り直して、いつも同じ向きに変わるかを確かめましょう。'],
  },
  {
    id: 'undergraduate', label: '大学生',
    question: '一匹ずつのモデルは、ロトカ・ボルテラ方程式と同じようにふるまう？',
    choices: ['同じ閉じた軌道をくり返す', '振動は弱まり、偶然のゆらぎが残る', '必ず発散する'],
    steps: [
      ['ロトカ・ボルテラ方程式では、捕食者と被食者の数は、初期値で決まる閉じた曲線の上を回ります。このモデルには、草の量の上限、見える範囲、満腹、一匹ずつの偶然があります。相図の形を予想しましょう。'],
      [`はじめのキツネを12匹にして、${save('A')}`, `はじめのキツネだけを40匹にして、${save('B')}`],
      ['相図の軌跡は、時間とともにどこへ向かいますか。はじめの数のちがいは、36か月後にも残っていますか。'],
      ['被食者に環境収容力を入れた方程式と、捕食者に飽和（ホリングII型）を入れた方程式で、共存する平衡点の安定性がどう変わるかを考え、このモデルのふるまいと比べましょう。'],
      ['ウサギの増えやすさを150%にすると、振れ幅は大きくなりますか。「富栄養化の逆説」と合うかどうかを調べましょう。'],
    ],
    hints: ['環境収容力は振動を弱め、飽和は振動を強める向きにはたらきます。', '「数のばらつき」は、最近24か月の標準偏差を平均でわった値です。平衡点が安定でも、偶然のゆらぎのために0にはなりません。'],
  },
  {
    id: 'graduate', label: '大学院生',
    question: 'この森のキツネが絶滅する確率を、一回の実験から言える？',
    choices: ['一回で十分に言える', '種を変えた多数の試行が必要', '方程式の平衡点だけで決まる'],
    steps: [
      ['出生・死亡・捕獲は確率的に起こります。平均が数匹しかないキツネでは、人口学的なゆらぎによる絶滅が問題になります。外からの出入りを「なし」にしたとき、何が起こるかを予想しましょう。'],
      [`外からの出入りを「なし」、乱数の種を1にして、${save('A')}`, `乱数の種だけを2に変えて、${save('B')}`],
      ['種を1から8まで変えて、キツネがいなくなった月を記録しましょう。平均と、ばらつきはどのくらいですか。'],
      ['絶滅までの時間の分布から、絶滅確率の信頼区間を求める手順を書きましょう。条件を選び直しながら試したときに起こる、多重比較の問題にもふれましょう。'],
      ['このモデルの結果から現実の森について言えること、言えないことを分けましょう。妥当性を確かめるには、どんな観測データが必要ですか。'],
    ],
    hints: ['8回の試行だけでは、割合の信頼区間はかなり広くなります。', '種の番号が同じなら、いつも同じ結果になります。再現できることと、結果が確かなことは別です。'],
  },
];

export const info: WorldInfo = {
  id: 'life',
  title: '生命の世界',
  scene: '木にかこまれた草地で、ウサギが草を食べ、キツネがウサギを追っています。',
  legend: 'だいだい色の輪がキツネ、白い輪がウサギです。地面が茶色い所は草が少ない所です。動物は、見やすいように大きく描いています。',
  basis: '森の広さや「月」は、しくみを見るためのものです。本物の森の数を表すものではありません。',
  waiting: '36か月たつと、結果を残せます。',
  light: '木や動物の絵をかんたんにしています。',
  effect: '動物に輪の目印をつける',
  opening: { place: 'rabbit', yaw: 0.6, pitch: 0.12, distance: 3.4, shift: -0.2, lead: '草をウサギが食べ、ウサギをキツネが食べる。小さな森の数を変えて、つながりを確かめます。' },
  closePace: 0.1,
  places: [
    { id: 'rabbit', label: 'ウサギ', text: '草を食べて元気をため、動くと使います。キツネが近づくと逃げます。追っているのは、たくさんいるうちの一匹です。' },
    { id: 'fox', label: 'キツネ', text: 'おなかがすくと、見える所にいるウサギを追いかけます。つかまえられないと、元気がなくなっていきます。' },
  ],
  camera: { target: [0, 0, 1], yaw: 0.5, pitch: 0.4, distance: 25, pitchRange: [0.05, 1.5], distanceRange: [7, 60], shift: 0.12 },
  levels,
  controls: [
    { key: 'rabbits', label: 'はじめのウサギ', base: 150, range: { min: 0, max: 400, step: 10 }, format: (v) => `${v}匹` },
    { key: 'foxes', label: 'はじめのキツネ', base: 12, lead: true, range: { min: 0, max: 60, step: 2 }, format: (v) => `${v}匹` },
    { key: 'grass', label: '草の育つ速さ', base: 100, range: { min: 20, max: 200, step: 10 }, format: (v) => `${v}%` },
    { key: 'breeding', label: 'ウサギの増えやすさ', base: 100, range: { min: 20, max: 200, step: 10 }, format: (v) => `${v}%`, guidedFrom: 1 },
    { key: 'open', label: '外からの出入り', base: 'yes', from: 3, options: [{ value: 'yes', label: 'ときどき入ってくる' }, { value: 'no', label: 'なし' }] },
    { key: 'seed', label: '乱数の種', base: 1, from: 2, options: [1, 2, 3, 4, 5, 6, 7, 8].map((value) => ({ value, label: `${value}` })) },
    { key: 'pace', label: '時間の進み方', base: 2, aside: true, options: [{ value: 1, label: 'ゆっくり（1秒で1か月）' }, { value: 2, label: 'ふつう（1秒で2か月）' }, { value: 6, label: 'はやい（1秒で6か月）' }] },
    { key: 'tool', label: '地面をおすと', base: 'look', aside: true, options: [{ value: 'look', label: '見る向きを変える' }, { value: 'rabbit', label: 'ウサギを5匹放す' }, { value: 'fox', label: 'キツネを1匹放す' }] },
    { key: 'released', label: '放した動物', base: '', touched: (v) => showReleased(v as string) },
  ],
  readings: [
    { key: 'rabbits', label: 'ウサギ', format: (v) => `${whole(v)}匹`, main: true },
    { key: 'foxes', label: 'キツネ', format: (v) => `${whole(v)}匹`, main: true },
    { key: 'cover', label: '草の量', note: 'いっぱいに育ったときを100%', format: (v) => `${whole(v)}%`, main: true },
    { key: 'meanRabbits', label: 'ウサギの平均', note: '最近24か月', format: (v) => `${whole(v)}匹`, ratio: true },
    { key: 'meanFoxes', label: 'キツネの平均', note: '最近24か月', format: (v) => `${fixed(1)(v)}匹`, ratio: true },
    { key: 'meanCover', label: '草の量の平均', note: '最近24か月', format: (v) => `${whole(v)}%`, ratio: true },
    { key: 'caught', label: '一月に食べられた数', note: '最近24か月の平均', format: (v) => `${fixed(1)(v)}匹`, from: 1, ratio: true },
    { key: 'spread', label: 'ウサギの数のばらつき', note: '標準偏差÷平均', format: (v) => `${whole(v * 100)}%`, from: 2, ratio: true },
  ],
  charts: [
    { id: 'rabbits', title: 'ウサギの数', keys: [{ name: 'ウサギ', kind: 'mean' }] },
    { id: 'foxes', title: 'キツネの数', keys: [{ name: 'キツネ', kind: 'second' }] },
    { id: 'cover', title: '草の量', note: '%', keys: [{ name: '草', kind: 'third' }] },
    { id: 'phase', title: 'ウサギとキツネの相図', from: 2, keys: [{ name: '通った道', kind: 'mean' }, { name: 'いま', kind: 'now' }] },
  ],
};
