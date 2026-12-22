// ABOUTME: 生命の世界の GPU 版の描画です。数百本の木、数千の草、すべての動物を、影つきの立体として一度に描きます。
// ABOUTME: 動物の行動は数百匹どうしの順番のある計算なので CPU（model.ts）で行い、GPU は描くことだけに使います。
import type { Gpu } from '../core/gpu';
import { lookAt, multiply, orthographic, unit, type OrbitCamera, type Vec3 } from '../core/camera';
import { MAX_FOXES, MAX_RABBITS, SIZE, type Forest } from './model';
import { HALF, type Herd } from './look';
import { NOISE3_WGSL } from '../core/gpu';
import { PROPS } from './scenery';
import { VERTEX_FLOATS, broadleaf, flower, fox, pine, rabbit, rock, tuft } from './mesh';

const PER_CELL = 6;
const TUFTS = SIZE * SIZE * PER_CELL;
/** 調べている森の外側にも、景色として草を植える */
const OUTER = 7000;
const FLOWERS = 420;
const FIXED = PROPS.length + TUFTS + OUTER + FLOWERS;
/** 動物を細かい形で描く、カメラからの距離 */
const NEAR = 11;
const MOVING = MAX_RABBITS + MAX_FOXES;
const SHADOW = 2048;
const SUN: Vec3 = unit([-0.62, 0.56, 0.4]);

const SHARED = /* wgsl */ `
struct Scene { light: mat4x4f, sun: vec4f, show: vec4f }
struct Thing { place: vec4f, turn: vec4f }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> things: array<Thing>;
@group(1) @binding(2) var<storage, read> grass: array<f32>;
fn rotate(p: vec3f, t: vec4f) -> vec3f {
  // 動物は、かたむきのほかに、turn.w（負の数）に歩みの調子を持つ
  let q = vec3f(p.x * cos(t.y) - p.y * sin(t.y), p.x * sin(t.y) + p.y * cos(t.y), p.z);
  return vec3f(q.x * cos(t.x) - q.z * sin(t.x), q.y, q.x * sin(t.x) + q.z * cos(t.x));
}
fn walk(p: vec3f, t: vec4f) -> vec3f {
  if (t.w > -0.5 || t.z < 1.5) { return p; }
  let low = max(0.0, 0.34 - p.y);
  return p + vec3f(sin(t.w * 2.0 + select(0.0, 3.14159, p.x * p.z > 0.0)) * low * 0.42 * step(0.05, abs(p.z)), 0.0, 0.0);
}
// 草は、その場所の草の量に合わせて高さを変える。turn.w は、草なら場所の番号＋1
fn grown(p: vec3f, t: vec4f) -> vec3f {
  if (t.w < 0.5) { return p; }
  let g = grass[u32(t.w) - 1u];
  return p * vec3f(0.6 + 0.4 * g, max(0.0, g * 1.25 - 0.12), 0.6 + 0.4 * g);
}`;

const SHADOW_WGSL = SHARED.replaceAll('@group(1)', '@group(0)') + /* wgsl */ `
@vertex fn shadowVertex(@location(0) p: vec3f, @builtin(instance_index) n: u32) -> @builtin(position) vec4f {
  let t = things[n];
  return scene.light * vec4f(rotate(walk(grown(p, t.turn), t.turn), t.turn) * t.place.w + t.place.xyz, 1.0);
}`;

