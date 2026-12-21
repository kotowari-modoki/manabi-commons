// ABOUTME: Runs the island map window: the big 3D island map with 方位・地図記号・縮尺・等高線 play on top of it.
// ABOUTME: Also opens that window from the top page and sends island and unit links back to the opener.
import { homeView, islands, mapCamera, project } from './ai-zemi-islands';
import {
  ACTIVITY_GOALS, DIRECTIONS_4, DIRECTIONS_8, HILL, MAP_POINTS, SYMBOL_MAP, bearingDeg, centerOn, directionName, directionTapQuestions,
  facilityScaleQuestions, hillContours, hillMesh, mapPoint, northAngleDeg, parseRuby, plainText, realDistanceM,
  symbolQuestions, type ActivityKey, type MapPoint, type SymbolId,
} from './ai-zemi-map-skills';
import { renderWebGLAdventureMap, type WebGLMapState } from './ai-zemi-webgl';

const NS = 'http://www.w3.org/2000/svg';
const POPUP_NAME = 'az-island-map';
const POPUP_FEATURES = 'popup=yes,width=1000,height=720';
const BASE = '/manabi-commons';

type Attrs = Record<string, string | number>;
type View = typeof homeView;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, text?: string) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Text with {漢字|よみ} markup becomes plain text and <ruby> nodes. */
function rich<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const part of parseRuby(text)) {
    if (typeof part === 'string') el.append(part);
    else {
      const ruby = document.createElement('ruby');
      const rt = document.createElement('rt');
      rt.textContent = part.rt;
      ruby.append(part.base, rt);
      el.append(ruby);
    }
  }
  return el;
}

function button(className: string, text: string, onClick: () => void) {
  const b = rich('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** Opens the island map in a named popup; when popups are blocked, the link's own target opens a tab. */
export function initIslandMapPopout(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-az-island-popout]').forEach((link) => {
    if (link.dataset.azBound === 'true') return;
    link.dataset.azBound = 'true';
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const win = window.open(link.href, POPUP_NAME, POPUP_FEATURES);
      if (!win) return;
      event.preventDefault();
      win.focus();
    });
  });
}

function openerWindow(): Window | null {
  try {
    const opener = window.opener as Window | null;
    if (!opener || opener.closed) return null;
    // Reading the origin throws when the opener is another site.
    return opener.location.origin === location.origin ? opener : null;
  } catch {
    return null;
  }
}

/** In the popup, links to other site pages open in the main window so play can continue here. */
function bindOpenerLinks(root: HTMLElement) {
  root.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname) return;
    const opener = openerWindow();
    if (!opener) return;
    event.preventDefault();
    opener.location.href = url.href;
    opener.focus();
  });
}

// --- Map symbols (shapes after 国土地理院「地図記号一覧」), drawn in a box about 0.44 units wide ---
function drawSymbol(id: SymbolId): SVGGElement {
  const g = svg('g', { fill: 'none', stroke: '#1f2937', 'stroke-width': 0.035, 'stroke-linecap': 'round' });
  const text = (t: string, size: number, y = 0.13) =>
    g.append(svg('text', { y, 'text-anchor': 'middle', 'font-size': size, fill: '#1f2937', stroke: 'none', 'font-weight': 700 }, t));
  switch (id) {
    case 'school': text('文', 0.4); break;
    case 'post':
      g.append(svg('circle', { r: 0.2 }));
      text('〒', 0.28, 0.1);
      break;
    case 'library':
      g.append(svg('path', { d: 'M-.2 -.1 L0 -.02 L.2 -.1 V.12 L0 .2 L-.2 .12 Z M0 -.02 V.2' }));
      break;
    case 'port':
      g.append(svg('circle', { cy: -0.16, r: 0.045 }), svg('path', { d: 'M0 -.11 V.2 M-.1 -.05 H.1 M-.17 .06 Q0 .3 .17 .06' }));
      break;
    case 'onsen':
      g.append(svg('ellipse', { cy: 0.13, rx: 0.17, ry: 0.06 }),
        svg('path', { d: 'M-.08 .05 q-.05 -.06 0 -.11 q.05 -.06 0 -.11 M0 .05 q-.05 -.06 0 -.11 q.05 -.06 0 -.11 M.08 .05 q-.05 -.06 0 -.11 q.05 -.06 0 -.11' }));
      break;
    case 'shrine':
      g.append(svg('path', { d: 'M-.2 -.14 H.2 M-.14 -.06 H.14 M-.1 -.14 L-.12 .19 M.1 -.14 L.12 .19', 'stroke-width': 0.045 }));
      break;
    case 'fire':
      g.append(svg('path', { d: 'M-.15 -.16 Q-.15 .01 0 .01 Q.15 .01 .15 -.16 M0 .01 V.2' }));
      break;
    case 'orchard':
      g.append(svg('circle', { cy: -0.04, r: 0.11 }), svg('path', { d: 'M0 .07 V.2' }));
      break;
  }
  return g;
}

