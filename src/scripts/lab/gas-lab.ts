// ABOUTME: 気体の実験室の画面を動かします。操作・測定・グラフ・A/B の記録と、GPU 版から軽量版への切りかえを受け持ちます。
// ABOUTME: 物理は gas-model.ts、計算と描画は各 backend にまかせ、入力した内容はページの外へ送りません。
import { BASE, DT, SEED, createParticles, gasConditions, pressureSpread, theoryPressure, type Conditions, type Distribution } from './gas-model';
import { VIEW_HEIGHT, VIEW_WIDTH, type GasBackend, type Rgb, type ViewStyle } from './gas-view';
import { createCpuBackend } from './gas-cpu';
import { createWebGpuBackend } from './gas-webgpu';
import { COUNTS, LEVELS, MAX_CPU_COUNT } from './gas-levels';
import { pressureChart, speedChart, volumeChart } from './gas-chart';
import { Observation, SECONDS_TO_RECORD, STEPS_PER_SAMPLE, StepClock, compareRecords, describeComparison, type GasRecord } from './gas-observation';

const number = (value: number, digits = 2) => value.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const readPressure = (value: number) => number(value, value >= 100 ? 0 : value >= 10 ? 1 : 2);
const percent = (value: number) => `${number(value * 100, value < 0.1 ? 1 : 0)}%`;