const DRAW = NOISE3_WGSL + SHARED + /* wgsl */ `
@group(1) @binding(3) var shadowMap: texture_depth_2d;
@group(1) @binding(4) var shadowSampler: sampler_comparison;
// 空の色。地平線は明るくかすみ、太陽のまわりはあたたかい
fn skyAt(d: vec3f) -> vec3f {
  let up = max(0.0, d.y); let toward = max(0.0, dot(normalize(vec3f(d.x, 0.0, d.z) + 1e-5), normalize(vec3f(scene.sun.x, 0.0, scene.sun.z))));
  let low = mix(vec3f(0.5, 0.66, 0.72), vec3f(0.95, 0.76, 0.5), toward * toward * 0.75);
  return mix(low, vec3f(0.09, 0.24, 0.48), 1.0 - exp(-up * 4.2)) + vec3f(1.0, 0.8, 0.5) * (pow(max(0.0, dot(d, scene.sun.xyz)), 350.0) * 6.0 + pow(max(0.0, dot(d, scene.sun.xyz)), 12.0) * 0.25);
}
fn lit(at: vec3f, n: vec3f) -> f32 {
  let p = scene.light * vec4f(at + n * scene.show.x * 1.6, 1.0);
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  // 画素ごとに向きを変えた点で調べ、影のふちをやわらかくする
  let turn = hash(at.xz * 91.7) * 6.283; var sum = 0.0;
  for (var k = 0; k < 9; k++) {
    let a = turn + f32(k) * 2.4; let r = sqrt((f32(k) + 0.5) / 9.0) * ${(2.4 / SHADOW).toFixed(6)};
    sum += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(cos(a), sin(a)) * r, p.z - 0.0009);
  }
  let edge = max(abs(p.x), abs(p.y));
  return mix(sum / 9.0, 1.0, smoothstep(0.86, 0.98, edge));
}
/** 直接の光・空の光・地面からの照り返し。through は、葉を通りぬける光の割合 */
fn shade(color: vec3f, at: vec3f, n: vec3f, through: f32, open: f32) -> vec3f {
  let to = normalize(frame.eye - at); let shadow = lit(at, n); let face = dot(n, scene.sun.xyz);
  let warm = vec3f(1.0, 0.86, 0.62) * 3.1;
  let direct = max(0.0, face) * shadow;
  let back = through * (max(0.0, -face) * 0.45 + pow(max(0.0, dot(-to, scene.sun.xyz)), 4.0) * 0.7) * mix(0.35, 1.0, shadow);
  let around = mix(vec3f(0.12, 0.12, 0.055), vec3f(0.3, 0.42, 0.56), n.y * 0.5 + 0.5) * open;
  let shown = color * (warm * (direct + back) + around);
  let away = length(frame.eye - at); let far = 1.0 - exp(-pow(max(0.0, away - 14.0) * 0.0105, 1.5));
  return mix(shown, skyAt(normalize(at - frame.eye) * vec3f(1.0, 0.0, 1.0)) * 0.86, far);
}
struct Solid { @builtin(position) position: vec4f, @location(0) at: vec3f, @location(1) n: vec3f, @location(2) color: vec3f, @location(3) own: vec3f, @location(4) @interpolate(flat) kind: vec2f }
@vertex fn solidVertex(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) color: vec3f, @builtin(instance_index) i: u32) -> Solid {
  let t = things[i]; let animal = t.turn.w < -0.5; let blade = t.turn.w > 0.5;
  var own = walk(grown(p, t.turn), t.turn);
  if (animal) {
    // 息づかい
    own += n * sin(frame.time * 3.1 + t.turn.z * 40.0 + t.place.x) * 0.004 * smoothstep(0.1, 0.25, p.y) * smoothstep(0.55, 0.4, p.y);
  }
  var at = rotate(own, t.turn) * t.place.w + t.place.xyz;
  if (!animal) {
    let gust = sin(frame.time * 1.5 + t.place.x * 0.45 + t.place.z * 0.3) + 0.5 * sin(frame.time * 3.7 + t.place.x * 1.7 + p.x * 3.0);
    at.x += gust * select(0.012 * p.y * p.y, 0.1 * own.y * own.y * 2.0, blade) * t.place.w * scene.show.y;
  }
  let shift = select(0.72 + 0.5 * t.turn.z, 0.86 + 0.28 * fract(t.turn.z * 2.0), animal);
  return Solid(frame.viewProjection * vec4f(at, 1.0), at, rotate(n, t.turn), color * shift, p, vec2f(f32(animal) + 2.0 * f32(blade), t.turn.z));
}
@fragment fn solidFragment(v: Solid) -> @location(0) vec4f {
  var n = normalize(v.n); var color = v.color; let to = normalize(frame.eye - v.at);
  if (v.kind.x > 1.5) {
    // 草。根もとは暗く、先は光を通す
    return vec4f(shade(color * vec3f(1.0 + 0.25 * noise(v.at.xz * 0.5), 1.0, 1.0), v.at, normalize(n + vec3f(0.0, 1.2, 0.0)), 0.75, 0.25 + 0.75 * smoothstep(0.0, 0.32, v.own.y)), 1.0);
  }
  if (v.kind.x > 0.5) {
    if (max(color.r, max(color.g, color.b)) > 1.5) { return vec4f(color * 0.6, 1.0); }
    // 毛なみ。体にそって流れるこまかい筋と、ふちのやわらかい光
    let hair = noise3(v.own * vec3f(38.0, 90.0, 90.0)) - 0.5; let clump = noise3(v.own * vec3f(14.0, 26.0, 26.0) + 9.0) - 0.5;
    let wet = 1.0 - smoothstep(0.02, 0.05, max(color.r, color.g));
    color *= 1.0 + (hair * 0.55 + clump * 0.4) * (1.0 - wet);
    n = normalize(n + (vec3f(noise3(v.own * 60.0), noise3(v.own * 60.0 + 30.0), noise3(v.own * 60.0 + 60.0)) - 0.5) * 0.5 * (1.0 - wet));
    let fuzz = pow(1.0 - max(0.0, dot(n, to)), 3.0);
    let gleam = pow(max(0.0, dot(n, normalize(to + scene.sun.xyz))), 60.0) * wet;
    let base = shade(color, v.at, n, 0.0, 0.45 + 0.55 * smoothstep(0.0, 0.3, v.own.y));
    return vec4f(base + color * fuzz * vec3f(1.0, 0.92, 0.8) * 0.55 * (1.0 - wet) + vec3f(0.8) * gleam, 1.0);
  }
  if (color.g > color.r * 1.25) {
    // 葉。小さな向きのちがいを足して、葉の重なりに見せる
    let q = v.own * 11.0; let leaf = vec3f(noise3(q), noise3(q + 30.0), noise3(q + 60.0)) - 0.5;
    let fine = vec3f(noise3(q * 2.7), noise3(q * 2.7 + 30.0), noise3(q * 2.7 + 60.0)) - 0.5;
    let gap = noise3(q * 0.9 + 5.0);
    n = normalize(n + leaf * 1.3 + fine * 1.1);
    color *= 0.55 + gap * 0.9;
    return vec4f(shade(color, v.at, n, 0.4, 0.35 + 0.65 * smoothstep(0.5, 2.4, v.own.y)), 1.0);
  }
  color *= 0.7 + 0.6 * noise3(v.own * vec3f(16.0, 5.0, 16.0));
  return vec4f(shade(color, v.at, n, 0.0, 0.7), 1.0);
}

struct Sky { @builtin(position) position: vec4f, @location(0) way: vec3f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> Sky {
  let c = corner(i);
  return Sky(vec4f(c, 1.0, 1.0), -cameraBack() + cameraRight() * (c.x + frame.shift) * 0.3764 * frame.aspect + cameraUp() * c.y * 0.3764);
}
@fragment fn skyFragment(v: Sky) -> @location(0) vec4f {
  let d = normalize(v.way); var color = skyAt(d);
  if (d.y > 0.0) {
    let p = d.xz / (d.y + 0.12); let puff = fbm3(vec3f(p * 0.9 + vec2f(frame.time * 0.004, 0.0), 2.0), 5);
    color = mix(color, vec3f(0.95, 0.86, 0.74), smoothstep(0.52, 0.76, puff) * smoothstep(0.02, 0.3, d.y) * 0.75);
  }
  // 遠くの山なみ。奥ほどかすむ
  let a = atan2(d.z, d.x);
  for (var k = 0; k < 3; k++) {
    let f = f32(k); let ridge = 0.105 - f * 0.026 + (fbm(vec2f(a * (3.0 + f * 1.6) + f * 9.0 + 20.0, f)) - 0.5) * (0.15 - f * 0.03);
    color = mix(color, mix(skyAt(vec3f(d.x, 0.0, d.z)), vec3f(0.12, 0.24, 0.2), 0.3 + f * 0.2), smoothstep(ridge + 0.002, ridge - 0.002, d.y));
  }
  return vec4f(color, 1.0);
}

struct Ground { @builtin(position) position: vec4f, @location(0) at: vec3f }
@vertex fn groundVertex(@builtin(vertex_index) i: u32) -> Ground {
  let c = corner(i) * 260.0;
  return Ground(frame.viewProjection * vec4f(c.x, 0.0, c.y, 1.0), vec3f(c.x, 0.0, c.y));
}
fn amount(p: vec2f) -> f32 {
  let g = clamp(p + ${HALF}.0 - 0.5, vec2f(0.0), vec2f(${SIZE - 1}.001 - 0.002));
  let i = vec2u(g); let f = fract(g); let k = i.y * ${SIZE}u + i.x;
  let right = min(i.x + 1u, ${SIZE - 1}u) - i.x; let down = (min(i.y + 1u, ${SIZE - 1}u) - i.y) * ${SIZE}u;
  return mix(mix(grass[k], grass[k + right], f.x), mix(grass[k + down], grass[k + down + right], f.x), f.y);
}
@fragment fn groundFragment(v: Ground) -> @location(0) vec4f {
  let p = v.at.xz; let near = 1.0 - smoothstep(14.0, 40.0, length(frame.eye - v.at));
  let out = max(abs(p.x), abs(p.y)) - ${HALF}.0;
  let g = mix(amount(p), 0.8, smoothstep(-0.3, 0.3, out));
  let grain = fbm(p * 7.0); let wide = fbm(p * 0.22 + 4.0);
  let soil = mix(vec3f(0.13, 0.075, 0.035), vec3f(0.27, 0.175, 0.09), grain) * (0.8 + 0.4 * noise(p * 23.0) * near);
  let green = mix(vec3f(0.032, 0.092, 0.016), vec3f(0.095, 0.19, 0.036), wide * 0.7 + grain * 0.45) * (0.75 + 0.5 * noise(p * 31.0) * near);
  var color = mix(soil, green, smoothstep(0.1, 0.6, g + (fbm(p * 2.6) - 0.5) * 0.45));
  // 調べている森のふち
  color = mix(color, vec3f(0.55, 0.5, 0.34), smoothstep(0.09, 0.04, abs(out)) * 0.45);
  let bump = vec2f(noise(p * 9.0), noise(p * 9.0 + 40.0)) - 0.5;
  return vec4f(shade(color, v.at, normalize(vec3f(bump.x * 0.5 * near, 1.0, bump.y * 0.5 * near)), 0.0, 0.8), 1.0);
}

struct Mark { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f }
@vertex fn markVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Mark {
  let t = things[n]; let c = corner(i); let isFox = t.turn.z > 1.5;
  let r = t.place.w * select(0.4, 0.62, isFox);
  let at = vec3f(t.place.x + c.x * r, 0.04, t.place.z + c.y * r);
  return Mark(frame.viewProjection * vec4f(at, 1.0), c, select(vec3f(0.34, 0.4, 0.44), vec3f(1.3, 0.42, 0.05), isFox));
}
@fragment fn markFragment(v: Mark) -> @location(0) vec4f {
  return vec4f(v.color * smoothstep(0.09, 0.0, abs(length(v.uv) - 0.88)) * 0.55, 0.0);
}`;

