// ABOUTME: Panel controls for the base lab's moon model (Lv.4) and electromagnet (Lv.5) stations.
// ABOUTME: Each follows 予想 → ためす → わかったこと and tells the lab when its goal is met.
import {
  LIFT_SECONDS,
  MOON_LOOK_WORDS,
  MOON_SPOTS,
  clipsLifted,
  electroFeedback,
  electroPole,
  liftAt,
  litDiscPath,
  moonPlace,
  moonView,
  type ElectroCondition,
  type ElectroSetup,
  type MoonLook,
} from './ai-zemi-base-lab-logic';
import type { LabSceneState } from './ai-zemi-base-lab-scene';

export interface StationKit {
  pane: HTMLElement;
  state: LabSceneState;
  draw: () => void;
  stopAnim: () => void;
  animate: (step: (dt: number) => boolean, settle: () => void, finish: () => void, abort?: () => void) => void;
  /** Records the goal and shows わかったこと with the given closing words. */
  finish: (extra: string) => void;
}

const SVG = 'http://www.w3.org/2000/svg';

function discPicture(spot: number): SVGSVGElement {
  const view = moonView(spot);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-11 -11 22 22');
  svg.setAttribute('class', 'az-blab-disc');
  svg.setAttribute('aria-hidden', 'true');
  const dark = document.createElementNS(SVG, 'circle');
  dark.setAttribute('r', '10');
  dark.setAttribute('class', 'az-blab-disc-dark');
  const lit = document.createElementNS(SVG, 'path');
  lit.setAttribute('d', litDiscPath(view, 10));
  lit.setAttribute('class', 'az-blab-disc-lit');
  svg.append(dark, lit);
  return svg;
}

function addRow(table: HTMLTableElement, cells: Array<string | Node>): void {
  const row = document.createElement('tr');
  for (const content of cells) {
    const cell = document.createElement('td');
    cell.append(content);
    row.append(cell);
  }
  table.tBodies[0].append(row);
  table.hidden = false;
}

export function initMoonStation(kit: StationKit, showView: () => void): { moveTo: (spot: number) => void } {
  const { pane, state } = kit;
  const find = <T extends HTMLElement>(selector: string) => pane.querySelector<T>(selector)!;
  const place = find('[data-az-moon-place]');
  const result = find('[data-az-blab-result="moon"]');
  const tried = find('[data-az-moon-tried]');
  const table = find<HTMLTableElement>('[data-az-moon-table]');
  const outside = find<HTMLButtonElement>('[data-az-moon-outside]');
  const why = find('[data-az-moon-why]');
  const whyResult = find('[data-az-moon-why-result]');
  const guesses = [...pane.querySelectorAll<HTMLInputElement>('input[name="az-moon-predict"]')];
  const seenSpots = new Set<number>();
  const seenLooks = new Set<MoonLook>();
  const goals: MoonLook[] = ['thin', 'half', 'full'];
  let looksSinceMiss = 1;
  let done = false;

  const paint = () => {
    place.textContent = `いまのボールの場所：${moonPlace(state.moon.spot)}`;
    outside.hidden = !state.moon.fromEye;
  };
  const setView = (fromEye: boolean) => {
    state.moon.fromEye = fromEye;
    paint();
    showView();
  };

  function moveTo(spot: number): void {
    state.moon.spot = (spot + MOON_SPOTS) % MOON_SPOTS;
    result.textContent = '';
    guesses.forEach((el) => { el.checked = false; });
    setView(false);
  }
  pane.querySelectorAll<HTMLButtonElement>('[data-az-moon-move]').forEach((btn) => {
    btn.addEventListener('click', () => moveTo(state.moon.spot + Number(btn.dataset.azMoonMove)));
  });
  outside.addEventListener('click', () => setView(false));

  find('[data-az-blab-try="moon"]').addEventListener('click', () => {
    const guess = guesses.find((el) => el.checked)?.value;
    if (!guess) {
      result.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const { spot } = state.moon;
    const view = moonView(spot);
    setView(true);
    looksSinceMiss += 1;
    const side = view.litSide === 'right' ? '右側が明るいよ。' : view.litSide === 'left' ? '左側が明るいよ。' : '';
    result.textContent = `目のところから見ると、明るい部分は「${MOON_LOOK_WORDS[view.look]}」。${side}${guess === view.look ? '予想どおり！' : '予想とちがったね。外から見て、わけを考えよう。'}`;
    if (!seenSpots.has(spot)) {
      seenSpots.add(spot);
      addRow(table, [moonPlace(spot), discPicture(spot), MOON_LOOK_WORDS[view.look]]);
    }
    seenLooks.add(view.look);
    const labels: Record<string, string> = { thin: '細い形', half: '半分の形', full: '満月の形' };
    tried.textContent = `見つけた形：${goals.map((g) => `${labels[g]}${seenLooks.has(g) ? '✅' : '⬜'}`).join('　')}`;
    if (goals.every((g) => seenLooks.has(g))) why.hidden = false;
  });

  pane.querySelectorAll<HTMLButtonElement>('[data-az-moon-why-answer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (done) return;
      if (looksSinceMiss === 0) {
        whyResult.textContent = '答える前に、もう一度②でボールを見てみよう。';
        return;
      }
      if (btn.dataset.azMoonWhyAnswer === 'unlit') {
        done = true;
        whyResult.textContent = 'せいかい！ ボールのライト側の半分は、どの場所でも明るいままだったね。';
        kit.finish(' 地球の影が月にかかるのは「月食」という特別なときで、ふだんの満ち欠けとはちがうよ。');
        return;
      }
      looksSinceMiss = 0;
      whyResult.textContent = btn.dataset.azMoonWhyAnswer === 'shadow'
        ? '頭の影は、ボールにかかっていないよ。外から見て、ライトの光がボールのどちら側に当たっているか、たしかめよう。'
        : 'ボールはずっと丸いままだよ。外から見て、ライトの光がボールのどちら側に当たっているか、たしかめよう。';
    });
  });

  paint();
  return { moveTo };
}

