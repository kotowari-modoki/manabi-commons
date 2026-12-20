// ABOUTME: Wires the base-lab play window (magnets, mirror light, pendulum) and the button that opens it in its own window.
// ABOUTME: Reads the base level to unlock experiments and records one play mission per experiment when its goal is met.
import {
  BASE_LAB_EXPERIMENTS,
  changedPendulumConditions,
  checkHiddenPoleGuess,
  magnetMeeting,
  mirrorLight,
  pendulumTenSwings,
  unlockedExperiments,
  type ExperimentId,
  type PendulumSetup,
  type Pole,
} from './ai-zemi-base-lab-logic';

export interface BaseLabDeps {
  getLevel: () => { level: number; name: string; icon: string; xpToLab: number };
  record: (experiment: ExperimentId) => boolean;
}

const WINDOW_NAME = 'az-base-lab';

export function initBaseLabOpener(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-az-base-lab-open]').forEach((link) => {
    if (link.dataset.azBound === 'true') return;
    link.dataset.azBound = 'true';
    link.addEventListener('click', (event) => {
      const opened = window.open(link.href, WINDOW_NAME, 'popup,width=900,height=700');
      if (opened) {
        event.preventDefault();
        opened.focus();
      }
      // When the popup is blocked, the link's own target opens the lab in a new tab.
    });
  });
}

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function checked(root: HTMLElement, name: string): string | null {
  return root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? null;
}

function showTakeaway(root: HTMLElement, id: ExperimentId, extra: string, saved: boolean): void {
  const exp = BASE_LAB_EXPERIMENTS.find((e) => e.id === id)!;
  const box = root.querySelector<HTMLElement>(`[data-az-blab-takeaway="${id}"]`)!;
  box.textContent = '';
  const title = document.createElement('p');
  title.innerHTML = '<strong>③ わかったこと</strong>';
  const body = document.createElement('p');
  body.textContent = `${exp.takeaway}${extra}`;
  const link = document.createElement('a');
  link.href = exp.textbookHref;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = '📘 教科書でくわしく読む';
  box.append(title, body, link);
  if (!saved) {
    const warn = document.createElement('p');
    warn.textContent = 'この端末に記録を保存できませんでした。';
    box.append(warn);
  }
  box.hidden = false;
}