export async function createLifeGpu(gpu: Gpu) {
  const { device, buffer } = gpu;
  const { STORAGE, UNIFORM, COPY_DST, VERTEX } = GPUBufferUsage;
  const { VERTEX: V, FRAGMENT: F } = GPUShaderStage;
  const scene = buffer(96, UNIFORM | COPY_DST);
  const things = buffer((FIXED + MOVING) * 32, STORAGE | COPY_DST);
  const grass = buffer((SIZE * SIZE + 1) * 4, STORAGE | COPY_DST);
  const model = (data: Float32Array<ArrayBuffer>) => {
    const b = buffer(data.byteLength, VERTEX | COPY_DST);
    device.queue.writeBuffer(b, 0, data);
    return { buffer: b, count: data.length / VERTEX_FLOATS };
  };
  const shapes = {
    pine: model(pine()), broadleaf: model(broadleaf()), rock: model(rock()), tuft: model(tuft()), flower: model(flower()),
    rabbit: model(rabbit(false)), fox: model(fox(false)), nearRabbit: model(rabbit(true)), nearFox: model(fox(true)),
  };
  // 最後の一つは、森の外側の草の量
  device.queue.writeBuffer(grass, SIZE * SIZE * 4, new Float32Array([0.85]));

  // ---- 影 ----
  const shadowMap = device.createTexture({ size: [SHADOW, SHADOW], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
  const vertices: GPUVertexBufferLayout = {
    arrayStride: VERTEX_FLOATS * 4,
    attributes: [0, 1, 2].map((shaderLocation) => ({ shaderLocation, offset: shaderLocation * 12, format: 'float32x3' as const })),
  };
  const shadowLayout = gpu.bindings(['uniform', 'read', 'read'], V);
  const shadowGroup = gpu.bind(shadowLayout, [scene, things, grass]);
  const shadowModule = device.createShaderModule({ code: SHADOW_WGSL });
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      ...[1, 2].map((binding) => ({ binding, visibility: V | F, buffer: { type: 'read-only-storage' as const } })),
      { binding: 3, visibility: F, texture: { sampleType: 'depth' } },
      { binding: 4, visibility: F, sampler: { type: 'comparison' } },
    ],
  });
  const group = device.createBindGroup({
    layout, entries: [
      ...[scene, things, grass].map((b, binding) => ({ binding, resource: { buffer: b } })),
      { binding: 3, resource: shadowMap },
      { binding: 4, resource: device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }) },
    ],
  });
  const [shadow, solid, ground, mark, sky] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [shadowLayout] }),
      vertex: { module: shadowModule, entryPoint: 'shadowVertex', buffers: [vertices] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    gpu.draw({ code: DRAW, vertex: 'solidVertex', fragment: 'solidFragment', layout, buffers: [vertices], topology: 'triangle-list', depthWrite: true }),
    gpu.draw({ code: DRAW, vertex: 'groundVertex', fragment: 'groundFragment', layout, depthWrite: true }),
    gpu.draw({ code: DRAW, vertex: 'markVertex', fragment: 'markFragment', layout, blend: 'add' }),
    gpu.draw({ code: DRAW, vertex: 'skyVertex', fragment: 'skyFragment', layout, depthTest: false }),
  ]);

  // ---- 動かないもの。種類ごとに続けて並べる ----
  const sorted = [...PROPS].sort((a, b) => a.kind.localeCompare(b.kind));
  const fixed = new Float32Array(FIXED * 8);
  sorted.forEach((p, i) => fixed.set([p.x, 0, p.z, p.size, p.turn, 0, (i * 0.618) % 1, 0], i * 8));
  const plant = (i: number, x: number, z: number, size: number, cell: number) => fixed.set([x, 0, z, size, i * 2.4, 0, (i * 0.618) % 1, cell + 1], (sorted.length + i) * 8);
  for (let i = 0; i < TUFTS; i++) {
    const cell = Math.floor(i / PER_CELL), dx = (i * 0.7548776 + 0.13) % 1, dz = (i * 0.5698402 + 0.37) % 1;
    plant(i, (cell % SIZE) + dx - HALF, Math.floor(cell / SIZE) + dz - HALF, 0.62 + ((i * 0.382) % 1) * 0.5, cell);
  }
  for (let i = 0; i < OUTER; i++) {
    // 森のまわりを、外ほどまばらに回る
    const side = i % 4, along = ((i * 0.7548776) % 1) * (SIZE + 24) - HALF - 12, away = HALF + 0.2 + ((i * 0.5698402) % 1) ** 1.5 * 13;
    plant(TUFTS + i, side < 2 ? along : side === 2 ? away : -away, side === 0 ? away : side === 1 ? -away : along, 0.8 + ((i * 0.382) % 1) * 0.7, SIZE * SIZE);
  }
  for (let i = 0; i < FLOWERS; i++) {
    const patch = i % 21, j = Math.floor(i / 21), a = j * 2.4 + patch, r = 0.42 * Math.sqrt(j + 0.5);
    plant(TUFTS + OUTER + i, ((patch * 0.7548776 + 0.2) % 1 - 0.5) * 44 + Math.cos(a) * r, ((patch * 0.5698402 + 0.6) % 1 - 0.5) * 44 + Math.sin(a) * r, 0.8, SIZE * SIZE);
  }
  device.queue.writeBuffer(things, 0, fixed);
  const groups = (['broadleaf', 'pine', 'rock'] as const).map((kind) => ({ shape: shapes[kind], first: sorted.findIndex((p) => p.kind === kind), count: sorted.filter((p) => p.kind === kind).length }));
  groups.push({ shape: shapes.tuft, first: sorted.length, count: TUFTS + OUTER }, { shape: shapes.flower, first: sorted.length + TUFTS + OUTER, count: FLOWERS });
  const values = new Float32Array(24);
  values.set(SUN, 16);

  return {
    draw(camera: OrbitCamera, seconds: number, forest: Forest, herd: Herd, effect: boolean, bare: boolean) {
      if (gpu.closed) return;
      // 寄っているときは、影を写す範囲をせまくして細かくする
      const half = Math.min(31, Math.max(4.5, camera.distance * 1.25)), grid = half / 64;
      const middle = camera.target.map((v, i) => (i === 1 ? 0 : Math.round(v / grid) * grid)) as Vec3;
      values.set(multiply(orthographic(half, 1, 120), lookAt(SUN.map((v, i) => middle[i] + v * 60) as Vec3, middle)));
      values[20] = (half * 2) / SHADOW;
      values[21] = effect ? 1 : 0;
      device.queue.writeBuffer(scene, 0, values);
      device.queue.writeBuffer(grass, 0, forest.grass as Float32Array<ArrayBuffer>);
      const eye = camera.eye, close = (s: Herd['seen'][number]) => (Math.hypot(s.x - eye[0], eye[1], s.z - eye[2]) < NEAR ? 0 : 1);
      const lists = [0, 1, 2, 3].map((k) => herd.seen.filter((s) => (s.fox ? 2 : 0) + close(s) === k)), seen = lists.flat();
      const data = new Float32Array(Math.max(1, seen.length) * 8);
      // turn.z は一匹ごとの明るさで、種類の目印も兼ねる。キツネだけ1.5より大きい
      seen.forEach((s, i) => data.set([s.x, s.hop * s.size, s.z, s.size, s.way, s.tilt || 0.001, (s.fox ? 1.55 : 0.05) + s.tone * 0.4, -1 - s.beat], i * 8));
      device.queue.writeBuffer(things, FIXED * 32, data);
      let first = FIXED;
      const moving = [shapes.nearRabbit, shapes.rabbit, shapes.nearFox, shapes.fox].map((shape, k) => {
        const g = { shape, first, count: lists[k].length };
        first += lists[k].length;
        return g;
      });
      const all = [...groups, ...moving].filter((g) => g.count > 0);
      const show = (pass: GPURenderPassEncoder, list: typeof all) => list.forEach(({ shape, first, count }) => {
        pass.setVertexBuffer(0, shape.buffer);
        pass.draw(shape.count, count, 0, first);
      });
      gpu.render(camera, seconds, { clear: [0.4, 0.55, 0.6], bloom: 0.16, exposure: 0.72 }, (pass) => {
        pass.setBindGroup(1, group);
        pass.setPipeline(sky);
        pass.draw(4);
        pass.setPipeline(ground);
        pass.draw(4);
        pass.setPipeline(solid);
        show(pass, all);
        if (effect && !bare && seen.length) {
          pass.setPipeline(mark);
          pass.draw(4, seen.length, 0, FIXED);
        }
      }, (encoder) => {
        const pass = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowMap, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        pass.setPipeline(shadow);
        pass.setBindGroup(0, shadowGroup);
        show(pass, all);
        pass.end();
      });
    },
  };
}
