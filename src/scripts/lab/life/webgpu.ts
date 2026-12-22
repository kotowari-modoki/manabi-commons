// ABOUTME: 生命の世界の GPU 版の描画です。数百本の木、数千の草、すべての動物を、影つきの立体として一度に描きます。
// ABOUTME: 動物の行動は数百匹どうしの順番のある計算なので CPU（model.ts）で行い、GPU は描くことだけに使います。
import type { Gpu } from '../core/gpu';
import { lookAt, multiply, orthographic, unit, type OrbitCamera, type Vec3 } from '../core/camera';
import { MAX_FOXES, MAX_RABBITS, SIZE, type Forest } from './model';
import { HALF, type Herd } from './look';
import { PROPS } from './scenery';
import { VERTEX_FLOATS, broadleaf, fox, pine, rabbit, rock, tuft } from './mesh';

const TUFTS = SIZE * SIZE * 2;
const FIXED = PROPS.length + TUFTS;
const MOVING = MAX_RABBITS + MAX_FOXES;
const SHADOW = 2048;
const SUN: Vec3 = unit([-0.55, 0.72, 0.42]);

const SHARED = /* wgsl */ `
struct Scene { light: mat4x4f, sun: vec4f, show: vec4f }
struct Thing { place: vec4f, turn: vec4f }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> things: array<Thing>;
@group(1) @binding(2) var<storage, read> grass: array<f32>;
fn rotate(p: vec3f, t: vec4f) -> vec3f {
  let q = vec3f(p.x * cos(t.y) - p.y * sin(t.y), p.x * sin(t.y) + p.y * cos(t.y), p.z);
  return vec3f(q.x * cos(t.x) - q.z * sin(t.x), q.y, q.x * sin(t.x) + q.z * cos(t.x));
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
  return scene.light * vec4f(rotate(grown(p, t.turn), t.turn) * t.place.w + t.place.xyz, 1.0);
}`;

