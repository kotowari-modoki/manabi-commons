// ABOUTME: Runs the 3D base lab page: camera, taps, level locks, and the magnet, mirror and pendulum experiments.
// ABOUTME: Records one play mission per experiment; the moon and electromagnet panels live in ai-zemi-base-lab-stations.ts.
import {
  BASE_LAB_EXPERIMENTS,
  LIGHT_RIG,
  MIRROR_STEPS,
  MOON_LOOK_WORDS,
  guessMystery,
  magnetMeeting,
  magnetsAtGap,
  magnetsAtRest,
  mirrorLight,
  moonPlace,
  moonView,
  pendulumFeedback,
  pendulumTenSwings,
  pickNearest,
  probeMystery,
  settleMagnets,
  startMystery,
  startSwing,
  stepMagnets,
  stepSwing,
  traceMirror,
  unlockedExperiments,
  type ExperimentId,
  type PendulumSetup,
  type Pole,
} from './ai-zemi-base-lab-logic';
import {
  OVERVIEW_CAMERA,
  buildLabMesh,
  buildLabParts,
  moonEyeCamera,
  screenAnchors,
  stationCamera,
  type LabSceneState,
  type StationId,
} from './ai-zemi-base-lab-scene';
import { initElectroStation, initMoonStation, type StationKit } from './ai-zemi-base-lab-stations';
import { BASE_STAGES, type ThemeId } from './ai-zemi-core';
import { paintScene } from './ai-zemi-paint';
import { createGLScene, type GLScene, type SceneCamera } from './ai-zemi-webgl';

export interface BaseLabDeps {
  getLevel: () => {
    level: number;
    name: string;
    icon: string;
    totalXp: number;
    theme: ThemeId;
    placedItems: string[];
  };
  record: (experiment: ExperimentId) => boolean;
}

const HINTS: Record<StationId | 'overview', string> = {
  overview: 'ドラッグで回す・ホイールやピンチで近づく・実験台をタップして入ろう',
  magnet: 'じしゃくをタップすると、向きが入れかわるよ',
  light: 'かがみをタップすると、少しずつ回るよ',
  pendulum: 'パネルで条件を1つ変えて、10往復をはかろう',
  moon: '青い点をタップすると、ボールがそこへ動くよ',
  electro: 'パネルで条件を1つ変えて、クリップを持ち上げよう',
};

const ZOOM = { min: 2.2, max: 18 };

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function checked(root: HTMLElement, name: string): string | null {
  return root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? null;
}