function symbolIcon(id: SymbolId, className: string) {
  const icon = svg('svg', { viewBox: '-0.3 -0.3 0.6 0.6', class: className, 'aria-hidden': 'true' });
  icon.append(drawSymbol(id));
  return icon;
}

// --- Where things stand in the 3D scene ---
const ISLAND = new Map(islands.map(i => [i.id as string, i]));
const FACILITIES = MAP_POINTS.filter(p => p.kind === 'facility');

function worldOf(p: MapPoint): [number, number, number] {
  const island = ISLAND.get(p.islandId)!;
  return [p.x, island.height + (p.kind === 'facility' ? 0.03 : 0), p.z];
}

const placeName = (p: MapPoint) => (p.kind === 'island' ? p.label : `${p.label}（${mapPoint(p.islandId).label}）`);
const meters = (m: number) => `${m.toLocaleString('ja-JP')} m`;

const TEXTBOOK: Record<ActivityKey, { href: string; text: string }> = {
  direction: { href: `${BASE}/social/grade-3/local-map/`, text: '教科書で{方位|ほうい}と地図記号をたしかめる（小3の社会）' },
  symbol: { href: `${BASE}/social/grade-3/local-map/`, text: '教科書で地図記号をたしかめる（小3の社会）' },
  scale: { href: `${BASE}/math/grade-6/scale/`, text: '教科書で{縮尺|しゅくしゃく}をたしかめる（小6の算数）' },
  contour: { href: `${BASE}/social/grade-5/national-land/`, text: '教科書で高さを色分けした地図をたしかめる（小5の社会）' },
};

const TABS: { key: 'explore' | ActivityKey; label: string }[] = [
  { key: 'explore', label: '🗺️ ながめる' },
  { key: 'direction', label: '🧭 {方位|ほうい}' },
  { key: 'symbol', label: '🏫 地図記号' },
  { key: 'scale', label: '📏 {縮尺|しゅくしゃく}' },
  { key: 'contour', label: '⛰️ {等高線|とうこうせん}' },
];

// Contour questions on the model hill, whose steep side faces east.
const CONTOUR_QUESTIONS = [
  {
    view: 'top' as const, reveal: 'side' as const,
    prompt: '真上から見た山だよ。{等高線|とうこうせん}の間がせまいのはどっちの道？ 急な坂はどっちかな。',
    choices: ['Aの道（西がわ）', 'Bの道（東がわ）', 'どちらも同じ'], answer: 'Bの道（東がわ）',
    result: '答えは「Bの道（東がわ）」。横から見ると、東がわは少し進むだけで高さが大きく変わる急な坂だね。',
    learned: '{等高線|とうこうせん}は、同じ高さの所を結んだ線。線と線の間がせまいほど坂が急で、広いほどなだらかだよ。',
  },
  {
    view: 'top' as const, reveal: 'side' as const,
    prompt: '線は10 mごとに引いてあるよ。海ベは0 m。赤い旗Pの地点は何 m かな？ 線を外がわから数えてみよう。',
    choices: ['20 m', '30 m', '40 m'], answer: '30 m',
    result: '答えは「30 m」。海べから10 m、20 m、30 m と数えると、Pは3本目の線の上にあるよ。',
    learned: '{等高線|とうこうせん}を外がわから数えると、その場所の高さが分かるよ。山は高さで色を分けてあるよ（小5の「高さを色分けした地図」と同じ考え方）。',
  },
  {
    view: 'side' as const, reveal: 'top' as const,
    prompt: '横から見た山の形（{断面|だんめん}）だよ。真上から見ると、東がわの{等高線|とうこうせん}の間はどうなっているかな？',
    choices: ['せまい', '広い', '西がわと同じ'], answer: 'せまい',
    result: '答えは「せまい」。横から見て急な東がわは、真上から見ると線がこみ合っているね。',
    learned: '{等高線|とうこうせん}の地図から、山の形を考えられるよ。中学校の地理では、{等高線|とうこうせん}で土地の様子を読み取るよ。',
  },
];