const DRAW = SHARED + /* wgsl */ `
@group(1) @binding(3) var shadowMap: texture_depth_2d;
@group(1) @binding(4) var shadowSampler: sampler_comparison;
const FOG = vec3f(0.2, 0.36, 0.4);
fn lit(at: vec3f, n: vec3f) -> f32 {
  let p = scene.light * vec4f(at + n * 0.06, 1.0);
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    sum += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(f32(x), f32(y)) * ${1.1 / SHADOW}, p.z - 0.0012);
  } }
  let inside = f32(all(abs(p.xy) < vec2f(0.99)));
  return mix(1.0, sum / 9.0, inside);
}
fn shade(color: vec3f, at: vec3f, n: vec3f) -> vec3f {
  let direct = max(0.0, dot(n, scene.sun.xyz)) * lit(at, n);
  let light = vec3f(1.0, 0.92, 0.74) * direct * 1.75 + mix(vec3f(0.08, 0.1, 0.06), vec3f(0.17, 0.25, 0.33), n.y * 0.5 + 0.5);
  let far = 1.0 - exp(-pow(max(0.0, length(frame.eye - at) - 30.0) * 0.02, 1.6));
  return mix(color * light, FOG, far);
}
struct Solid { @builtin(position) position: vec4f, @location(0) at: vec3f, @location(1) n: vec3f, @location(2) color: vec3f }
@vertex fn solidVertex(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) color: vec3f, @builtin(instance_index) i: u32) -> Solid {
  let t = things[i];
  var at = rotate(grown(p, t.turn), t.turn) * t.place.w + t.place.xyz;
  // 木の葉と草を、風で少しゆらす
  let sway = sin(frame.time * 1.3 + t.place.x * 0.5 + t.place.z * 0.3) * 0.022 * p.y * p.y * t.place.w * step(t.turn.y, 0.0001) * step(-0.0001, t.turn.y) * scene.show.y;
  at.x += sway;
  return Solid(frame.viewProjection * vec4f(at, 1.0), at, rotate(n, t.turn), color * (0.88 + 0.24 * t.turn.z));
}
@fragment fn solidFragment(v: Solid) -> @location(0) vec4f { return vec4f(shade(v.color, v.at, normalize(v.n)), 1.0); }

struct Ground { @builtin(position) position: vec4f, @location(0) at: vec3f }
@vertex fn groundVertex(@builtin(vertex_index) i: u32) -> Ground {
  let c = corner(i) * 160.0;
  return Ground(frame.viewProjection * vec4f(c.x, 0.0, c.y, 1.0), vec3f(c.x, 0.0, c.y));
}
fn amount(p: vec2f) -> f32 {
  let g = clamp(p + ${HALF}.0 - 0.5, vec2f(0.0), vec2f(${SIZE - 1}.001 - 0.002));
  let i = vec2u(g); let f = fract(g); let k = i.y * ${SIZE}u + i.x;
  let right = min(i.x + 1u, ${SIZE - 1}u) - i.x; let down = (min(i.y + 1u, ${SIZE - 1}u) - i.y) * ${SIZE}u;
  return mix(mix(grass[k], grass[k + right], f.x), mix(grass[k + down], grass[k + down + right], f.x), f.y);
}
// 六角形のタイル。xy は中心、z はふちまでの近さ
fn hexagon(p: vec2f) -> vec3f {
  let s = vec2f(1.0, 1.7320508);
  let a = (fract(p / s) - 0.5) * s; let b = (fract((p - s * 0.5) / s) - 0.5) * s;
  let g = select(b, a, dot(a, a) < dot(b, b));
  let q = abs(g);
  return vec3f(p - g, max(dot(q, s * 0.5), q.x) * 2.0);
}
@fragment fn groundFragment(v: Ground) -> @location(0) vec4f {
  let p = v.at.xz;
  let h = hexagon(p / 2.6);
  let out = max(abs(p.x), abs(p.y)) - ${HALF}.0;
  let g = mix(amount(p), 0.75, smoothstep(-0.3, 0.3, out));
  let soil = mix(vec3f(0.24, 0.13, 0.06), vec3f(0.31, 0.19, 0.085), noise(p * 2.0));
  let green = mix(vec3f(0.045, 0.17, 0.028), vec3f(0.075, 0.24, 0.04), hash(h.xy) * 0.6 + noise(p * 0.7) * 0.4);
  var color = mix(soil, green, smoothstep(0.08, 0.62, g + (noise(p * 5.0) - 0.5) * 0.16));
  let blur = fwidth(h.z);
  color *= 1.0 - 0.38 * smoothstep(0.965 - blur, 0.985 + blur, h.z) * (1.0 - smoothstep(0.02, 0.16, blur));
  // 調べている森のふち
  color = mix(color, vec3f(0.85, 0.8, 0.55), smoothstep(0.1, 0.05, abs(out)) * 0.6);
  return vec4f(shade(color, v.at, vec3f(0.0, 1.0, 0.0)), 1.0);
}

struct Mark { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f }
@vertex fn markVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Mark {
  let t = things[n]; let c = corner(i); let isFox = t.turn.z > 1.5;
  let r = t.place.w * select(0.4, 0.62, isFox);
  let at = vec3f(t.place.x + c.x * r, 0.04, t.place.z + c.y * r);
  return Mark(frame.viewProjection * vec4f(at, 1.0), c, select(vec3f(0.3, 0.38, 0.46), vec3f(1.6, 0.5, 0.05), isFox));
}
@fragment fn markFragment(v: Mark) -> @location(0) vec4f {
  return vec4f(v.color * smoothstep(0.16, 0.0, abs(length(v.uv) - 0.84)) * 0.8, 0.0);
}`;