function initMagnet(root: HTMLElement, record: BaseLabDeps['record']): void {
  const card = root.querySelector<HTMLElement>('[data-az-blab-exp="magnet"]');
  if (!card) return;
  const facing: Record<'left' | 'right', Pole> = { left: 'N', right: 'N' };
  const tried = new Set<string>();
  const result = card.querySelector<HTMLElement>('[data-az-blab-result="magnet"]')!;
  const triedText = card.querySelector<HTMLElement>('[data-az-magnet-tried]')!;
  const mystery = card.querySelector<HTMLElement>('[data-az-magnet-mystery]')!;
  const hidden: Pole = Math.random() < 0.5 ? 'N' : 'S';
  let done = false;

  const paint = () => {
    (['left', 'right'] as const).forEach((side) => {
      const near = facing[side];
      const far: Pole = near === 'N' ? 'S' : 'N';
      const color = (p: Pole) => (p === 'N' ? '#ef4444' : '#3b82f6');
      card.querySelector(`[data-az-magnet-near="${side}"]`)!.setAttribute('fill', color(near));
      card.querySelector(`[data-az-magnet-far="${side}"]`)!.setAttribute('fill', color(far));
      card.querySelector(`[data-az-magnet-near-label="${side}"]`)!.textContent = near;
      card.querySelector(`[data-az-magnet-far-label="${side}"]`)!.textContent = far;
    });
    card.style.setProperty('--az-magnet-shift', '0px');
  };
  paint();

  card.querySelectorAll<HTMLButtonElement>('[data-az-magnet-flip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const side = btn.dataset.azMagnetFlip as 'left' | 'right';
      facing[side] = facing[side] === 'N' ? 'S' : 'N';
      result.textContent = '';
      paint();
    });
  });

  card.querySelector('[data-az-blab-try="magnet"]')!.addEventListener('click', () => {
    const guess = checked(card, 'az-magnet-predict');
    if (!guess) {
      result.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const outcome = magnetMeeting(facing.left, facing.right);
    card.style.setProperty('--az-magnet-shift', outcome === 'attract' ? '28px' : '-22px');
    const pair = `${facing.left}と${facing.right}`;
    tried.add([facing.left, facing.right].sort().join(''));
    const verb = outcome === 'attract' ? '引き合った' : 'しりぞけ合った';
    result.textContent = `${pair}を向かい合わせたら、${verb}！ ${guess === outcome ? '予想どおり！' : '予想とちがったね。なぜかな？'}`;
    triedText.textContent = `ためした組み合わせ：${[...tried].map((t) => `${t[0]}と${t[1]}`).join('、')}（NとN・NとS・SとSの3つをためそう）`;
    if (tried.size === 3) mystery.hidden = false;
  });

  const probeResult = card.querySelector<HTMLElement>('[data-az-mystery-probe-result]')!;
  card.querySelectorAll<HTMLButtonElement>('[data-az-mystery-probe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const probe = btn.dataset.azMysteryProbe as Pole;
      const outcome = magnetMeeting(probe, hidden);
      probeResult.textContent = `${probe}極を近づけたら、${outcome === 'attract' ? '引き合った' : 'しりぞけ合った'}よ。`;
    });
  });
  const mysteryResult = card.querySelector<HTMLElement>('[data-az-mystery-result]')!;
  card.querySelectorAll<HTMLButtonElement>('[data-az-mystery-guess]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!probeResult.textContent) {
        mysteryResult.textContent = 'まずN極かS極を近づけて、動きを見てみよう。';
        return;
      }
      if (checkHiddenPoleGuess(hidden, btn.dataset.azMysteryGuess as Pole)) {
        mysteryResult.textContent = `せいかい！ かくれたはしは${hidden}極だったよ。`;
        if (!done) {
          done = true;
          showTakeaway(card, 'magnet', ' しりぞけ合う動きを見れば、かくれた極も見分けられる。', record('magnet'));
        }
      } else {
        mysteryResult.textContent = 'ざんねん。しりぞけ合うのは同じ極どうしだったね。もう一度考えよう。';
      }
    });
  });
}