function showTakeaway(pane: HTMLElement, id: ExperimentId, extra: string, saved: boolean): void {
  const exp = BASE_LAB_EXPERIMENTS.find((e) => e.id === id)!;
  const box = pane.querySelector<HTMLElement>(`[data-az-blab-takeaway="${id}"]`)!;
  box.textContent = '';
  const title = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = '③ わかったこと';
  title.append(strong);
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

function unlockNote(level: number, totalXp: number): string {
  const open = unlockedExperiments(level).length;
  const next = BASE_LAB_EXPERIMENTS.find((exp) => exp.minLevel > level);
  if (!next) return `${open}つの実験台ぜんぶであそべるよ。予想してから、ためしてみよう！`;
  const stage = BASE_STAGES[next.minLevel - 1];
  const titles = BASE_LAB_EXPERIMENTS.filter((exp) => exp.minLevel === next.minLevel).map((exp) => `「${exp.title}」`).join('と');
  return `いまは${open}つの実験台であそべるよ。あと ${Math.max(0, stage.minXp - totalXp)} XPで基地が「${stage.name}」になると、${titles}もひらくよ。`;
}

const otherPole = (p: Pole): Pole => (p === 'N' ? 'S' : 'N');

/** Starts the lab and returns a function that re-reads the saved base level, for when XP changes while the lab is open. */
export function initBaseLab(deps: BaseLabDeps): () => void {
  const root = document.querySelector<HTMLElement>('[data-az-base-lab]');
  if (!root || root.dataset.azBound === 'true') return () => {};
  root.dataset.azBound = 'true';

  const sceneBase = (from: ReturnType<BaseLabDeps['getLevel']>): LabSceneState['base'] => ({
    theme: from.theme,
    level: Math.min(5, Math.max(1, from.level)) as 1 | 2 | 3 | 4 | 5,
    placedItems: from.placedItems,
  });
  const info = deps.getLevel();

  const close = root.querySelector<HTMLButtonElement>('[data-az-blab-close]');
  if (close && window.opener) {
    close.hidden = false;
    close.addEventListener('click', () => window.close());
  }

  const state: LabSceneState = {
    base: sceneBase(info),
    unlocked: new Set<StationId>(unlockedExperiments(info.level)),
    focus: null,
    magnet: { mode: 'pair', leftFacing: 'N', rightFacing: 'N', probe: null, pair: magnetsAtGap(1.0) },
    light: { steps: LIGHT_RIG.mirrors.map((m) => m.startStep), rise: 0 },
    pendulum: { setup: { lengthCm: 25, weightG: 10, angleDeg: 10 }, angle: (10 * Math.PI) / 180, swings: 0, ghost: false },
    moon: { spot: 1, fromEye: false },
    electro: { setup: { turns: 50, amps: 0.2, reversed: false }, on: false, down: 0, clips: 0 },
  };

  // ---- view: WebGL when possible, otherwise a still 2D painting of the same scene ----
  const view = root.querySelector<HTMLElement>('[data-az-blab-view]')!;
  let canvas = root.querySelector<HTMLCanvasElement>('[data-az-blab-canvas]')!;
  let camera: SceneCamera = { ...OVERVIEW_CAMERA };
  let scene: GLScene | null = null;
  let still = false;

  const useStill = () => {
    scene = null;
    still = true;
    // A canvas that held a WebGL context cannot switch to 2D, so paint on a fresh one.
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      handleTap(e.clientX - rect.left, e.clientY - rect.top);
    });
    root.querySelector<HTMLElement>('[data-az-blab-still]')!.hidden = false;
    view.classList.add('az-blab-view-still');
    draw();
  };

  scene = createGLScene(canvas, camera.yaw, camera.pitch, camera.dist, () => useStill(), {
    target: camera.target,
    zoom: ZOOM,
    pitchRange: [0.12, 1.25],
    onTap: (x, y) => handleTap(x, y),
    onCamera: (c) => { camera = c; },
  });

  function describe(): string {
    if (state.focus === 'magnet') {
      const m = state.magnet;
      return m.mode === 'pair'
        ? `じしゃくの実験台。左のじしゃくは${m.leftFacing}極、右のじしゃくは${m.rightFacing}極を向かい合わせている。`
        : `じしゃくの実験台。${m.probe ?? 'N'}極を、テープでかくしたはしに近づけている。`;
    }
    if (state.focus === 'light') return `かがみの実験台。的に重なった光は${litCount()}つ。`;
    if (state.focus === 'pendulum') {
      const s = state.pendulum.setup;
      return `ふりこの実験台。長さ${s.lengthCm} cm、重さ${s.weightG} g、ふれはば${s.angleDeg}度。`;
    }
    if (state.focus === 'moon') {
      return state.moon.fromEye
        ? `目のところから見たボール。明るい部分は、${MOON_LOOK_WORDS[moonView(state.moon.spot).look]}。`
        : `月の見え方の実験台。ボールは${moonPlace(state.moon.spot)}にあり、ライト側の半分が明るい。`;
    }
    if (state.focus === 'electro') {
      const { setup: e, clips } = state.electro;
      return `電磁石の実験台。まき数${e.turns}回、電流${e.amps} A。クリップが${clips}個ついている。`;
    }
    return `3Dの研究ラボ。真ん中にLv.${state.base.level}の基地、まわりに実験台がある。`;
  }

  let drawnKey = '';
  function draw(): void {
    canvas.setAttribute('aria-label', describe());
    if (scene) {
      const parts = buildLabParts(state);
      if (parts.key !== drawnKey) {
        const { mesh, bg } = parts.still();
        scene.setMesh(mesh, bg, false);
        drawnKey = parts.key;
      }
      scene.setMoving(parts.moving());
      scene.renderOnce();
    } else if (still) {
      const { mesh, bg } = buildLabMesh(state);
      paintScene(canvas, mesh, bg, camera);
    }
  }

  // ---- camera ----
  let cameraAnim = 0;
  function moveCamera(next: SceneCamera): void {
    cancelAnimationFrame(cameraAnim);
    const from = scene ? scene.getCamera() : camera;
    // Moving in or out of someone's eyes is a cut, not a flight through their head.
    if (!scene || reducedMotion() || from.fixed || next.fixed) {
      camera = next;
      scene?.setCamera(next);
      draw();
      return;
    }
    // Turn the short way round.
    let dy = next.yaw - from.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 550);
      const e = k * k * (3 - 2 * k);
      const mix = (a: number, b: number) => a + (b - a) * e;
      camera = {
        yaw: from.yaw + dy * e,
        pitch: mix(from.pitch, next.pitch),
        dist: mix(from.dist, next.dist),
        target: [mix(from.target[0], next.target[0]), mix(from.target[1], next.target[1]), mix(from.target[2], next.target[2])],
      };
      scene?.setCamera(camera);
      if (k < 1) cameraAnim = requestAnimationFrame(step);
    };
    cameraAnim = requestAnimationFrame(step);
  }

  function nudgeCamera(kind: string): void {
    if (kind === 'home') return leave();
    const c = scene ? scene.getCamera() : camera;
    const next: SceneCamera = { ...c };
    if (kind === 'left') next.yaw -= 0.35;
    if (kind === 'right') next.yaw += 0.35;
    if (kind === 'in') next.dist = Math.max(ZOOM.min, c.dist * 0.8);
    if (kind === 'out') next.dist = Math.min(ZOOM.max, c.dist * 1.25);
    camera = next;
    if (scene) scene.setCamera(next);
    else draw();
  }
  root.querySelectorAll<HTMLButtonElement>('[data-az-blab-cam]').forEach((btn) => {
    btn.addEventListener('click', () => nudgeCamera(btn.dataset.azBlabCam!));
  });

  // ---- panes and stations ----
  const panes = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>('[data-az-blab-pane]').forEach((p) => panes.set(p.dataset.azBlabPane!, p));
  const hint = root.querySelector<HTMLElement>('[data-az-blab-hint]')!;

  function showPane(id: StationId | 'overview', moveFocus: boolean): void {
    panes.forEach((pane, key) => { pane.hidden = key !== id; });
    hint.textContent = HINTS[id];
    view.classList.toggle('az-blab-view-pinned', id === 'moon' || id === 'electro');
    if (moveFocus) panes.get(id)?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: false });
  }

  function panelCovers(): boolean {
    return view.parentElement!.clientWidth >= 900;
  }

  function enter(id: StationId, moveFocus = false): void {
    stopAnim();
    state.focus = id;
    state.moon.fromEye = false;
    showPane(id, moveFocus);
    // With the view pinned above the panel, start from the top so the heading is not hidden behind it.
    if (view.classList.contains('az-blab-view-pinned') && !panelCovers()) view.parentElement!.scrollIntoView?.({ block: 'start' });
    faceStation(id);
    draw();
  }

  function faceStation(id: StationId): void {
    const fromEye = id === 'moon' && state.moon.fromEye;
    hint.textContent = fromEye ? '目のところから見ているよ。「外から見る」でもどれるよ' : HINTS[id];
    root!.querySelectorAll<HTMLButtonElement>('[data-az-blab-cam]:not([data-az-blab-cam="home"])').forEach((btn) => { btn.disabled = fromEye; });
    moveCamera(fromEye
      ? moonEyeCamera(state.moon.spot, panelCovers() ? 0.24 : 0)
      : stationCamera(id, panelCovers() ? 1.0 : 0, view.clientWidth < view.clientHeight));
  }

  function leave(moveFocus = false): void {
    stopAnim();
    state.focus = null;
    state.moon.fromEye = false;
    root!.querySelectorAll<HTMLButtonElement>('[data-az-blab-cam]').forEach((btn) => { btn.disabled = false; });
    showPane('overview', moveFocus);
    moveCamera({ ...OVERVIEW_CAMERA, target: [...OVERVIEW_CAMERA.target] as SceneCamera['target'] });
    draw();
  }

  root.querySelectorAll<HTMLButtonElement>('[data-az-blab-enter]').forEach((btn) => {
    const id = btn.dataset.azBlabEnter as StationId;
    btn.addEventListener('click', () => enter(id, true));
  });
  root.querySelectorAll<HTMLButtonElement>('[data-az-blab-leave]').forEach((btn) => {
    btn.addEventListener('click', () => leave(true));
  });

  function handleTap(x: number, y: number): void {
    const anchors = screenAnchors(state, scene ? scene.getCamera() : camera, canvas.clientWidth, canvas.clientHeight);
    const hit = pickNearest(anchors, x, y, state.focus ? 70 : 90);
    if (!hit) return;
    if (hit.startsWith('station-')) enter(hit.slice(8) as StationId);
    else if (hit === 'magnet-left' || hit === 'magnet-right') {
      if (state.unlocked.has('magnet') && state.magnet.mode === 'pair') flipMagnet(hit === 'magnet-left' ? 'left' : 'right');
    } else if (hit.startsWith('mirror-')) {
      if (state.unlocked.has('light')) turnMirror(Number(hit.slice(7)));
    } else if (hit.startsWith('moon-spot-')) {
      if (state.unlocked.has('moon')) moonStation.moveTo(Number(hit.slice(10)));
    }
  }

  // ---- shared animation loop for the simulations (user-started only) ----
  let anim = 0;
  let onAbort: (() => void) | null = null;
  // Cancels a running simulation without counting it as a finished trial.
  function stopAnim(): void {
    cancelAnimationFrame(anim);
    anim = 0;
    const abort = onAbort;
    onAbort = null;
    abort?.();
  }
  // Runs step(dt) each frame until it returns false. Without motion, settle() jumps straight to the end.
  function animate(step: (dt: number) => boolean, settle: () => void, finish: () => void, abort?: () => void): void {
    stopAnim();
    if (!scene || reducedMotion()) {
      settle();
      draw();
      finish();
      return;
    }
    let last = performance.now();
    onAbort = abort ?? null;
    const tick = (now: number) => {
      const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
      last = now;
      const more = step(dt);
      draw();
      if (more) {
        anim = requestAnimationFrame(tick);
        return;
      }
      anim = 0;
      onAbort = null;
      finish();
    };
    anim = requestAnimationFrame(tick);
  }

  // ---- what the base level opens ----
  function setLocked(exp: (typeof BASE_LAB_EXPERIMENTS)[number], locked: boolean): void {
    const pane = panes.get(exp.id)!;
    if (pane.classList.contains('az-blab-locked') === locked) return;
    if (locked && state.focus === exp.id) stopAnim();
    pane.classList.toggle('az-blab-locked', locked);
    pane.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button:not([data-az-blab-leave]), input')
      .forEach((el) => { el.disabled = locked; });
    if (!locked) {
      pane.querySelector('.az-blab-lock')?.remove();
      return;
    }
    const lock = document.createElement('p');
    lock.className = 'az-blab-lock';
    lock.textContent = `🔒 基地がLv.${exp.minLevel}「${BASE_STAGES[exp.minLevel - 1].name}」になるとひらくよ`;
    pane.querySelector('h2')!.after(lock);
  }

  function applyLevel(now: ReturnType<BaseLabDeps['getLevel']>): void {
    state.base = sceneBase(now);
    state.unlocked = new Set<StationId>(unlockedExperiments(now.level));
    root!.querySelector('[data-az-blab-level]')!.textContent = `${now.icon} Lv.${now.level}：${now.name}`;
    root!.querySelector('[data-az-blab-unlock-note]')!.textContent = unlockNote(now.level, now.totalXp);
    for (const exp of BASE_LAB_EXPERIMENTS) setLocked(exp, !state.unlocked.has(exp.id));
    root!.querySelectorAll<HTMLButtonElement>('[data-az-blab-enter]').forEach((btn) => {
      const id = btn.dataset.azBlabEnter as StationId;
      const open = state.unlocked.has(id);
      btn.classList.toggle('az-blab-station-locked', !open);
      btn.querySelector('[data-az-blab-mark]')?.remove();
      if (open) return;
      const mark = document.createElement('span');
      mark.dataset.azBlabMark = '';
      mark.textContent = ` 🔒 Lv.${BASE_LAB_EXPERIMENTS.find((exp) => exp.id === id)!.minLevel}`;
      btn.append(mark);
    });
  }
  applyLevel(info);

  function refresh(): void {
    applyLevel(deps.getLevel());
    draw();
  }
  // Finishing an experiment earns XP, which can raise the base level on the spot.
  function record(id: ExperimentId): boolean {
    const saved = deps.record(id);
    refresh();
    return saved;
  }

  // ---- magnets ----
  const magnetPane = panes.get('magnet')!;
  const magnetResult = magnetPane.querySelector<HTMLElement>('[data-az-blab-result="magnet"]')!;
  const facingText = magnetPane.querySelector<HTMLElement>('[data-az-magnet-facing]')!;
  const triedText = magnetPane.querySelector<HTMLElement>('[data-az-magnet-tried]')!;
  const mysteryBox = magnetPane.querySelector<HTMLElement>('[data-az-magnet-mystery]')!;
  const probeResult = magnetPane.querySelector<HTMLElement>('[data-az-mystery-probe-result]')!;
  const mysteryResult = magnetPane.querySelector<HTMLElement>('[data-az-mystery-result]')!;
  const triedPairs = new Set<string>();
  let mystery = startMystery();
  let magnetDone = false;

  const paintFacing = () => {
    const m = state.magnet;
    facingText.textContent = m.mode === 'pair'
      ? `いま向かい合っているのは：左のじしゃくの${m.leftFacing}極 と 右のじしゃくの${m.rightFacing}極`
      : 'いまは、テープでかくしたじしゃくを調べているよ。';
  };
  paintFacing();

  function flipMagnet(side: 'left' | 'right'): void {
    stopAnim();
    const m = state.magnet;
    m.mode = 'pair';
    if (side === 'left') m.leftFacing = otherPole(m.leftFacing);
    else m.rightFacing = otherPole(m.rightFacing);
    m.pair = magnetsAtGap(1.0);
    magnetResult.textContent = '';
    paintFacing();
    draw();
  }
  magnetPane.querySelectorAll<HTMLButtonElement>('[data-az-magnet-flip]').forEach((btn) => {
    btn.addEventListener('click', () => flipMagnet(btn.dataset.azMagnetFlip as 'left' | 'right'));
  });

  function slideMagnets(meeting: 'attract' | 'repel', finish: () => void): void {
    state.magnet.pair = magnetsAtGap(0.3);
    animate(
      (dt) => {
        state.magnet.pair = stepMagnets(state.magnet.pair, meeting, dt);
        return !magnetsAtRest(state.magnet.pair, meeting);
      },
      () => { state.magnet.pair = settleMagnets(state.magnet.pair, meeting); },
      finish,
    );
  }

  magnetPane.querySelector('[data-az-blab-try="magnet"]')!.addEventListener('click', () => {
    const guess = checked(magnetPane, 'az-magnet-predict');
    if (!guess) {
      magnetResult.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const m = state.magnet;
    m.mode = 'pair';
    paintFacing();
    const { leftFacing, rightFacing } = m;
    const outcome = magnetMeeting(leftFacing, rightFacing);
    magnetResult.textContent = '近づけて、手をはなしたよ…';
    slideMagnets(outcome, () => {
      triedPairs.add([leftFacing, rightFacing].sort().join(''));
      const verb = outcome === 'attract' ? '引き合って、くっついた' : 'しりぞけ合って、はなれた';
      magnetResult.textContent = `${leftFacing}極と${rightFacing}極を向かい合わせたら、${verb}！ ${guess === outcome ? '予想どおり！' : '予想とちがったね。なぜかな？'}`;
      triedText.textContent = `ためした組み合わせ：${[...triedPairs].map((t) => `${t[0]}と${t[1]}`).join('、')}（NとN・NとS・SとSの3つをためそう）`;
      if (triedPairs.size === 3 && mysteryBox.hidden) {
        mysteryBox.hidden = false;
        triedText.textContent += ' 3つともためせたね！ 下の「ひみつのはし」にちょうせんしよう。';
      }
    });
  });

  magnetPane.querySelectorAll<HTMLButtonElement>('[data-az-mystery-probe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const probe = btn.dataset.azMysteryProbe as Pole;
      const result = probeMystery(mystery, probe);
      const m = state.magnet;
      m.mode = 'mystery';
      m.probe = probe;
      paintFacing();
      probeResult.textContent = `${probe}極を近づけて、手をはなしたよ…`;
      slideMagnets(result.outcome, () => {
        // The probe counts only once the child has seen how the magnets moved.
        mystery = result.state;
        probeResult.textContent = `${probe}極を近づけたら、${result.outcome === 'attract' ? '引き合った' : 'しりぞけ合った'}よ。`;
      });
    });
  });

  magnetPane.querySelectorAll<HTMLButtonElement>('[data-az-mystery-guess]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { state: next, verdict } = guessMystery(mystery, btn.dataset.azMysteryGuess as Pole);
      const hidden = mystery.hidden;
      mystery = next;
      if (verdict === 'need-probe') {
        mysteryResult.textContent = 'まずN極かS極を近づけて、動きを見てみよう。';
      } else if (verdict === 'wrong') {
        stopAnim();
        state.magnet.pair = magnetsAtGap(1.0);
        probeResult.textContent = '';
        mysteryResult.textContent = 'ざんねん。しりぞけ合うのは同じ極どうしだったね。テープをはりかえたから、もう一度近づけて調べよう。';
        draw();
      } else if (verdict === 'correct') {
        mysteryResult.textContent = `せいかい！ かくれたはしは${hidden}極だったよ。`;
        if (!magnetDone) {
          magnetDone = true;
          showTakeaway(magnetPane, 'magnet', ' しりぞけ合う動きを見れば、かくれた極も見分けられる。', record('magnet'));
        }
      }
    });
  });

  // ---- mirror light ----
  const lightPane = panes.get('light')!;
  const lightStatus = lightPane.querySelector<HTMLElement>('[data-az-light-status]')!;
  const lightResult = lightPane.querySelector<HTMLElement>('[data-az-blab-result="light"]')!;
  const lightTable = lightPane.querySelector<HTMLTableElement>('[data-az-light-table]')!;
  const lightTried = new Set<number>();
  const looks = ['暗い（光が当たっていない）', '明るい', 'もっと明るい', 'とても明るい'];
  let lightDone = false;

  function litCount(): number {
    return state.light.steps.filter((step, i) => traceMirror(i, step).hit).length;
  }
  const paintLight = () => {
    const marks = state.light.steps.map((step, i) => `かがみ${i + 1} ${traceMirror(i, step).hit ? '🎯' : '…'}`).join('　');
    lightStatus.textContent = `的に重なった光：${litCount()}つ（${marks}）`;
  };
  paintLight();

  function turnMirror(i: number): void {
    stopAnim();
    state.light.steps[i] = (state.light.steps[i] + 1) % MIRROR_STEPS;
    state.light.rise = 0;
    lightResult.textContent = '';
    paintLight();
    draw();
  }
  lightPane.querySelectorAll<HTMLButtonElement>('[data-az-light-turn]').forEach((btn) => {
    btn.addEventListener('click', () => turnMirror(Number(btn.dataset.azLightTurn)));
  });

  lightPane.querySelector('[data-az-blab-try="light"]')!.addEventListener('click', () => {
    const guess = checked(lightPane, 'az-light-predict');
    if (!guess) {
      lightResult.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const run = mirrorLight(litCount());
    let elapsed = 0;
    state.light.rise = 0;
    animate(
      (dt) => {
        elapsed += dt;
        const k = Math.min(1, elapsed / 2.4);
        state.light.rise = run.riseAfter3Min * k;
        lightResult.textContent = `まっているよ… ${Math.min(3, Math.floor(k * 3 + 1e-9))}分`;
        return k < 1;
      },
      () => { state.light.rise = run.riseAfter3Min; },
      () => {
        state.light.rise = run.riseAfter3Min;
        let text = `重ねた光${run.mirrors}つ：3分後は ${20 + run.riseAfter3Min} ℃（${run.riseAfter3Min} ℃上がった）。`;
        if (run.mirrors === 0) text += ' 光が的に当たっていないね。かがみを回してみよう。';
        if (!lightTried.has(run.mirrors)) {
          lightTried.add(run.mirrors);
          const row = document.createElement('tr');
          [`${run.mirrors}つ`, looks[run.mirrors], `${20 + run.riseAfter3Min} ℃`].forEach((t) => {
            const cell = document.createElement('td');
            cell.textContent = t;
            row.append(cell);
          });
          const body = lightTable.tBodies[0];
          const rows = [...body.rows, row].sort((a, b) => parseInt(a.cells[0].textContent!) - parseInt(b.cells[0].textContent!));
          body.replaceChildren(...rows);
          lightTable.hidden = false;
        }
        if (!lightDone && lightTried.has(1) && lightTried.has(3)) {
          lightDone = true;
          const verdict = guess === 'up' ? '予想どおり、もっと上がったね。' : '予想とちがって、もっと上がったね。';
          showTakeaway(lightPane, 'light', ` ${verdict}（温度の数字は、教科書の記録の例をもとにした目安だよ）`, record('light'));
        } else if (!lightDone) {
          text += ' 光1つと3つの両方をためして、くらべよう。';
        }
        lightResult.textContent = text;
      },
      () => { lightResult.textContent = ''; },
    );
  });

  // ---- pendulum ----
  const pendulumPane = panes.get('pendulum')!;
  const pendulumResult = pendulumPane.querySelector<HTMLElement>('[data-az-blab-result="pendulum"]')!;
  const pendulumLive = pendulumPane.querySelector<HTMLElement>('[data-az-pendulum-live]')!;
  const checkedText = pendulumPane.querySelector<HTMLElement>('[data-az-pendulum-checked]')!;
  const tryPendulum = pendulumPane.querySelector<HTMLButtonElement>('[data-az-blab-try="pendulum"]')!;
  const sliders = [...pendulumPane.querySelectorAll<HTMLInputElement>('input[type="range"]')];
  const fast = pendulumPane.querySelector<HTMLInputElement>('input[name="az-pendulum-fast"]')!;
  const fairTests = new Map<string, boolean>();
  let prevRun: { setup: PendulumSetup; time: number } | null = null;
  let pendulumDone = false;

  const read = (name: string) => Number(pendulumPane.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value);
  const setup = (): PendulumSetup => ({
    lengthCm: read('az-pendulum-length'),
    weightG: read('az-pendulum-weight'),
    angleDeg: read('az-pendulum-angle'),
  });
  const holdAtStart = () => {
    const s = setup();
    state.pendulum.setup = s;
    state.pendulum.angle = (s.angleDeg * Math.PI) / 180;
    pendulumPane.querySelector('[data-az-pendulum-out="length"]')!.textContent = `${s.lengthCm} cm`;
    pendulumPane.querySelector('[data-az-pendulum-out="weight"]')!.textContent = `${s.weightG} g`;
    pendulumPane.querySelector('[data-az-pendulum-out="angle"]')!.textContent = `${s.angleDeg}度`;
  };
  holdAtStart();
  sliders.forEach((el) => el.addEventListener('input', () => {
    stopAnim();
    holdAtStart();
    state.pendulum.swings = 0;
    state.pendulum.ghost = false;
    pendulumLive.textContent = '';
    draw();
  }));

  const setRunning = (on: boolean) => {
    if (!state.unlocked.has('pendulum')) return;
    tryPendulum.disabled = on;
  };

  tryPendulum.addEventListener('click', () => {
    const guess = checked(pendulumPane, 'az-pendulum-predict');
    if (!guess) {
      pendulumResult.textContent = 'まず①の予想をえらんでね。';
      return;
    }
    const s = setup();
    state.pendulum.setup = s;
    state.pendulum.ghost = false;
    pendulumResult.textContent = '';
    let swing = startSwing(s);
    setRunning(true);
    animate(
      (dt) => {
        swing = stepSwing(swing, s, dt * (fast.checked ? 4 : 1));
        state.pendulum.angle = swing.angle;
        state.pendulum.swings = Math.min(10, swing.swings);
        pendulumLive.textContent = `往復 ${state.pendulum.swings} / 10　ストップウォッチ ${(swing.swings >= 10 ? swing.lastSwingTime : swing.time).toFixed(1)} 秒`;
        return swing.swings < 10;
      },
      () => {
        state.pendulum.swings = 10;
        state.pendulum.angle = (s.angleDeg * Math.PI) / 180;
        // Without motion, show the swing as a still sequence of positions.
        state.pendulum.ghost = !scene || reducedMotion();
      },
      () => {
        setRunning(false);
        state.pendulum.angle = (s.angleDeg * Math.PI) / 180;
        draw();
        const time = pendulumTenSwings(s);
        pendulumLive.textContent = `往復 10 / 10　ストップウォッチ ${time.toFixed(1)} 秒`;
        const feedback = pendulumFeedback(prevRun, s, time);
        if (feedback.fairTest) fairTests.set(feedback.fairTest.condition, feedback.fairTest.changed);
        prevRun = { setup: s, time };
        pendulumResult.textContent = feedback.message;
        const labels = ['長さ', '重さ', 'ふれはば'];
        checkedText.textContent = `1つだけ変えてくらべた条件：${labels.map((l) => `${l}${fairTests.has(l) ? '✅' : '⬜'}`).join('　')}`;
        if (!pendulumDone && labels.every((l) => fairTests.has(l))) {
          pendulumDone = true;
          const verdict = guess === '長さ' ? '予想どおり！' : '予想とちがったね。記録が教えてくれたよ。';
          showTakeaway(pendulumPane, 'pendulum', ` ${verdict}`, record('pendulum'));
        }
      },
      () => {
        setRunning(false);
        pendulumLive.textContent = 'とちゅうでやめたよ。もう一度はかろう。';
      },
    );
  });

  // ---- moon model and electromagnet ----
  const kit = (id: ExperimentId): StationKit => {
    const pane = panes.get(id)!;
    return { pane, state, draw, stopAnim, animate, finish: (extra) => showTakeaway(pane, id, extra, record(id)) };
  };
  const moonStation = initMoonStation(kit('moon'), () => {
    if (state.focus === 'moon') faceStation('moon');
    draw();
  });
  initElectroStation(kit('electro'));

  // ---- first paint ----
  if (!scene) useStill();
  else draw();
  showPane('overview', false);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => draw()).observe(view);
  }
  return refresh;
}