export async function createLifeGpu(gpu: Gpu) {
  const { device, buffer } = gpu;
  const { STORAGE, UNIFORM, COPY_DST, VERTEX } = GPUBufferUsage;
  const { VERTEX: V, FRAGMENT: F } = GPUShaderStage;
  const scene = buffer(96, UNIFORM | COPY_DST);
  const things = buffer((FIXED + MOVING) * 32, STORAGE | COPY_DST);
  const grass = buffer(SIZE * SIZE * 4, STORAGE | COPY_DST);
  const model = (data: Float32Array<ArrayBuffer>) => {
    const b = buffer(data.byteLength, VERTEX | COPY_DST);
    device.queue.writeBuffer(b, 0, data);
    return { buffer: b, count: data.length / VERTEX_FLOATS };
  };
  const shapes = { pine: model(pine()), broadleaf: model(broadleaf()), rock: model(rock()), tuft: model(tuft()), rabbit: model(rabbit()), fox: model(fox()) };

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
  const [shadow, solid, ground, mark] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [shadowLayout] }),
      vertex: { module: shadowModule, entryPoint: 'shadowVertex', buffers: [vertices] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    }),
    gpu.draw({ code: DRAW, vertex: 'solidVertex', fragment: 'solidFragment', layout, buffers: [vertices], topology: 'triangle-list', depthWrite: true }),
    gpu.draw({ code: DRAW, vertex: 'groundVertex', fragment: 'groundFragment', layout, depthWrite: true }),
    gpu.draw({ code: DRAW, vertex: 'markVertex', fragment: 'markFragment', layout, blend: 'add' }),
  ]);

  // ---- 動かないもの。種類ごとに続けて並べる ----
  const sorted = [...PROPS].sort((a, b) => a.kind.localeCompare(b.kind));
  const fixed = new Float32Array(FIXED * 8);
  sorted.forEach((p, i) => fixed.set([p.x, 0, p.z, p.size, p.turn, 0, (i * 0.618) % 1, 0], i * 8));
  for (let i = 0; i < TUFTS; i++) {
    const cell = i >> 1, dx = (i * 0.7548776 + 0.13) % 1, dz = (i * 0.5698402 + 0.37) % 1;
    fixed.set([(cell % SIZE) + dx - HALF, 0, Math.floor(cell / SIZE) + dz - HALF, 0.85, i * 2.4, 0, (i * 0.618) % 1, cell + 1], (sorted.length + i) * 8);
  }
  device.queue.writeBuffer(things, 0, fixed);
  const groups = (['broadleaf', 'pine', 'rock'] as const).map((kind) => ({ shape: shapes[kind], first: sorted.findIndex((p) => p.kind === kind), count: sorted.filter((p) => p.kind === kind).length }));
  groups.push({ shape: shapes.tuft, first: sorted.length, count: TUFTS });
  const light = multiply(orthographic(29, 1, 90), lookAt(SUN.map((v) => v * 45) as Vec3, [0, 0, 0]));
  const values = new Float32Array(24);
  values.set(light);
  values.set(SUN, 16);

  return {
    draw(camera: OrbitCamera, seconds: number, forest: Forest, herd: Herd, effect: boolean) {
      if (gpu.closed) return;
      values[21] = effect ? 1 : 0;
      device.queue.writeBuffer(scene, 0, values);
      device.queue.writeBuffer(grass, 0, forest.grass as Float32Array<ArrayBuffer>);
      const { seen } = herd, data = new Float32Array(Math.max(1, seen.length) * 8);
      seen.forEach((s, i) => data.set([s.x, s.hop * s.size, s.z, s.size, s.way, s.tilt || 0.001, s.fox ? 1.6 : 0.5, 0], i * 8));
      // 色の明るさ（turn.z）は種類の目印も兼ねる。キツネだけ1.5より大きい
      device.queue.writeBuffer(things, FIXED * 32, data);
      const rabbits = forest.rabbits.length, moving = [
        { shape: shapes.rabbit, first: FIXED, count: rabbits }, { shape: shapes.fox, first: FIXED + rabbits, count: forest.foxes.length },
      ];
      const all = [...groups, ...moving].filter((g) => g.count > 0);
      const show = (pass: GPURenderPassEncoder, list: typeof all) => list.forEach(({ shape, first, count }) => {
        pass.setVertexBuffer(0, shape.buffer);
        pass.draw(shape.count, count, 0, first);
      });
      gpu.render(camera, seconds, { clear: [0.2, 0.36, 0.4], bloom: 0.12, exposure: 0.78 }, (pass) => {
        pass.setBindGroup(1, group);
        pass.setPipeline(ground);
        pass.draw(4);
        pass.setPipeline(solid);
        show(pass, all);
        if (effect && seen.length) {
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
