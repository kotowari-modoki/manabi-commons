// ABOUTME: Paints still 2D pictures of the space trip when WebGL is unavailable or lost.
// ABOUTME: The Moon diagram, the star chart, the day's sky and the planet row keep every learning activity usable without 3D.
import {
  CONSTELLATIONS, PLANETS, STARS, equatorialVector, normalizeDeg, toSky, type Planet,
} from './ai-zemi-space-model';
import type { SkyMoment } from './ai-zemi-space-sky';
import { sunAt } from './ai-zemi-sky-almanac';
import type { Vec3 } from './ai-zemi-space-math';

function prepare(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(280, canvas.clientWidth);
  const h = Math.max(240, canvas.clientHeight);
  canvas.width = Math.floor(w * ratio);
  canvas.height = Math.floor(h * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, w, h };
}

/** Draws a Moon whose lit part matches the Sun-Earth-Moon angle (lit on the right while waxing). */
export function drawPhaseDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, thetaDeg: number): void {
  const t = normalizeDeg(thetaDeg);
  const k = Math.cos((t * Math.PI) / 180);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  if (t > 0.5 && t < 359.5) {
    if (t > 180) ctx.scale(-1, 1);
    ctx.fillStyle = '#f5f1e6';
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    if (k > 0) ctx.ellipse(0, 0, r * k, r, 0, Math.PI / 2, -Math.PI / 2, true);
    else ctx.ellipse(0, 0, r * -k, r, 0, Math.PI / 2, (3 * Math.PI) / 2, false);
    ctx.fill();
  }
  ctx.restore();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#e2e8f0', size = 13): void {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y);
}

function starfield(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, w, h);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = '#cbd5e1';
  for (let i = 0; i < 160; i += 1) ctx.fillRect(rnd() * w, rnd() * h, 1, 1);
}

export function paintMoonStill(canvas: HTMLCanvasElement, thetaDeg: number, free = 1): void {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w: fullW, h } = c;
  starfield(ctx, fullW, h);
  const w = fullW * free;
  // Side by side when there is room; the notice at the bottom stays clear of both drawings.
  const wide = w > h * 0.85;
  const top = { x: wide ? w * 0.34 : w * 0.5, y: wide ? h * 0.44 : h * 0.34, r: Math.min(wide ? w * 0.22 : w * 0.36, h * (wide ? 0.3 : 0.24)) };
  // Sunlight arrives from the right.
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i += 1) {
    const y = top.y + i * top.r * 0.45;
    ctx.beginPath();
    ctx.moveTo(top.x + top.r * 1.35, y);
    ctx.lineTo(top.x + top.r * 1.15, y);
    ctx.stroke();
  }
  label(ctx, '太陽の光 →', top.x + top.r * 1.05, top.y - top.r * 1.12, '#fde047');
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.arc(top.x, top.y, top.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Earth: day half toward the Sun.
  const er = top.r * 0.2;
  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.arc(top.x, top.y, er, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(top.x, top.y, er, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  label(ctx, '地球', top.x, top.y + er + 16);
  // Moon on its orbit, lit on the Sun side.
  const a = (normalizeDeg(thetaDeg) * Math.PI) / 180;
  const mx = top.x + top.r * Math.cos(a);
  const my = top.y - top.r * Math.sin(a);
  const mr = Math.max(7, top.r * 0.09);
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f5f1e6';
  ctx.beginPath();
  ctx.arc(mx, my, mr, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(mx, my);
  ctx.stroke();
  ctx.setLineDash([]);
  // Seen from Earth.
  const view = wide
    ? { x: w * 0.8, y: h * 0.44, r: Math.min(w * 0.11, h * 0.2) }
    : { x: w * 0.5, y: h * 0.72, r: Math.min(w * 0.16, h * 0.1) };
  drawPhaseDisc(ctx, view.x, view.y, view.r, thetaDeg);
  label(ctx, '地球から見た月', view.x, view.y - view.r - 12);
}

interface StillStars {
  free: number;
  view: 'south' | 'north';
  sky: number[];
  recordedSky: number[] | null;
}

export function paintStarsStill(canvas: HTMLCanvasElement, s: StillStars): void {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w: fullW, h } = c;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#020617');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, fullW, h);
  const w = fullW * s.free;
  const centerAz = s.view === 'south' ? 180 : 0;
  const horizonY = h * 0.84;
  const scale = Math.min(w / 120, (horizonY - 10) / 80);
  const toXY = (v: Vec3): [number, number] | null => {
    const alt = (Math.asin(Math.max(-1, Math.min(1, v[1]))) * 180) / Math.PI;
    let az = (Math.atan2(v[0], -v[2]) * 180) / Math.PI;
    az = normalizeDeg(az - centerAz + 180) - 180;
    if (alt < -2 || Math.abs(az) > 75) return null;
    return [w / 2 + az * scale, horizonY - alt * scale];
  };
  const drawSet = (sky: number[], color: string, recorded: boolean) => {
    ctx.lineWidth = 1.5;
    for (const con of CONSTELLATIONS) {
      if (con.view !== s.view || (recorded && con.dashed)) continue;
      ctx.strokeStyle = con.dashed ? 'rgba(226, 232, 240, 0.4)' : color;
      ctx.setLineDash(recorded || con.dashed ? [5, 5] : []);
      for (const [a, b] of con.lines) {
        const sa = STARS.find((x) => x.id === a)!;
        const sb = STARS.find((x) => x.id === b)!;
        const pa = toXY(toSky(equatorialVector(sa.ra, sa.dec), sky));
        const pb = toXY(toSky(equatorialVector(sb.ra, sb.dec), sky));
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo(...pa);
        ctx.lineTo(...pb);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  };
  if (s.recordedSky) drawSet(s.recordedSky, 'rgba(251, 146, 60, 0.75)', true);
  drawSet(s.sky, 'rgba(147, 197, 253, 0.7)', false);
  for (const star of STARS) {
    const p = toXY(toSky(equatorialVector(star.ra, star.dec), s.sky));
    if (!p) continue;
    const r = Math.max(1.5, 4.2 - star.mag * 0.9);
    ctx.fillStyle = `rgb(${star.rgb.map((x) => Math.round(x * 255)).join(',')})`;
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fill();
    if (star.label) label(ctx, star.name.replace(/\{([^|]+)\|[^}]+\}/g, '$1'), p[0], p[1] - r - 6, '#e2e8f0', 12);
  }
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, horizonY, fullW, h - horizonY);
  // Houses and trees on the horizon are the landmarks for comparing positions.
  for (let i = 0; i < 5; i += 1) {
    const x = (i + 0.5) * (w / 5);
    if (i % 2 === 0) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(x - 18, horizonY - 22, 36, 22);
      ctx.fillStyle = '#4b2a2a';
      ctx.beginPath();
      ctx.moveTo(x - 22, horizonY - 22);
      ctx.lineTo(x, horizonY - 36);
      ctx.lineTo(x + 22, horizonY - 22);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x - 6, horizonY - 15, 8, 8);
    } else {
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.moveTo(x - 14, horizonY);
      ctx.lineTo(x, horizonY - 44);
      ctx.lineTo(x + 14, horizonY);
      ctx.fill();
    }
  }
  const dirs = s.view === 'south' ? ['東', '南', '西'] : ['西', '北', '東'];
  dirs.forEach((d, i) => label(ctx, d, w / 2 + (i - 1) * 90 * scale * 0.83, h - 8, '#fde68a', 14));
}

