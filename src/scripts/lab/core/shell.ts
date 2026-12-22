// ABOUTME: Lab の四つの世界に共通の画面を動かします。レベル・手順・操作・記録・カメラと、GPU 版から軽量版への切りかえを受け持ちます。
// ABOUTME: 物理や生き物の決まりは各世界（World）にまかせ、入力した内容はページの外へ送りません。
import { OrbitCamera } from './camera';
import { changedControls, describeChange, ratioText } from './compare';
import { baseConditions, showValue, type Conditions, type Control, type LevelIndex, type Measured, type Records, type Runtime, type Value, type World } from './types';

const REFRESH_MS = 300;
const SLOW = 0.2;

export async function startLab(root: HTMLElement, world: World): Promise<void> {
  const { info } = world;
  const find = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const all = <T extends Element = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const bench = find('[data-bench]'), stage = find('[data-stage]');
  const slow = find<HTMLInputElement>('[data-slow]'), effect = find<HTMLInputElement>('[data-effect]');
  const inputs = new Map(info.controls.map((c) => [c.key, find<HTMLInputElement | HTMLSelectElement>(`[data-input="${c.key}"]`)]));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const wide = window.matchMedia('(min-width: 64rem)');
  const camera = new OrbitCamera(info.camera);

  let conditions = baseConditions(info);
  let runtime: Runtime | null = null;
  let playing = !reducedMotion.matches;
  /** 実験の画面全体のどこかが見えているか。グラフや記録を見ているあいだも計算は続ける */
  let onScreen = true;
  let stageVisible = true;
  /** 動いている途中で GPU を失った回数。作り直すのは一度だけにする */
  let failures = 0;
  let previous = 0, clock = 0, refreshed = 0, request = 0;
  let level: LevelIndex = 0;
  let step = 0;
  let measured: Measured | null = null;
  const records: Records = {};

  const say = (message: string) => { find('[data-status]').textContent = message; };
  const guided = () => find<HTMLInputElement>('input[name="lab-mode"]:checked').value === 'guided';
  const visible = (c: Control) => level >= (c.from ?? 0) && (!guided() || level >= (c.guidedFrom ?? 0));

  // ---- 計算と描画 ----

  function newCanvas(): HTMLCanvasElement {
    // 一つの canvas は WebGPU と Canvas 2D を兼ねられないので、方式を変えるたびに作り直す。
    stage.querySelector('canvas')?.remove();
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${info.scene}ドラッグか矢印キーで見る向きが、プラスとマイナスのキーで近さが変わります。`);
    stage.prepend(canvas);
    return canvas;
  }

  /** GPU 版を試し、だめなら軽量版にする。lostReason は、動いている途中で GPU を失ったとき */
  async function connect(lostReason = ''): Promise<void> {
    let reason = '';
    let next: Runtime | null = null;
    const host = () => ({
      canvas: newCanvas(), camera,
      onFailure: (why: string) => {
        // 準備の途中の失敗は、open の失敗として下で受けとる。
        if (!runtime) return;
        runtime = null;
        failures++;
        void connect(why);
      },
    });
    if (new URLSearchParams(location.search).get('engine') === 'cpu') reason = 'アドレスで軽量版を選んでいます';
    else if (failures > 1) reason = lostReason;
    else {
      try {
        next = await world.open(host());
      } catch (error) {
        reason = error instanceof Error ? error.message : 'GPU の準備に失敗しました';
      }
    }
    next ??= world.openLight(host());
    const light = next.kind === 'cpu';
    for (const control of info.controls) {
      const heavy = control.options?.filter((o) => o.heavy) ?? [];
      if (!heavy.length) continue;
      const select = inputs.get(control.key) as HTMLSelectElement;
      for (const option of select.options) option.disabled = light && heavy.some((o) => String(o.value) === option.value);
      if (light && heavy.some((o) => o.value === conditions[control.key])) {
        conditions = { ...conditions, [control.key]: control.options!.filter((o) => !o.heavy).at(-1)!.value };
      }
    }
    root.dataset.backend = next.kind;
    find('[data-engine]').textContent = light
      ? `計算のしかた：軽量版（CPU）。${reason}。${info.light}実験の決まりは同じです。`
      : '計算のしかた：GPU（WebGPU）。';
    runtime = next;
    runtime.restart(conditions);
    showConditions();
    refresh();
    draw();
    if (lostReason) say(`${lostReason}。${light ? '軽量版に切りかえて、' : ''}最初の状態からやり直しました。AとBの記録は残っています。`);
  }

  function draw(): void {
    camera.shift = wide.matches ? info.camera.shift ?? 0 : 0;
    runtime?.draw(clock, effect.checked);
  }

  function frame(now: number): void {
    const elapsed = previous ? Math.min((now - previous) / 1000, 0.1) : 0;
    previous = now;
    if (runtime) {
      if (playing) {
        const seconds = elapsed * (slow.checked ? SLOW : 1);
        clock += seconds;
        runtime.advance(seconds);
      }
      if (stageVisible) draw();
      if (now - refreshed > REFRESH_MS) {
        refreshed = now;
        refresh();
      }
    }
    schedule();
  }

  function schedule(): void {
    cancelAnimationFrame(request);
    if (playing && onScreen && !document.hidden) request = requestAnimationFrame(frame);
    else previous = 0;
  }

  /** 止めているあいだに見た目だけが変わったとき、一度だけ描く */
  function redraw(): void {
    if (!playing) requestAnimationFrame(draw);
  }

  function setPlaying(next: boolean): void {
    playing = next;
    find('[data-play]').textContent = playing ? '止める' : '動かす';
    schedule();
  }

  // ---- 表示 ----

  function showConditions(): void {
    for (const control of info.controls) {
      const input = inputs.get(control.key)!, value = conditions[control.key], text = showValue(control, value);
      input.value = String(value);
      input.closest<HTMLElement>('[data-control]')!.hidden = !visible(control) || (!!control.touched && value === control.base);
      if (!control.range && !control.touched) continue;
      input.setAttribute('aria-valuetext', text);
      find(`[data-out="${control.key}"]`).textContent = text;
    }
  }

  function refresh(): void {
    measured = runtime?.measure() ?? null;
    find('[data-span]').textContent = measured?.span ?? '';
    find('[data-state]').textContent = measured?.state ?? '';
    for (const reading of info.readings) {
      const value = measured?.values[reading.key];
      for (const el of all(`[data-read="${reading.key}"]`)) el.textContent = value == null ? '–' : reading.format(value);
    }
    for (const [id, svg] of Object.entries(runtime?.charts(level, records) ?? {})) find(`[data-chart="${id}"]`).innerHTML = svg;
    all<HTMLButtonElement>('[data-save]').forEach((button) => { button.disabled = !measured?.ready; });
  }

  function showComparison(): void {
    const { a, b } = records;
    const cell = (text: string) => `<td>${text}</td>`;
    const row = (name: string, pick: (r: NonNullable<Records['a']>) => string, ratio = '') =>
      `<tr><th scope="row">${name}</th>${cell(a ? pick(a) : '–')}${cell(b ? pick(b) : '–')}${cell(ratio)}</tr>`;
    find('[data-compare]').innerHTML = [
      ...info.controls.filter((c) => !c.aside && (visible(c) || (a && b && a.conditions[c.key] !== b.conditions[c.key])))
        .map((c) => row(c.label, (r) => showValue(c, r.conditions[c.key]))),
      ...info.readings.filter((r) => r.ratio && level >= (r.from ?? 0)).map((r) => row(
        r.label,
        (record) => { const v = record.measured.values[r.key]; return v == null ? '–' : r.format(v); },
        a && b ? ratioText(a.measured.values[r.key], b.measured.values[r.key]) : '',
      )),
    ].join('');
    find('[data-compare-note]').textContent = a && b
      ? describeChange(changedControls(info.controls, a.conditions, b.conditions))
      : a || b ? `次は条件を一つだけ変えて、${a ? 'B' : 'A'}に残しましょう。` : info.waiting;
    find<HTMLButtonElement>('[data-clear]').hidden = !a && !b;
  }

  function showLevel(): void {
    const id = find<HTMLInputElement>('input[name="lab-level"]:checked').value;
    level = info.levels.findIndex((l) => l.id === id) as LevelIndex;
    find('[data-guide]').hidden = !guided();
    all('[data-level]').forEach((el) => { el.hidden = el.dataset.level !== id; });
    all('[data-from]').forEach((el) => { el.hidden = level < Number(el.dataset.from); });
    // 見えなくなる操作は、もとの値にもどす。知らない条件が残って結果が変わるのを防ぐ。
    const base = baseConditions(info), next = { ...conditions };
    for (const control of info.controls) if (!visible(control)) next[control.key] = base[control.key];
    if (changedControls(info.controls, conditions, next).length) apply(next);
    else showConditions();
    showStep();
    refresh();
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
    conditions = world.adjust?.(conditions, next) ?? next;
    runtime?.change(conditions);
    showConditions();
    refresh();
    redraw();
  }

  for (const control of info.controls) {
    const input = inputs.get(control.key)!;
    input.addEventListener(control.range ? 'input' : 'change', () => {
      const value: Value = control.range || typeof control.options?.[0].value === 'number' ? Number(input.value) : input.value;
      apply({ ...conditions, [control.key]: value });
    });
    if (!control.aside) input.addEventListener('change', () => say('条件を変えたので、はかり直しています。'));
  }
  find('[data-play]').addEventListener('click', () => setPlaying(!playing));
  find('[data-reset]').addEventListener('click', () => {
    conditions = baseConditions(info);
    camera.home();
    runtime?.restart(conditions);
    showConditions();
    refresh();
    redraw();
    say('条件と見る向きを最初にもどしました。AとBの記録は残っています。');
  });
  effect.addEventListener('change', redraw);

  all<HTMLButtonElement>('[data-save]').forEach((button) => button.addEventListener('click', () => {
    if (!measured?.ready) return;
    const key = button.dataset.save as 'a' | 'b';
    records[key] = { conditions: { ...conditions }, measured };
    showComparison();
    refresh();
    say(`いまの結果を${key.toUpperCase()}に残しました。`);
  }));
  find('[data-clear]').addEventListener('click', () => {
    delete records.a;
    delete records.b;
    showComparison();
    refresh();
    say('AとBの記録を消しました。');
  });

  all('input[name="lab-level"]').forEach((input) => input.addEventListener('change', () => { step = 0; showLevel(); }));
  all('input[name="lab-mode"]').forEach((input) => input.addEventListener('change', showLevel));
  find('[data-prev]').addEventListener('click', () => { step = Math.max(0, step - 1); showStep(); });
  find('[data-next]').addEventListener('click', () => { step = Math.min(4, step + 1); showStep(); });
  all<HTMLInputElement>('.lab-predict input').forEach((input) => input.addEventListener('change', () => {
    input.closest('[data-level]')!.querySelector('[data-recall]')!.textContent = input.value;
  }));

  // ---- カメラ ----

  const views: Record<string, () => void> = {
    left: () => camera.rotate(0.3, 0), right: () => camera.rotate(-0.3, 0),
    up: () => camera.rotate(0, 0.15), down: () => camera.rotate(0, -0.15),
    in: () => camera.zoom(0.85), out: () => camera.zoom(1.18), home: () => camera.home(),
  };
  all<HTMLButtonElement>('[data-view]').forEach((button) => button.addEventListener('click', () => { views[button.dataset.view!](); redraw(); }));
  const keys: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', ';': 'in', '-': 'out', Home: 'home' };
  stage.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLCanvasElement) || !keys[event.key]) return;
    event.preventDefault();
    views[keys[event.key]]();
    redraw();
  });

  const pointers = new Map<number, { x: number; y: number }>();
  let grabbed = false;
  const place = (event: PointerEvent, phase: 'down' | 'move' | 'up') => {
    const box = stage.getBoundingClientRect();
    return { u: (event.clientX - box.left) / box.width, v: (event.clientY - box.top) / box.height, phase };
  };
  const touch = (event: PointerEvent, phase: 'down' | 'move' | 'up') => runtime?.touch?.(place(event, phase), apply) ?? false;
  stage.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof HTMLCanvasElement) || event.button !== 0) return;
    event.target.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    grabbed = pointers.size === 1 && touch(event, 'down');
  });
  stage.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    if (grabbed) touch(event, 'move');
    else if (pointers.size === 1) camera.rotate((event.clientX - last.x) * 0.006, (event.clientY - last.y) * 0.005);
    else {
      const other = [...pointers].find(([id]) => id !== event.pointerId)![1];
      const before = Math.hypot(last.x - other.x, last.y - other.y), after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      if (after > 1) camera.zoom(before / after);
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    redraw();
  });
  const release = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    if (grabbed) touch(event, 'up');
    grabbed = false;
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  // ページをスクロールしている途中で拡大しないように、大きく表示しているときか、Ctrl・⌘ といっしょのときだけ使う。
  stage.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey && !bench.classList.contains('is-large')) return;
    event.preventDefault();
    camera.zoom(Math.exp(event.deltaY * 0.0015));
    redraw();
  }, { passive: false });

  const large = find<HTMLButtonElement>('[data-large]');
  function setLarge(on: boolean): void {
    bench.classList.toggle('is-large', on);
    document.documentElement.classList.toggle('lab-large', on);
    large.textContent = on ? 'もとの大きさ' : '大きく表示';
    large.setAttribute('aria-pressed', String(on));
    redraw();
  }
  large.addEventListener('click', () => setLarge(!bench.classList.contains('is-large')));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && bench.classList.contains('is-large')) {
      setLarge(false);
      large.focus();
    }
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
  new ResizeObserver(redraw).observe(stage);
  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) return;
    effect.checked = false;
    setPlaying(false);
  });

  if (reducedMotion.matches) effect.checked = false;
  root.dataset.ready = '';
  showConditions();
  showLevel();
  setPlaying(playing);
  if (reducedMotion.matches) say('動きをへらす設定なので、止めてあります。「動かす」を押すと始まります。');
  await connect();
}