export function initElectroStation(kit: StationKit): void {
  const { pane, state } = kit;
  const find = <T extends HTMLElement>(selector: string) => pane.querySelector<T>(selector)!;
  const result = find('[data-az-blab-result="electro"]');
  const live = find('[data-az-electro-live]');
  const checkedText = find('[data-az-electro-checked]');
  const table = find<HTMLTableElement>('[data-az-electro-table]');
  const tryButton = find<HTMLButtonElement>('[data-az-blab-try="electro"]');
  const conditions: ElectroCondition[] = ['まき数', '電流', '電池の向き'];
  const fairTests = new Set<ElectroCondition>();
  const recorded = new Set<string>();
  let prev: ElectroSetup | null = null;
  let done = false;

  const pick = (name: string) => find<HTMLInputElement>(`input[name="${name}"]:checked`).value;
  const setup = (): ElectroSetup => ({
    turns: Number(pick('az-electro-turns')) as ElectroSetup['turns'],
    amps: Number(pick('az-electro-amps')) as ElectroSetup['amps'],
    reversed: pick('az-electro-battery') === 'reversed',
  });
  const switchOff = () => { state.electro = { setup: setup(), on: false, down: 0, clips: 0 }; };
  switchOff();

  // Changing a condition always happens with the switch off, as in the real experiment.
  pane.querySelectorAll<HTMLInputElement>('[data-az-electro-setup] input').forEach((el) => el.addEventListener('change', () => {
    kit.stopAnim();
    switchOff();
    live.textContent = '';
    result.textContent = '';
    kit.draw();
  }));

  const setRunning = (on: boolean) => {
    if (state.unlocked.has('electro')) tryButton.disabled = on;
  };

  tryButton.addEventListener('click', () => {
    const guess = pane.querySelector<HTMLInputElement>('input[name="az-electro-predict"]:checked')?.value;
    if (!guess) {
      result.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const s = setup();
    const record = clipsLifted(s);
    switchOff();
    result.textContent = '';
    setRunning(true);
    let time = 0;
    const said = (count: number) => record.slice(0, count).map((n, i) => `${i + 1}回目 ${n}個`).join('　');
    kit.animate(
      (dt) => {
        time += dt;
        const run = Math.min(2, Math.floor(time / LIFT_SECONDS));
        const lift = liftAt(time - run * LIFT_SECONDS);
        state.electro = { setup: s, on: lift.on, down: lift.down, clips: lift.holding ? record[run] : 0 };
        live.textContent = said(Math.min(3, Math.floor((time + 0.5) / LIFT_SECONDS)));
        return time < LIFT_SECONDS * 3;
      },
      () => {},
      () => {
        setRunning(false);
        state.electro = { setup: s, on: true, down: 0, clips: record[2] };
        kit.draw();
        live.textContent = said(3);
        const feedback = electroFeedback(prev, s);
        prev = s;
        if (feedback.fairTest) fairTests.add(feedback.fairTest);
        const key = JSON.stringify(s);
        if (!recorded.has(key)) {
          recorded.add(key);
          addRow(table, [`${s.turns}回`, `${s.amps} A`, s.reversed ? '逆' : 'はじめ', `${record.join('、')}個`, `${electroPole(s)}極`]);
        }
        checkedText.textContent = `1つだけ変えてくらべた条件：${conditions.map((c) => `${c}${fairTests.has(c) ? '✅' : '⬜'}`).join('　')}`;
        result.textContent = feedback.message;
        if (!done && conditions.every((c) => fairTests.has(c))) {
          done = true;
          kit.finish(guess === 'both' ? ' 予想どおり！' : ' 予想とちがったね。記録が教えてくれたよ。');
        }
      },
      () => {
        setRunning(false);
        switchOff();
        live.textContent = 'とちゅうでやめたよ。もう一度ためそう。';
      },
    );
  });
}