export async function startGasLab(root: HTMLElement): Promise<void> {
  const find = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const all = <T extends Element = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const stage = find('[data-stage]');
  const playButton = find<HTMLButtonElement>('[data-play]');
  const temperature = find<HTMLInputElement>('#gas-temperature');
  const volume = find<HTMLInputElement>('#gas-volume');
  const count = find<HTMLSelectElement>('#gas-count');
  const distribution = find<HTMLSelectElement>('#gas-distribution');
  const slow = find<HTMLInputElement>('[data-slow]');
  const marks = find<HTMLInputElement>('[data-marks]');
  const status = find('[data-status]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let conditions: Conditions = { ...BASE };
  let backend: GasBackend | null = null;
  let playing = !reducedMotion.matches;
  /** 実験の画面全体のどこかが見えているか。グラフや記録を見ているあいだも測定は続ける */
  let onScreen = true;
  let stageVisible = true;
  let previous = 0;
  let level = 0;
  let step = 0;
  let style = readStyle(root, marks.checked);
  const records: Partial<Record<'a' | 'b', GasRecord>> = {};
  const observation = new Observation();
  const clock = new StepClock();
  let pointAt: ((ratio: number) => number) | null = null;

  const say = (message: string) => { status.textContent = message; };
  const isGuided = () => find<HTMLInputElement>('input[name="gas-mode"]:checked').value === 'guided';

  // ---- 計算と描画 ----

  function newCanvas(): HTMLCanvasElement {
    // 一つの canvas は WebGPU と Canvas 2D を兼ねられないので、方式を変えるたびに作り直す。
    stage.querySelector('canvas')?.remove();
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '入れ物の中を粒が飛び回り、壁ではね返っています。はかった値は「はかった値」の欄で読めます。');
    stage.append(canvas);
    return canvas;
  }

  const events = {
    onSample(sample: Parameters<Observation['add']>[0]) {
      observation.add(sample);
      showResults();
    },
    onFailure(reason: string) {
      backend = null;
      void connect(true, reason);
    },
  };

  /** GPU 版を試し、だめなら軽量版にする。lost は動いている途中で GPU を失ったとき */
  async function connect(lost = false, lostReason = ''): Promise<void> {
    let reason = '';
    let next: GasBackend | null = null;
    if (new URLSearchParams(location.search).get('engine') === 'cpu') {
      reason = 'アドレスで軽量版を選んでいます';
    } else {
      try {
        next = await createWebGpuBackend(newCanvas(), COUNTS.at(-1)!, events);
      } catch (error) {
        reason = error instanceof Error ? error.message : 'GPU の準備に失敗しました';
      }
    }
    next ??= createCpuBackend(newCanvas(), events);
    const light = next.kind === 'cpu';
    for (const option of count.options) option.disabled = light && Number(option.value) > MAX_CPU_COUNT;
    if (light && conditions.count > MAX_CPU_COUNT) {
      conditions = { ...conditions, count: MAX_CPU_COUNT };
      count.value = String(MAX_CPU_COUNT);
    }
    root.dataset.backend = next.kind;
    find('[data-engine]').textContent = light
      ? `計算のしかた：軽量版（CPU）。${reason}。粒は${MAX_CPU_COUNT.toLocaleString('ja-JP')}個までですが、実験の決まりは同じです。`
      : '計算のしかた：GPU（WebGPU）。';
    backend = next;
    restart();
    if (lost) say(`${lostReason}。${light ? '軽量版に切りかえて、' : ''}粒を最初の位置からやり直しました。AとBの記録は残っています。`);
  }

  function restart(): void {
    backend?.reset(createParticles(conditions.count, SEED, conditions.distribution), gasConditions(conditions));
    newSegment();
  }

  function newSegment(): void {
    clock.restartSample();
    observation.startSegment();
    showConditions();
    showResults();
    draw();
  }

  const draw = () => backend?.draw(style);

  function frame(now: number): void {
    const elapsed = previous ? (now - previous) / 1000 : 0;
    previous = now;
    if (backend && playing && onScreen) {
      for (const part of clock.advance(Math.min(elapsed, 0.1), slow.checked ? 0.2 : 1)) {
        backend?.step(part.steps);
        if (part.sample) backend?.sample();
      }
      if (stageVisible) draw();
    }
    schedule();
  }

  let request = 0;
  function schedule(): void {
    cancelAnimationFrame(request);
    if (playing && onScreen && !document.hidden) request = requestAnimationFrame(frame);
    else previous = 0;
  }

  function setPlaying(next: boolean): void {
    playing = next;
    playButton.textContent = playing ? '止める' : '動かす';
    schedule();
  }

  // ---- 表示 ----

  function showConditions(): void {
    const { temperature: t, volume: v } = conditions;
    const set = (name: string, text: string) => { find(`[data-out="${name}"]`).textContent = text; };
    set('temperature', `${t} K（${t - 273}℃）`);
    set('volume', `${Math.round(v * 100)}%`);
    temperature.setAttribute('aria-valuetext', `${t}ケルビン、約${t - 273}度`);
    volume.setAttribute('aria-valuetext', `基準の${Math.round(v * 100)}パーセント`);
    const box = find('[data-box]');
    box.style.width = `${(gasConditions(conditions).width / VIEW_WIDTH) * 100}%`;
    box.style.height = `${(1 / VIEW_HEIGHT) * 100}%`;
  }

  function showResults(): void {
    const summary = observation.summary();
    const theory = theoryPressure(conditions);
    const read = (name: string, text: string) => { find(`[data-read="${name}"]`).textContent = text; };
    find('[data-measured]').textContent = summary ? `${number(summary.seconds, 1)}秒間の平均` : 'はかり始めます';
    read('hits', summary ? `${number(summary.hitsPerSecond, 0)}回` : '–');
    read('energy', summary ? number(summary.energy) : '–');
    read('pressure', summary ? readPressure(summary.pressure) : '–');
    read('theory', readPressure(theory));
    read('spread', summary?.spread != null ? percent(summary.spread) : 'はかっています');
    read('spread-theory', percent(pressureSpread(gasConditions(conditions), STEPS_PER_SAMPLE * DT)));

    const chart = pressureChart(observation.points, level >= 1 ? theory : null);
    find('[data-chart="pressure"]').innerHTML = chart.svg;
    pointAt = chart.xToIndex;
    if (level >= 1) {
      const dots = (['a', 'b'] as const).flatMap((key) => (records[key] ? [{ name: key.toUpperCase(), record: records[key] }] : []));
      find('[data-chart="volume"]').innerHTML = volumeChart(summary ? [{ name: 'いま', record: { conditions, summary } }, ...dots] : dots);
    }
    if (level >= 2) find('[data-chart="speed"]').innerHTML = speedChart(summary, conditions);

    const ready = (summary?.seconds ?? 0) >= SECONDS_TO_RECORD;
    all<HTMLButtonElement>('[data-save]').forEach((button) => { button.disabled = !ready; });
  }

  function showComparison(): void {
    const { a, b } = records;
    const cells = (name: string, pick: (r: GasRecord) => string, ratio = '') =>
      `<tr><th scope="row">${name}</th><td>${a ? pick(a) : '–'}</td><td>${b ? pick(b) : '–'}</td><td>${ratio}</td></tr>`;
    const c = a && b ? compareRecords(a, b) : null;
    const times = (value?: number) => (value === undefined ? '' : `約${number(value, value < 10 ? 2 : 0)}倍`);
    find('[data-compare]').innerHTML = [
      cells('温度', (r) => `${r.conditions.temperature} K`),
      cells('大きさ', (r) => `${Math.round(r.conditions.volume * 100)}%`),
      cells('粒の数', (r) => `${r.conditions.count.toLocaleString('ja-JP')}個`),
      level >= 2 || a?.conditions.distribution === 'single' || b?.conditions.distribution === 'single'
        ? cells('速さの決め方', (r) => (r.conditions.distribution === 'single' ? '全部同じ' : 'マクスウェル')) : '',
      cells('当たった回数／秒', (r) => `${number(r.summary.hitsPerSecond, 0)}回`, times(c?.hitsPerSecond)),
      cells('運動エネルギー', (r) => number(r.summary.energy), times(c?.energy)),
      cells('圧力', (r) => readPressure(r.summary.pressure), times(c?.pressure)),
      level >= 3 ? cells('圧力のゆらぎ', (r) => (r.summary.spread === null ? '–' : percent(r.summary.spread)),
        times(a?.summary.spread && b?.summary.spread ? b.summary.spread / a.summary.spread : undefined)) : '',
      cells('はかった時間', (r) => `${number(r.summary.seconds, 1)}秒`),
    ].join('');
    find('[data-compare-note]').textContent = c
      ? describeComparison(c)
      : a || b ? `次は条件を一つだけ変えて、${a ? 'B' : 'A'}に残しましょう。` : `条件を決めて${SECONDS_TO_RECORD}秒以上はかると、結果を残せます。`;
    find<HTMLButtonElement>('[data-clear]').hidden = !a && !b;
  }

  function showLevel(): void {
    const id = find<HTMLInputElement>('input[name="gas-level"]:checked').value;
    level = LEVELS.findIndex((l) => l.id === id);
    root.dataset.levelIndex = String(level);
    const free = !isGuided();
    find('[data-guide]').hidden = free;
    all('[data-level]').forEach((el) => { el.hidden = el.dataset.level !== id; });
    all('[data-min-level]').forEach((el) => { el.hidden = level < Number(el.dataset.minLevel); });
    // 粒の数は、案内つきの中学生・高校生では固定する。速さの決め方は大学生から。
    find('[data-control="count"]').hidden = !free && level < 2;
    find('[data-control="distribution"]').hidden = level < 2;
    const fixed: Conditions = {
      ...conditions,
      count: !free && level < 2 ? BASE.count : conditions.count,
      distribution: level < 2 ? 'maxwell' : conditions.distribution,
    };
    if (fixed.count !== conditions.count || fixed.distribution !== conditions.distribution) apply(fixed);
    showStep();
    showResults();
    showComparison();
  }

  function showStep(): void {
    all('[data-step]').forEach((el) => { el.hidden = Number(el.dataset.step) !== step; });
    find('[data-step-count]').textContent = `${step + 1} / 5`;
    find<HTMLButtonElement>('[data-prev]').disabled = step === 0;
    find<HTMLButtonElement>('[data-next]').disabled = step === 4;
  }

  // ---- 操作 ----

  function apply(next: Conditions): void {
    const rebuild = next.count !== conditions.count || next.distribution !== conditions.distribution;
    conditions = next;
    temperature.value = String(next.temperature);
    volume.value = String(Math.round(next.volume * 100));
    count.value = String(next.count);
    distribution.value = next.distribution;
    if (rebuild) restart();
    else {
      backend?.setConditions(gasConditions(next));
      newSegment();
    }
  }

  temperature.addEventListener('input', () => apply({ ...conditions, temperature: Number(temperature.value) }));
  volume.addEventListener('input', () => apply({ ...conditions, volume: Number(volume.value) / 100 }));
  count.addEventListener('change', () => apply({ ...conditions, count: Number(count.value) }));
  distribution.addEventListener('change', () => apply({ ...conditions, distribution: distribution.value as Distribution }));
  for (const control of [temperature, volume, count, distribution]) {
    control.addEventListener('change', () => say('条件を変えたので、平均をはかり直しています。'));
  }

  playButton.addEventListener('click', () => setPlaying(!playing));
  find('[data-reset]').addEventListener('click', () => {
    observation.clear();
    conditions = { ...BASE };
    apply({ ...BASE });
    restart();
    say('条件と粒を最初にもどしました。AとBの記録は残っています。');
  });
  marks.addEventListener('change', () => {
    style = readStyle(root, marks.checked);
    draw();
  });

  all<HTMLButtonElement>('[data-save]').forEach((button) => button.addEventListener('click', () => {
    const summary = observation.summary();
    if (!summary) return;
    const key = button.dataset.save as 'a' | 'b';
    records[key] = { conditions: { ...conditions }, summary };
    showComparison();
    showResults();
    say(`いまの結果を${key.toUpperCase()}に残しました。`);
  }));
  find('[data-clear]').addEventListener('click', () => {
    delete records.a;
    delete records.b;
    showComparison();
    showResults();
    say('AとBの記録を消しました。');
  });

  all('input[name="gas-level"]').forEach((input) => input.addEventListener('change', () => { step = 0; showLevel(); }));
  all('input[name="gas-mode"]').forEach((input) => input.addEventListener('change', showLevel));
  find('[data-prev]').addEventListener('click', () => { step = Math.max(0, step - 1); showStep(); });
  find('[data-next]').addEventListener('click', () => { step = Math.min(4, step + 1); showStep(); });
  all<HTMLInputElement>('.gas-predict input').forEach((input) => input.addEventListener('change', () => {
    input.closest('[data-level]')!.querySelector('[data-recall]')!.textContent = input.value;
  }));

  find('[data-chart="pressure"]').addEventListener('pointermove', (event) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const point = observation.points[pointAt?.((event.clientX - box.left) / box.width) ?? -1];
    if (point) find('[data-readout]').textContent = `${number(point.time, 1)}秒：0.5秒間の圧力 ${readPressure(point.pressure)}、平均 ${readPressure(point.average)}`;
  });

  // ---- 見えていないとき・見た目が変わったとき ----

  const visibility = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (target === stage) stageVisible = isIntersecting;
      else onScreen = isIntersecting;
    }
    schedule();
  });
  visibility.observe(root);
  visibility.observe(stage);
  document.addEventListener('visibilitychange', schedule);
  new ResizeObserver(draw).observe(stage);
  new MutationObserver(() => {
    style = readStyle(root, marks.checked);
    draw();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return;
    marks.checked = false;
    style = readStyle(root, false);
    setPlaying(false);
  });

  if (reducedMotion.matches) {
    marks.checked = false;
    style = readStyle(root, false);
  }
  root.dataset.ready = '';
  setPlaying(playing);
  showConditions();
  showLevel();
  if (reducedMotion.matches) say('動きをへらす設定なので、止めてあります。「動かす」を押すと始まります。');
  await connect();
}

/** CSS で決めた色を、描画に使う数に直す */
function readStyle(root: HTMLElement, showMarks: boolean): ViewStyle {
  const probe = getComputedStyle(root);
  const color = (name: string): Rgb => {
    const hex = probe.getPropertyValue(name).trim().slice(1);
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
  };
  return { slow: color('--gas-slow'), fast: color('--gas-fast'), mark: color('--gas-mark'), ink: color('--gas-ink'), showMarks };
}