function initLight(root: HTMLElement, record: BaseLabDeps['record']): void {
  const card = root.querySelector<HTMLElement>('[data-az-blab-exp="light"]');
  if (!card) return;
  const slider = card.querySelector<HTMLInputElement>('input[name="az-light-mirrors"]')!;
  const count = card.querySelector<HTMLElement>('[data-az-light-count]')!;
  const mirrorsG = card.querySelector<SVGGElement>('[data-az-light-mirrors]')!;
  const beamsG = card.querySelector<SVGGElement>('[data-az-light-beams]')!;
  const target = card.querySelector<SVGCircleElement>('[data-az-light-target]')!;
  const thermo = card.querySelector<SVGRectElement>('[data-az-light-thermo]')!;
  const result = card.querySelector<HTMLElement>('[data-az-blab-result="light"]')!;
  const table = card.querySelector<HTMLTableElement>('[data-az-light-table]')!;
  const tried = new Set<number>();
  let done = false;
  const NS = 'http://www.w3.org/2000/svg';
  const targetFills = ['#94a3b8', '#fde68a', '#fcd34d', '#fbbf24'];
  const looks = ['暗い（光が当たっていない）', '明るい', 'もっと明るい', 'とても明るい'];

  const setThermo = (rise: number) => {
    const h = 18 + rise * 9;
    thermo.setAttribute('height', String(h));
    thermo.setAttribute('y', String(128 - h));
  };

  const paint = () => {
    const n = Number(slider.value);
    count.textContent = String(n);
    mirrorsG.textContent = '';
    beamsG.textContent = '';
    for (let i = 0; i < 3; i += 1) {
      const x = 92 + i * 44;
      const mirror = document.createElementNS(NS, 'rect');
      mirror.setAttribute('x', String(x));
      mirror.setAttribute('y', '124');
      mirror.setAttribute('width', '30');
      mirror.setAttribute('height', '8');
      mirror.setAttribute('rx', '2');
      mirror.setAttribute('fill', i < n ? '#bae6fd' : '#e2e8f0');
      mirror.setAttribute('stroke', i < n ? '#0284c7' : '#94a3b8');
      mirrorsG.append(mirror);
      if (i < n) {
        const beam = document.createElementNS(NS, 'path');
        beam.setAttribute('d', `M44 40 L${x + 15} 124 L226 66`);
        beam.setAttribute('stroke', '#facc15');
        beam.setAttribute('stroke-width', '4');
        beam.setAttribute('fill', 'none');
        beam.setAttribute('opacity', '0.8');
        beamsG.append(beam);
      }
    }
    target.setAttribute('fill', targetFills[n]);
    setThermo(0);
    result.textContent = '';
  };
  paint();
  slider.addEventListener('input', paint);

  card.querySelector('[data-az-blab-try="light"]')!.addEventListener('click', () => {
    const guess = checked(card, 'az-light-predict');
    if (!guess) {
      result.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const run = mirrorLight(Number(slider.value));
    setThermo(run.riseAfter3Min);
    result.textContent = `かがみ${run.mirrors}まい：3分後は ${20 + run.riseAfter3Min} ℃（${run.riseAfter3Min} ℃上がった）。`;
    if (!tried.has(run.mirrors)) {
      tried.add(run.mirrors);
      const row = document.createElement('tr');
      [`${run.mirrors}まい`, looks[run.mirrors], `${20 + run.riseAfter3Min} ℃`].forEach((text) => {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      });
      const body = table.tBodies[0];
      const rows = [...body.rows, row].sort((a, b) => parseInt(a.cells[0].textContent!) - parseInt(b.cells[0].textContent!));
      body.replaceChildren(...rows);
      table.hidden = false;
    }
    if (!done && tried.has(1) && tried.has(3)) {
      done = true;
      const verdict = guess === 'up' ? '予想どおり、もっと上がったね。' : '予想とちがって、もっと上がったね。';
      showTakeaway(card, 'light', ` ${verdict}（温度の数字は、教科書の記録の例をもとにした目安だよ）`, record('light'));
    } else if (!done) {
      result.textContent += ' 1まいと3まいの両方をためして、くらべよう。';
    }
  });
}

function initPendulum(root: HTMLElement, record: BaseLabDeps['record']): void {
  const card = root.querySelector<HTMLElement>('[data-az-blab-exp="pendulum"]');
  if (!card) return;
  const read = (name: string) => Number(card.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!.value);
  const setup = (): PendulumSetup => ({
    lengthCm: read('az-pendulum-length'),
    weightG: read('az-pendulum-weight'),
    angleDeg: read('az-pendulum-angle'),
  });
  const arm = card.querySelector<SVGGElement>('[data-az-pendulum-arm]')!;
  const string = card.querySelector<SVGLineElement>('[data-az-pendulum-string]')!;
  const bob = card.querySelector<SVGCircleElement>('[data-az-pendulum-bob]')!;
  const result = card.querySelector<HTMLElement>('[data-az-blab-result="pendulum"]')!;
  const checkedText = card.querySelector<HTMLElement>('[data-az-pendulum-checked]')!;
  const fairTests = new Map<string, boolean>();
  let prev: { setup: PendulumSetup; time: number } | null = null;
  let done = false;

  const paint = () => {
    const s = setup();
    const len = 30 + s.lengthCm * 1.2;
    string.setAttribute('y2', String(14 + len));
    bob.setAttribute('cy', String(14 + len + 4 + s.weightG / 5));
    bob.setAttribute('r', String(6 + s.weightG / 5));
    arm.style.setProperty('--az-swing', `${s.angleDeg}deg`);
    arm.classList.remove('az-blab-swinging');
  };
  paint();
  card.querySelectorAll('select').forEach((el) => el.addEventListener('change', paint));

  card.querySelector('[data-az-blab-try="pendulum"]')!.addEventListener('click', () => {
    const guess = checked(card, 'az-pendulum-predict');
    if (!guess) {
      result.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const s = setup();
    const time = pendulumTenSwings(s);
    if (!reducedMotion()) {
      arm.style.setProperty('--az-period', `${time / 10}s`);
      arm.classList.remove('az-blab-swinging');
      void arm.getBoundingClientRect();
      arm.classList.add('az-blab-swinging');
    }
    let message = `10往復 ${time.toFixed(1)} 秒（1往復 約 ${(time / 10).toFixed(1)} 秒）。`;
    if (prev) {
      const changed = changedPendulumConditions(prev.setup, s);
      const differs = Math.abs(prev.time - time) >= 0.1;
      if (changed.length === 0) {
        message += ' 前と同じ条件だね。どれか1つだけ変えてみよう。';
      } else if (changed.length === 1) {
        fairTests.set(changed[0], differs);
        message += ` 前とくらべて変えたのは「${changed[0]}」だけ。時間は${differs ? '変わった' : 'ほとんど変わらなかった'}ね。`;
      } else {
        message += ` 前とくらべて「${changed.join('」と「')}」の${changed.length}つを変えたので、どれが時間を変えたのか決められないよ。1つだけ変えよう。`;
      }
    } else {
      message += ' 次は、条件を1つだけ変えてはかろう。';
    }
    prev = { setup: s, time };
    result.textContent = message;
    const labels = ['長さ', '重さ', 'ふれはば'];
    checkedText.textContent = `1つだけ変えてくらべた条件：${labels.map((l) => `${l}${fairTests.has(l) ? '✅' : '⬜'}`).join('　')}`;
    if (!done && labels.every((l) => fairTests.has(l))) {
      done = true;
      const verdict = guess === '長さ' ? '予想どおり！' : '予想とちがったね。記録が教えてくれたよ。';
      showTakeaway(card, 'pendulum', ` ${verdict}`, record('pendulum'));
    }
  });
}

export function initBaseLab(deps: BaseLabDeps): void {
  const root = document.querySelector<HTMLElement>('[data-az-base-lab]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  const info = deps.getLevel();
  const unlocked = new Set(unlockedExperiments(info.level));
  root.querySelector('[data-az-blab-level]')!.textContent = `${info.icon} Lv.${info.level}：${info.name}`;
  root.querySelector('[data-az-blab-unlock-note]')!.textContent = info.level >= 3
    ? '3つの実験であそべるよ。予想してから、ためしてみよう！'
    : `いまは「じしゃく」だけためせるよ。あと ${info.xpToLab} XPで基地が「ひらめき研究ラボ」になると、全部の実験がひらくよ。`;

  for (const exp of BASE_LAB_EXPERIMENTS) {
    const card = root.querySelector<HTMLElement>(`[data-az-blab-exp="${exp.id}"]`);
    if (!card) continue;
    if (unlocked.has(exp.id)) continue;
    card.classList.add('az-blab-locked');
    card.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select')
      .forEach((el) => { el.disabled = true; });
    const lock = document.createElement('p');
    lock.className = 'az-blab-lock';
    lock.textContent = `🔒 Lv.${exp.minLevel}「ひらめき研究ラボ」でひらくよ`;
    card.prepend(lock);
  }
  root.querySelectorAll<HTMLElement>('[data-az-blab-teaser]').forEach((li) => {
    if (info.level >= Number(li.dataset.azBlabTeaser)) li.prepend('🔓 もうすぐ実験室にならぶよ！ ');
  });

  const close = root.querySelector<HTMLButtonElement>('[data-az-blab-close]');
  if (close && window.opener) {
    close.hidden = false;
    close.addEventListener('click', () => window.close());
  }

  initMagnet(root, deps.record);
  initLight(root, deps.record);
  initPendulum(root, deps.record);
}