const VIEWS: Record<'top' | 'tilt' | 'side', Partial<View>> = {
  top: { pitch: Math.PI / 2, yaw: 0 },
  tilt: { pitch: homeView.pitch },
  side: { pitch: 0.15, yaw: 0 },
};
const DIRECTION_YAWS = [2.3, -2.0, 1.2, -1.0, 2.8];

export interface IslandMapDeps {
  getGradeBand: () => string;
  /** Records a finished activity round; returns false when the record could not be saved. */
  record: (key: ActivityKey) => boolean;
  /** Sea creatures already in the 図鑑, so a visit prefers new ones. */
  getMetVisitors?: () => readonly string[];
  /** Records a sea creature that came to the map or was observed up close. */
  recordVisitor?: (name: string, event: 'seen' | 'observed') => void;
}

let renderMap: ((state: WebGLMapState) => void) | null = null;
let lastState: WebGLMapState | null = null;

/** Called by the page renderer with fresh progress; draws or updates the big 3D map. */
export function renderIslandMapWindow(state: WebGLMapState): void {
  lastState = state;
  renderMap?.(state);
}

export function initIslandMapWindow(deps: IslandMapDeps): void {
  const root = document.querySelector<HTMLElement>('[data-az-island-window]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';
  bindOpenerLinks(root);

  const close = root.querySelector<HTMLButtonElement>('[data-az-imap-close]');
  if (close && window.opener) {
    close.hidden = false;
    close.addEventListener('click', () => window.close());
  }

  const mapEl = root.querySelector<HTMLElement>('[data-az-imap-webgl]')!;
  const canvas = mapEl.querySelector('canvas')!;
  const overlay = mapEl.querySelector<SVGSVGElement>('[data-az-imap-overlay]')!;
  const pinLayer = mapEl.querySelector<HTMLElement>('[data-az-imap-pins]')!;
  const needle = mapEl.querySelector<HTMLElement>('[data-az-imap-needle]')!;
  const tabs = root.querySelector<HTMLElement>('[data-az-mtabs]')!;
  const panel = root.querySelector<HTMLElement>('[data-az-mpanel]')!;
  const fallback = root.querySelector<HTMLElement>('[data-az-imap-fallback]')!;
  const play = root.querySelector<HTMLElement>('[data-az-imap-play]')!;

  let matrix: Float32Array | null = null;
  let size = { w: 1, h: 1 };
  let camera: { setView: (view: View) => void; getView: () => View } | null = null;
  let mode: 'explore' | ActivityKey = 'explore';
  let eight = deps.getGradeBand() === '5-6';
  const index: Record<ActivityKey, number> = { direction: 0, symbol: 0, scale: 0, contour: 0 };
  const score: Record<ActivityKey, { right: number; tried: number }> = {
    direction: { right: 0, tried: 0 }, symbol: { right: 0, tried: 0 }, scale: { right: 0, tried: 0 }, contour: { right: 0, tried: 0 },
  };
  const cleared = new Set<ActivityKey>();
  const solvedSymbols = new Set<string>();
  // What the overlay shows for the current question.
  let marks: {
    from?: MapPoint; picked?: MapPoint; targets?: MapPoint[]; rose?: boolean;
    string?: [MapPoint, MapPoint?]; ruler?: boolean; hill?: 'lines' | 'labels' | 'both'; flagP?: boolean;
    label?: { p: MapPoint; text: string };
  } = {};
  let onPin: ((p: MapPoint) => void) | null = null;
  let onIsland: ((id: string) => void) | null = null;

  // --- Camera ---
  const aspect = () => (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
  const setView = (patch: Partial<View>) => {
    if (camera) camera.setView({ ...camera.getView(), ...patch });
  };
  const focus = (x: number, y: number, z: number, zoom: number, patch: Partial<View> = {}) => {
    if (!camera) return;
    const base = { ...camera.getView(), ...patch, zoom: 1, offsetX: 0, offsetY: 0 };
    const [u, v] = project(mapCamera(base, aspect()), x, y, z);
    camera.setView(centerOn(base, u, v, zoom));
  };
  const focusHill = (view: 'top' | 'tilt' | 'side') =>
    focus(HILL.x, view === 'side' ? 0.3 : 0, HILL.z, 2.5, { ...homeView, ...VIEWS[view] });

  // --- Painting the overlay, pins and compass on every camera change ---
  const toScreen = (x: number, y: number, z: number) => {
    const [u, v] = project(matrix!, x, y, z);
    return { x: ((1 + u) * size.w) / 2, y: ((1 - v) * size.h) / 2 };
  };

  const pins = new Map<string, HTMLButtonElement>();
  for (const p of FACILITIES) {
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'az-imap-pin';
    pin.dataset.azImapPin = p.id;
    pin.setAttribute('aria-label', `${mapPoint(p.islandId).label}にある地図記号`);
    pin.append(symbolIcon(p.symbol!, 'az-imap-pin-icon'));
    // A pin stands on its island, so where an activity wants an island, the pin counts as that island.
    pin.addEventListener('click', () => {
      if (onPin) onPin(p);
      else if (onIsland) onIsland(p.islandId);
      else if (mode === 'explore') selectTab('symbol', p);
    });
    pins.set(p.id, pin);
    pinLayer.append(pin);
  }

  const paint = () => {
    const hide = !matrix;
    overlay.toggleAttribute('hidden', hide);
    pinLayer.hidden = hide;
    if (!matrix) return;
    mapEl.toggleAttribute('data-az-imap-isolate', sideOfHill());
    needle.style.transform = `rotate(${northAngleDeg(matrix, size.w / size.h)}deg)`;
    for (const p of FACILITIES) {
      const pin = pins.get(p.id)!;
      const s = toScreen(...worldOf(p));
      pin.hidden = s.x < 8 || s.x > size.w - 8 || s.y < 30 || s.y > size.h;
      pin.style.left = `${s.x}px`;
      pin.style.top = `${s.y}px`;
      pin.toggleAttribute('data-from', marks.from?.id === p.id || Boolean(marks.string?.includes(p)));
      pin.toggleAttribute('data-target', Boolean(marks.targets?.includes(p)));
      pin.toggleAttribute('data-picked', marks.picked?.id === p.id);
      pin.toggleAttribute('data-solved', mode === 'symbol' && solvedSymbols.has(p.id));
    }
    overlay.setAttribute('viewBox', `0 0 ${size.w} ${size.h}`);
    overlay.replaceChildren(...overlayShapes());
  };

  const line = (a: { x: number; y: number }, b: { x: number; y: number }, cls: string) =>
    svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls });
  const label = (at: { x: number; y: number }, text: string, cls = 'az-imap-tag', dy = 0) =>
    svg('text', { x: at.x, y: at.y + dy, 'text-anchor': 'middle', class: cls }, text);

  function overlayShapes(): SVGElement[] {
    const out: SVGElement[] = [];
    const ringAt = (p: MapPoint, cls: string) => {
      const s = toScreen(...worldOf(p));
      out.push(svg('circle', { cx: s.x, cy: s.y, r: p.kind === 'island' ? 30 : 24, class: cls }));
    };
    if (marks.picked?.kind === 'island') ringAt(marks.picked, 'az-imap-ring az-imap-ring--picked');
    if (marks.rose && marks.from) {
      const [fx, fy, fz] = worldOf(marks.from);
      const c = toScreen(fx, fy, fz);
      const names = eight ? DIRECTIONS_8 : DIRECTIONS_4;
      names.forEach((name, i) => {
        const r = (i * (360 / names.length) * Math.PI) / 180;
        // North is toward smaller z, east toward larger x.
        const end = toScreen(fx + Math.sin(r) * 1.1, fy, fz - Math.cos(r) * 1.1);
        const tip = toScreen(fx + Math.sin(r) * 1.35, fy, fz - Math.cos(r) * 1.35);
        out.push(line(c, end, i === 0 ? 'az-imap-rose az-imap-rose--north' : 'az-imap-rose'), label(tip, name, 'az-imap-rose-label', 5));
      });
    }
    if (marks.from && marks.picked) {
      out.push(line(toScreen(...worldOf(marks.from)), toScreen(...worldOf(marks.picked)), 'az-imap-arrow'));
    }
    if (marks.string?.[0] && marks.string[1]) {
      const [a, b] = marks.string as [MapPoint, MapPoint];
      const wa = worldOf(a), wb = worldOf(b);
      const sa = toScreen(...wa), sb = toScreen(...wb);
      out.push(line(sa, sb, 'az-imap-string'));
      if (marks.ruler) {
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let t = 0; t <= len + 0.01; t += 0.5) {
          const f = t / len;
          const at = toScreen(wa[0] + (wb[0] - wa[0]) * f, wa[1] + (wb[1] - wa[1]) * f, wa[2] + (wb[2] - wa[2]) * f);
          const whole = Number.isInteger(t);
          out.push(svg('circle', { cx: at.x, cy: at.y, r: whole ? 4 : 2.5, class: 'az-imap-tick' }));
          if (whole) out.push(label(at, `${t}`, 'az-imap-tick-label', -9));
        }
      }
    }
    if (marks.hill) {
      const contours = hillContours();
      const top = HILL.levels[HILL.levels.length - 1];
      const steep = (camera?.getView().pitch ?? 0) > 1.4;
      if (marks.hill !== 'labels' && steep) {
        for (const c of contours) {
          const pts = Array.from({ length: 33 }, (_, i) => {
            const a = (i / 32) * Math.PI * 2;
            const s = toScreen(c.cx + c.rx * Math.cos(a), c.y + 0.12, HILL.z + c.rz * Math.sin(a));
            return `${s.x},${s.y}`;
          });
          out.push(svg('polyline', { points: pts.join(' '), class: 'az-imap-contour' }));
        }
      }
      const west = contours[0].cx - contours[0].rx;
      const east = contours[0].cx + contours[0].rx;
      out.push(label(toScreen(west - 0.12, 0, HILL.z), 'A', 'az-imap-hill-mark'), label(toScreen(east + 0.12, 0, HILL.z), 'B', 'az-imap-hill-mark'));
      if (marks.hill !== 'lines') {
        // A height scale beside the hill, one tick per contour line.
        for (const h of [...HILL.levels]) {
          const y = h * HILL.yPerMeter;
          const at = toScreen(west - 0.3, y, HILL.z);
          const to = toScreen(east + 0.05, y, HILL.z);
          out.push(line(at, to, h === top ? 'az-imap-level az-imap-level--top' : 'az-imap-level'), label({ x: at.x - 4, y: at.y + 4 }, `${h} m`, 'az-imap-level-label'));
        }
      }
      if (marks.flagP) {
        const c30 = contours.find(c => c.height === 30)!;
        const s = toScreen(c30.cx - c30.rx, c30.y + 0.12, HILL.z);
        out.push(svg('path', { d: `M${s.x} ${s.y} v-26 l16 6 l-16 6`, class: 'az-imap-flag' }), label(s, 'P', 'az-imap-flag-label', -30));
      }
    }
    if (marks.label) out.push(label(toScreen(...worldOf(marks.label.p)), marks.label.text, 'az-imap-tag az-imap-tag--answer', 44));
    return out;
  }

  // The side view of the hill hides the islands, so nothing stands in front of the cross-section.
  const sideOfHill = () => mode === 'contour' && (camera?.getView().pitch ?? 1) < 0.3;
  const hooks = {
    extraMeshes: [hillMesh()],
    metVisitors: deps.getMetVisitors?.() ?? [],
    onVisitor: deps.recordVisitor,
    onlyExtras: sideOfHill,
    onProject(m: Float32Array | null, w: number, h: number) {
      matrix = m;
      size = { w, h };
      paint();
    },
    onTap(_u: number, _v: number, island: string | undefined) {
      if (mode === 'explore') {
        if (island) root.querySelector<HTMLAnchorElement>(`[data-az-island="${island}"]`)?.click();
        return true;
      }
      if (island && onIsland) onIsland(island);
      return true;
    },
    onReady(cam: NonNullable<typeof camera>) {
      camera = cam;
    },
  };

  const showFallback = () => {
    mapEl.hidden = true;
    play.hidden = true;
    fallback.hidden = false;
  };
  renderMap = (state) => {
    mapEl.hidden = false;
    if (!renderWebGLAdventureMap(mapEl, state, showFallback, hooks)) showFallback();
  };

  mapEl.querySelector('[data-az-imap-compass]')?.addEventListener('click', () => setView({ yaw: 0 }));
  mapEl.querySelectorAll<HTMLButtonElement>('[data-az-imap-view]').forEach((b) => {
    b.addEventListener('click', () => {
      const view = b.dataset.azImapView as keyof typeof VIEWS;
      if (mode === 'contour') focusHill(view);
      else setView(VIEWS[view]);
    });
  });

  // --- The panel beside the map ---
  function selectTab(key: 'explore' | ActivityKey, pin?: MapPoint) {
    mode = key;
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
    marks = {};
    onPin = onIsland = null;
    if (key === 'explore') renderExplore();
    else if (key === 'direction') renderDirection();
    else if (key === 'symbol') renderSymbol(pin);
    else if (key === 'scale') renderScale();
    else renderContour();
    paint();
  }

  tabs.replaceChildren(...TABS.map(({ key, label: text }) => {
    const b = button('az-mtab', text, () => selectTab(key));
    b.dataset.key = key;
    return b;
  }));

  function head(key: ActivityKey, extra?: HTMLElement) {
    const goal = ACTIVITY_GOALS[key];
    const { right, tried } = score[key];
    const box = document.createElement('div');
    box.className = 'az-mhead';
    const done = cleared.has(key) ? '🏅 クリア' : `クリアまで あと ${goal - (tried % goal)} もん`;
    box.append(rich('span', 'az-mstep', done), rich('span', 'az-mscore', `せいかい ${right} / ${tried}`));
    if (extra) box.append(extra);
    return box;
  }

  function steps(active: 0 | 1 | 2) {
    const ol = document.createElement('ol');
    ol.className = 'az-msteps';
    ['予想する', 'ためす', 'わかったこと'].forEach((s, n) => {
      const li = rich('li', '', s);
      if (n === active) li.setAttribute('aria-current', 'step');
      ol.append(li);
    });
    return ol;
  }

  function choiceGroup(choices: string[], onPick: (c: string) => void) {
    const group = document.createElement('div');
    group.className = 'az-mchoices';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '予想をえらぶ');
    for (const c of choices) {
      const b = button('az-mchoice', c, () => {
        if (b.disabled) return;
        group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        onPick(c);
      });
      b.dataset.value = c;
      b.setAttribute('aria-pressed', 'false');
      group.append(b);
    }
    return group;
  }

  function lockChoices(group: HTMLElement, answer: string) {
    group.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.disabled = true;
      if (b.dataset.value === answer) b.classList.add('is-answer');
    });
  }

  /** Scores a try, shows the result, and records the activity once a round is finished. */
  function finish(key: ActivityKey, ok: boolean, resultText: string, learned: string) {
    score[key].tried += 1;
    if (ok) score[key].right += 1;
    const box = document.createElement('div');
    box.className = 'az-mresult';
    box.setAttribute('role', 'status');
    box.append(rich('strong', ok ? 'az-mok' : 'az-mng', ok ? '⭐ 予想どおり！' : '🔍 予想とちがったね。たしかめよう'));
    box.append(rich('p', '', resultText));
    const learnedBox = rich('p', 'az-mlearned');
    learnedBox.append(rich('b', '', 'わかったこと：'), ...rich('span', '', learned).childNodes);
    box.append(learnedBox);
    if (!cleared.has(key) && score[key].tried >= ACTIVITY_GOALS[key]) {
      cleared.add(key);
      const saved = deps.record(key);
      box.append(rich('p', 'az-mclear', saved ? '🏅 このわざをクリア！ 探検のきろくにのこしたよ。' : '🏅 このわざをクリア！（この端末にきろくを保存できませんでした）'));
    }
    const link = rich('a', 'az-mlink', `${TEXTBOOK[key].text} →`);
    link.href = TEXTBOOK[key].href;
    box.append(link, button('az-mnext', 'つぎのもんだい →', () => {
      index[key] += 1;
      selectTab(key);
      panel.querySelector<HTMLElement>('.az-mprompt')?.focus();
    }));
    panel.querySelector('.az-msteps')?.replaceWith(steps(2));
    panel.querySelector('.az-mhead')?.replaceWith(head(key));
    panel.querySelector('.az-mresult')?.remove();
    panel.append(box);
    paint();
  }

  function prompt(text: string) {
    const p = rich('p', 'az-mprompt', text);
    p.tabIndex = -1;
    return p;
  }

  function renderExplore() {
    setView({ ...homeView });
    const intro = rich('p', 'az-mprompt', '指でなぞると島が回り、2本指やホイールで大きくなるよ。島をタップすると、その島の単元がもとのページで開くよ。');
    const tips = document.createElement('ul');
    tips.className = 'az-imap-tips';
    for (const t of [
      '🧭 右上の方位じしゃくの赤いはりが北。押すと北が上にもどるよ。',
      '📍 島に立っている白いピンは地図記号。押すと「地図記号」のわざが始まるよ。',
      '⛰️ 海にうかぶ小さな山は、高さごとに色をかえた{等高線|とうこうせん}の山。',
      '👀「真上から・ななめ・横から」で見る向きを変えると、3Dの島が「地図」に近づくよ。',
    ]) tips.append(rich('li', '', t));
    const lead = rich('p', 'az-imap-lead', '上のわざをえらぶと、地図の読み方を3Dの島でためせるよ。');
    panel.replaceChildren(intro, tips, lead);
  }

  // 🧭 方位: find the island lying in a direction, on a map turned away from north.
  function renderDirection() {
    const list = directionTapQuestions(eight ? 8 : 4);
    const q = list[index.direction % list.length];
    const from = mapPoint(q.fromId);
    setView({ ...homeView, yaw: DIRECTION_YAWS[index.direction % DIRECTION_YAWS.length] });
    marks = { from };
    const toggle = button('az-mtoggle', eight ? '4{方位|ほうい}にもどす' : '8{方位|ほうい}にチャレンジ（小4〜）', () => {
      eight = !eight;
      index.direction = 0;
      selectTab('direction');
    });
    const status = rich('p', 'az-mstatus', 'まだ島をえらんでいないよ。');
    const tryBtn = button('az-mtry', 'ためす：{方位|ほうい}の線を出す', () => {
      const picked = marks.picked;
      if (!picked || tryBtn.disabled) return;
      tryBtn.disabled = true;
      onIsland = null;
      marks.rose = true;
      const ok = q.islandIds.includes(picked.id);
      const actual = directionName(bearingDeg(from, picked), eight ? 8 : 4);
      const names = q.islandIds.map(id => `「${mapPoint(id).label}」`).join('と');
      finish('direction', ok,
        ok ? `「${picked.label}」は「${from.label}」の${q.answer}にあるね。` : `「${picked.label}」は${actual}だったよ。${q.answer}にあるのは${names}。`,
        '地図が回っていても、北の向きが分かれば{方位|ほうい}が分かるよ。ふつうの地図は上が北。どこから見るかを決めてから{方位|ほうい}をたしかめよう。');
    });
    tryBtn.disabled = true;
    onIsland = (id) => {
      if (id === from.islandId) {
        status.replaceChildren(...rich('span', '', 'そこは出発地点の島だよ。ほかの島をえらぼう。').childNodes);
        return;
      }
      marks.picked = mapPoint(id);
      status.replaceChildren(...rich('span', '', `えらんだ島：「${marks.picked.label}」`).childNodes);
      tryBtn.disabled = false;
      paint();
    };
    panel.replaceChildren(head('direction', toggle), steps(0),
      prompt(`地図が回っているよ。方位じしゃくの赤いはりが北。光っている「${placeName(from)}」から見て、${q.answer}にある島をタップして予想しよう。`),
      status, tryBtn);
  }

  // 🏫 地図記号: tap a pin standing on an island and name its symbol.
  function renderSymbol(start?: MapPoint) {
    const questions = new Map(symbolQuestions().map(q => [q.symbol as string, q]));
    const status = rich('p', 'az-mstatus', '');
    const body = document.createElement('div');
    const choose = (p: MapPoint) => {
      if (solvedSymbols.has(p.id) && solvedSymbols.size < FACILITIES.length) {
        status.replaceChildren(...rich('span', '', 'その記号はもう当てたよ。ほかのピンをえらぼう。').childNodes);
        return;
      }
      const [x, y, z] = worldOf(p);
      focus(x, y, z, 2, { pitch: homeView.pitch });
      marks = { picked: p };
      onPin = null;
      const q = questions.get(p.id)!;
      const big = symbolIcon(p.symbol!, 'az-msym-big');
      let guess: string | null = null;
      const tryBtn = button('az-mtry', 'ためす：記号の名前を出す', () => {
        if (!guess || tryBtn.disabled) return;
        tryBtn.disabled = true;
        lockChoices(group, q.answer);
        solvedSymbols.add(p.id);
        marks.label = { p, text: plainText(q.answer).replace(/（.*）/, '') };
        finish('symbol', guess === q.answer, `答えは「${q.answer}」。`, SYMBOL_MAP.get(p.symbol!)!.origin);
      });
      tryBtn.disabled = true;
      const group = choiceGroup(q.choices, (c) => { guess = c; tryBtn.disabled = false; });
      status.replaceChildren(...rich('span', '', `${mapPoint(p.islandId).label}のピンをえらんだよ。`).childNodes);
      body.replaceChildren(big, rich('p', 'az-mprompt', 'この地図記号は何をあらわしているかな？'), group, tryBtn);
      paint();
    };
    onPin = choose;
    panel.replaceChildren(head('symbol'), steps(0),
      prompt('島に立っている白いピンは地図記号だよ。ピンを1つタップして、何の記号か予想しよう。'), status, body);
    if (start) choose(start);
    else setView({ ...homeView });
  }

  // 📏 縮尺: predict the real distance, then stretch a string between two pins and read the ruler.
  function renderScale() {
    const list = facilityScaleQuestions();
    const q = list[index.scale % list.length];
    const a = mapPoint(q.fromId), b = mapPoint(q.toId);
    setView({ ...homeView, ...VIEWS.top });
    marks = { targets: [a, b] };
    const ratio = q.scale.toLocaleString('ja-JP');
    const status = rich('p', 'az-mstatus', '');
    let guess: string | null = null;
    const choices = q.choicesM.map(meters);
    const answer = meters(q.answerM);
    const group = choiceGroup(choices, (c) => {
      guess = c;
      if (onPin) return;
      status.replaceChildren(...rich('span', '', `ためす：「${a.label}」→「${b.label}」の順にピンをタップして、ひもをはろう。`).childNodes);
      onPin = (p) => {
        if (!marks.string) {
          if (p.id !== a.id) return;
          marks.string = [a];
          paint();
          return;
        }
        if (p.id !== b.id) return;
        marks.string = [a, b];
        marks.ruler = true;
        onPin = null;
        lockChoices(group, answer);
        const ground = q.cm * q.scale;
        const km = q.answerM >= 1000 ? `（${(q.answerM / 1000).toLocaleString('ja-JP')} km）` : '';
        finish('scale', guess === answer,
          `ひもの長さは、目もりで約${q.cm} cm。${q.cm} cm × ${ratio} ＝ ${ground.toLocaleString('ja-JP')} cm。100 cm ＝ 1 m だから、{実際|じっさい}は約${meters(realDistanceM(q.cm, q.scale))}${km}だよ。`,
          '{縮尺|しゅくしゃく}は「地図の長さ：{実際|じっさい}の長さ」。地図の1 cmが{実際|じっさい}の何cmになるかが分かれば、{実際|じっさい}のきょりを計算できるよ。');
      };
    });
    panel.replaceChildren(head('scale'), steps(0),
      prompt(`この島の地図の{縮尺|しゅくしゃく}を1：${ratio}とするよ（地図の1 cmが{実際|じっさい}の${ratio} cm）。光っている「${a.label}」から「${b.label}」まで、{実際|じっさい}は何 mくらい？ まず予想しよう。`),
      group, status);
  }

  // ⛰️ 等高線: read the model hill from above and from the side.
  function renderContour() {
    const q = CONTOUR_QUESTIONS[index.contour % CONTOUR_QUESTIONS.length];
    focusHill(q.view);
    marks = { hill: q.view === 'top' ? 'lines' : 'labels', flagP: q.answer === '30 m' };
    let guess: string | null = null;
    const tryBtn = button('az-mtry', q.reveal === 'side' ? 'ためす：横から見る' : 'ためす：真上から見る', () => {
      if (!guess || tryBtn.disabled) return;
      tryBtn.disabled = true;
      lockChoices(group, q.answer);
      marks.hill = 'both';
      focusHill(q.reveal);
      finish('contour', guess === q.answer, q.result, q.learned);
    });
    tryBtn.disabled = true;
    const group = choiceGroup(q.choices, (c) => { guess = c; tryBtn.disabled = false; });
    panel.replaceChildren(head('contour'), steps(0), prompt(q.prompt), group, tryBtn);
  }

  selectTab('explore');
  if (lastState) renderMap(lastState);
}