export function paintPlanetsStill(canvas: HTMLCanvasElement, current: Planet['id'] | 'sun', free = 1): void {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w: fullW, h } = c;
  starfield(ctx, fullW, h);
  const w = fullW * free;
  const sunR = h * 0.45;
  const sun = ctx.createRadialGradient(-sunR * 0.4, h / 2, sunR * 0.2, -sunR * 0.4, h / 2, sunR * 1.15);
  sun.addColorStop(0, '#fff7cc');
  sun.addColorStop(0.75, '#f59e0b');
  sun.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, sunR, h);
  const colors: Record<string, string> = {
    mercury: '#9ca3af', venus: '#fde68a', earth: '#3b82f6', mars: '#ea580c',
    jupiter: '#d6a77a', saturn: '#eab308', uranus: '#67e8f9', neptune: '#3b5bdb',
  };
  const usable = w - sunR * 0.7 - 20;
  PLANETS.forEach((p, i) => {
    const x = sunR * 0.7 + (usable / PLANETS.length) * (i + 0.5);
    const r = Math.max(4, Math.min(usable / PLANETS.length / 2.4, 4 + p.radius * 7));
    ctx.fillStyle = colors[p.id];
    ctx.beginPath();
    ctx.arc(x, h / 2, r, 0, Math.PI * 2);
    ctx.fill();
    if (p.id === 'saturn') {
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, h / 2, r * 2, r * 0.5, -0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.id === current) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, h / 2, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    label(ctx, p.name, x, h / 2 + r + 20, '#e2e8f0', 12);
  });
  label(ctx, '太陽', sunR * 0.3, h / 2 + 5, '#78350f', 15);
}

/** The southern sky from east to west with the sun's path of the day, the sun and the moon. */
export function paintSkyStill(canvas: HTMLCanvasElement, { day, city, sun, moon, moonAngle }: SkyMoment, free = 1): void {
  const c = prepare(canvas);
  if (!c) return;
  const { ctx, w: fullW, h } = c, w = fullW * free, floor = h * 0.74;
  const [top, low, ground] = sun.alt > 6 ? ['#3b82d6', '#cfe8fb', '#4d8b4a'] : sun.alt > -8 ? ['#2b3a78', '#f3a468', '#2f5136'] : ['#050a1c', '#1e293b', '#13221a'];
  const grad = ctx.createLinearGradient(0, 0, 0, floor);
  grad.addColorStop(0, top);
  grad.addColorStop(1, low);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, fullW, h);
  const at = (alt: number, az: number): [number, number] => [w / 2 + ((az - 180) / 130) * (w / 2), floor - (alt / 90) * (floor - 24)];
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 96; i += 1) {
    const p = sunAt(day, i / 4, city);
    if (p.alt > -4) ctx.lineTo(...at(p.alt, p.az));
  }
  ctx.stroke();
  const [sx, sy] = at(sun.alt, sun.az), [mx, my] = at(moon.alt, moon.az);
  if (moon.alt > -3) {
    drawPhaseDisc(ctx, mx, my, 13, moonAngle);
    label(ctx, '月', mx, my - 19, '#fff');
  }
  if (sun.alt > -3) {
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(sx, sy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();
    label(ctx, '太陽', sx, sy - 22, '#fff');
  }
  ctx.fillStyle = ground;
  ctx.fillRect(0, floor, fullW, h - floor);
  for (const [name, az] of [['東', 90], ['南', 180], ['西', 270]] as const) label(ctx, name, at(0, az)[0], floor + 22, '#fde68a', 15);
}
