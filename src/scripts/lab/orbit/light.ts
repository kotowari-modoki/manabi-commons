// ABOUTME: 宇宙の世界の軽量版の描画です。同じカメラで、太陽・惑星・小惑星・通った道を Canvas 2D に描きます。
// ABOUTME: 惑星の動きは GPU 版とまったく同じ計算です。小惑星の数だけを減らしています。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera, Vec3 } from '../core/camera';
import { theoryPath, type System } from './model';
import { LOOKS, SUN_SIZE, arrows, toWorld, type Look, type Trails } from './look';
import { drawEarth, mapIndex, type EarthMap } from './earth';

const { sin, cos, hypot, sqrt, floor, min, max, asin, atan2, PI } = Math;
/** 大きく見える天体を描く、正方形の絵の一辺 */
const GLOBE = 200;
const hash = (x: number, y: number) => { const s = sin(x * 127.1 + y * 311.7) * 43758.5453; return s - floor(s); };
function noise(x: number, y: number): number {
  const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const cloudy = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

/** 経度が一周してもつながる模様 */
function round(lon: number, lat: number, k: number): number {
  const c = cos(lat) * k;
  return cloudy(cos(lon) * c + sin(lat) * k * 1.7 + 20, sin(lon) * c - sin(lat) * k * 0.6 + 40);
}

/** 天体の表面の色（光の強さの値）。lon と lat はラジアン */
function surface(look: Look, earth: EarthMap, lon: number, lat: number, out: number[]): void {
  const { a, b, kind } = look;
  let k: number;
  if (kind === 2) {
    const i = mapIndex((lon * 180) / PI, (lat * 180) / PI), land = earth.land[i] > 0.5, dry = earth.dry[i], ice = max(0, min(1, (Math.abs(lat) - 1.15) * 6));
    const cloud = max(0, min(1, (round(lon, lat, 2.6) - 0.5) * 4.5)) * 0.85;
    const ground = land ? [0.07 + dry * 0.4, 0.17 + dry * 0.14, 0.05 + dry * 0.1] : [0.012, 0.07 + earth.shelf[i] * 0.09, 0.24 + earth.shelf[i] * 0.07];
    for (let c = 0; c < 3; c++) out[c] = (ground[c] * (1 - ice) + 0.8 * ice) * (1 - cloud) + 0.85 * cloud;
    return;
  }
  if (kind === 1 || kind === 5 || kind === 6) {
    const wave = lat + (round(lon, lat * 3, 4) - 0.5) * 0.07;
    k = 0.5 + 0.5 * sin(wave * 17 + sin(wave * 7) * 2.2);
    if (kind !== 1) k = 0.5 + (k - 0.5) * 0.4;
    const spot = kind === 1 ? hypot((atan2(sin(lon - 0.4), cos(lon - 0.4))) / 0.3, (lat + 0.38) / 0.13) : 9;
    if (spot < 1) { out[0] = 0.6; out[1] = 0.19; out[2] = 0.09; return; }
  } else k = kind === 4 ? round(lon, lat * 1.6, 1.6) : max(0, min(1, (round(lon, lat, 3.2) - 0.3) * 2.2));
  const snow = kind === 3 && Math.abs(lat) > 1.32 ? 1 : 0;
  for (let c = 0; c < 3; c++) out[c] = snow ? 0.75 : b[c] + (a[c] - b[c]) * k;
}

const css = (c: number[], alpha = 1) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2))).join(' ')} / ${alpha})`;

export function createOrbitLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const stars = Array.from({ length: 260 }, (_, i) => [(i * 0.6180339) % 1, (i * 0.7548776) % 1, ((i * 0.5698402) % 1) ** 3]);
  const small = Object.assign(document.createElement('canvas'), { width: GLOBE, height: GLOBE }), pen = small.getContext('2d')!;
  const image = pen.createImageData(GLOBE, GLOBE), tint = [0, 0, 0];
  let earth: EarthMap | null = null;

  /** 近くで見る天体を、画素ごとに球として描く。sun は天体から太陽への向き */
  function globe(look: Look, camera: OrbitCamera, sun: Vec3, seconds: number): void {
    earth ??= drawEarth();
    const [right, up, back] = camera.axes, { data } = image, half = GLOBE / 2, tilt = (look.tilt * PI) / 180, ct = cos(tilt), st = sin(tilt);
    for (let y = 0; y < GLOBE; y++) for (let x = 0; x < GLOBE; x++) {
      const o = (y * GLOBE + x) * 4, u = (x + 0.5 - half) / (half - 1), v = -(y + 0.5 - half) / (half - 1), q = u * u + v * v;
      data[o + 3] = q > 1 ? 0 : 255;
      if (q > 1) continue;
      const z = sqrt(1 - q), nx = right[0] * u + up[0] * v + back[0] * z, ny = right[1] * u + up[1] * v + back[1] * z, nz = right[2] * u + up[2] * v + back[2] * z;
      // 自転の軸をかたむけて、経度と緯度を求める
      const px = nx * ct + ny * st, py = -nx * st + ny * ct;
      let lon = atan2(-nz, px) - seconds * look.spin;
      lon -= floor((lon + PI) / (2 * PI)) * 2 * PI;
      surface(look, earth, lon, asin(max(-1, min(1, py))), tint);
      const light = max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]) * 1.9 + 0.012, rim = (1 - z) ** 3 * min(1, light);
      for (let c = 0; c < 3; c++) data[o + c] = 255 * min(1, tint[c] * light + look.air[c] * rim * 1.4) ** (1 / 2.2);
    }
    pen.putImageData(image, 0, 0);
  }

  return function draw(camera: OrbitCamera, seconds: number, system: System, trails: Trails, dust: Float32Array, effect: boolean, bare: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height), thin = Math.max(1, height / 520);
    const back = ctx.createRadialGradient(width * 0.3, height * 0.6, 0, width * 0.3, height * 0.6, width * 0.8);
    back.addColorStop(0, '#16243a');
    back.addColorStop(1, '#04060d');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#dfe8ff';
    for (const [x, y, s] of stars) {
      ctx.globalAlpha = 0.25 + s * 0.7;
      ctx.fillRect(x * width, y * height, thin * (1 + s), thin * (1 + s));
    }
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#a58e76';
    for (let i = 0; i < dust.length && !bare; i += 4) {
      const p = project(toWorld(dust[i] - system.place[0], dust[i + 1] - system.place[1]));
      if (p) ctx.fillRect(p.x, p.y, thin * 1.4, thin * 1.4);
    }
    ctx.globalAlpha = 1;
    const line = (points: Vec3[], color: string, wide: number, dash: number[] = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      ctx.setLineDash(dash);
      ctx.beginPath();
      points.map(project).forEach((p, i, all) => { if (p) (i && all[i - 1] ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    if (!bare) trails.past.forEach((points, i) => line(points, `rgb(190 200 225 / ${0.45 - i * 0.2})`, thin * 1.3, [thin * 2, thin * 5]));
    if (!bare) trails.lines.forEach((points, i) => line(points, i === 0 ? '#5fa8ff' : 'rgb(200 180 130 / .55)', thin * (i === 0 ? 2 : 1.1)));
    if (effect && !bare) line(theoryPath(system.input).map(([x, y]) => toWorld(x, y)), 'rgb(230 238 255 / .75)', thin, [thin * 6, thin * 6]);

    const balls = [{ at: [0, 0, 0] as Vec3, id: 'sun', size: SUN_SIZE * Math.cbrt(system.input.sun) }];
    system.kinds.forEach((k, i) => {
      if (i === 0 && system.outcome === 'collided') return;
      const { x, y } = system.around(i + 1);
      balls.push({ at: toWorld(x, y), id: k.id, size: LOOKS[k.id].size });
    });
    const sun = project([0, 0, 0]);
    const seen = balls.map((b) => ({ ...b, p: project(b.at) })).filter((b) => b.p).sort((a, b) => b.p!.depth - a.p!.depth);
    // 輪は、天体の向こう側の半分を先に、手前の半分をあとに描く
    const ring = (look: Look, at: Vec3, size: number, front: boolean) => {
      const tilt = (look.tilt * PI) / 180, [, , back] = camera.axes;
      const point = (turn: number, far: number) => {
        const x = cos(turn) * far * size, z = sin(turn) * far * size;
        return project([at[0] + x * cos(tilt), at[1] + x * sin(tilt), at[2] + z]);
      };
      for (const [near, far, color] of [[1.3, 1.55, 0.35], [1.57, 1.95, 0.8], [2, 2.25, 0.55]]) for (let i = 0; i < 72; i++) {
        const turn = (i / 36) * PI, next = turn + PI / 36 + 0.004, middle = turn + PI / 72;
        if ((cos(middle) * (cos(tilt) * back[0] + sin(tilt) * back[1]) + sin(middle) * back[2] >= 0) !== front) continue;
        const corners = [point(turn, near), point(turn, far), point(next, far), point(next, near)];
        if (corners.some((c) => !c)) continue;
        ctx.fillStyle = css(look.a, color);
        ctx.beginPath();
        corners.forEach((c, k) => (k ? ctx.lineTo(c!.x, c!.y) : ctx.moveTo(c!.x, c!.y)));
        ctx.fill();
      }
    };
    for (const { id, size, at, p } of seen) {
      const { x, y } = p!, r = Math.max(2, p!.scale * size), look = LOOKS[id];
      let paint: CanvasGradient;
      if (look?.ring) ring(look, at, size, false);
      if (look && r > 16) {
        const far = hypot(...at) || 1;
        globe(look, camera, [-at[0] / far, -at[1] / far, -at[2] / far], seconds);
        ctx.drawImage(small, x - r, y - r, r * 2, r * 2);
        if (look.ring) ring(look, at, size, true);
        continue;
      }
      if (!look) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
        glow.addColorStop(0, 'rgb(255 170 70 / .8)');
        glow.addColorStop(1, 'rgb(255 120 30 / 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        paint = ctx.createRadialGradient(x, y, 0, x, y, r);
        paint.addColorStop(0, '#fffbe8');
        paint.addColorStop(1, '#ffb13d');
      } else {
        const way = sun ? Math.atan2(sun.y - y, sun.x - x) : 0;
        paint = ctx.createRadialGradient(x + Math.cos(way) * r * 0.6, y + Math.sin(way) * r * 0.6, 0, x, y, r * 1.5);
        paint.addColorStop(0, css(look.a.map((v) => v * 1.4)));
        paint.addColorStop(1, css(look.b.map((v) => v * 0.12)));
      }
      ctx.fillStyle = paint;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      if (look?.ring) ring(look, at, size, true);
    }
    if (effect && !bare && system.outcome !== 'collided') for (const { from, to, color } of arrows(system)) {
      line([from, to], css(color), thin * 2.4);
      const a = project(from), b = project(to);
      if (!a || !b) continue;
      const way = Math.atan2(b.y - a.y, b.x - a.x), size = thin * 8;
      ctx.fillStyle = css(color);
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(way) * size, b.y + Math.sin(way) * size);
      for (const turn of [2.4, -2.4]) ctx.lineTo(b.x + Math.cos(way + turn) * size, b.y + Math.sin(way + turn) * size);
      ctx.fill();
    }
  };
}
