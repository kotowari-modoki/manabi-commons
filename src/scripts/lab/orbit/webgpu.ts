// ABOUTME: 宇宙の世界の GPU 版です。約2万個の小惑星の動きを compute shader で計算し、太陽・惑星・通った道といっしょに描きます。
// ABOUTME: 太陽と惑星の動きは、精度の要る計算なので CPU（model.ts）で行い、その位置を小惑星の計算に渡します。
import type { Gpu } from '../core/gpu';
import type { OrbitCamera, Vec3 } from '../core/camera';
import { DT, DUST_EVERY, DUST_SOFTENING, G, createDust, theoryPath, type System } from './model';
import { MAP_HEIGHT, MAP_WIDTH, drawEarth, packEarth } from './earth';
import { PLANETS_WGSL } from './planets';
import { DUST, LOOKS, SUN_SIZE, TRAIL, arrows, toWorld, type Trails } from './look';

const MAX_BODIES = 8;
const MAX_STEPS = 32;
const STRIDE = 256;
/** 一つの天体につき、シェーダーへ渡す数 */
const BODY = 20;
const MAX_LINES = (MAX_BODIES + 1) * TRAIL + 300;

const COMPUTE = /* wgsl */ `
struct Params { bodies: array<vec4f, ${MAX_BODIES}>, count: u32, a: u32, b: u32, c: u32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> dust: array<vec4f>;
const DT = ${DT * DUST_EVERY};
// model.ts の stepDust と同じ式
@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${DUST}u) { return; }
  var d = dust[id.x];
  let p = d.xy + d.zw * DT * 0.5;
  var pull = vec2f(0.0);
  for (var j = 0u; j < params.count; j++) {
    let to = params.bodies[j].xy - p;
    let r2 = dot(to, to) + ${DUST_SOFTENING};
    pull += to * params.bodies[j].z / (r2 * sqrt(r2));
  }
  let v = d.zw + pull * DT;
  dust[id.x] = vec4f(p + v * DT * 0.5, v);
}`;

const DRAW = /* wgsl */ `
// air.w は軸のかたむき、b.w は回る速さ、spin は（最初の向き、輪があるか）
struct Body { place: vec4f, a: vec4f, b: vec4f, air: vec4f, spin: vec4f }
struct Scene { sun: vec4f, bodies: array<Body, ${MAX_BODIES}> }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> dust: array<vec4f>;
// 点（xyz と太さ）と色（rgb とつながり）の組
@group(1) @binding(2) var<storage, read> lines: array<vec4f>;
@group(1) @binding(3) var<storage, read> earth: array<u32>;
${PLANETS_WGSL}

// ---- 星とガス ----
struct Sky { @builtin(position) position: vec4f, @location(0) way: vec3f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> Sky {
  let c = corner(i);
  let way = -cameraBack() + cameraRight() * (c.x + frame.shift) * 0.3764 * frame.aspect + cameraUp() * c.y * 0.3764;
  return Sky(vec4f(c, 1.0, 1.0), way);
}
@fragment fn skyFragment(v: Sky) -> @location(0) vec4f {
  let d = normalize(v.way);
  // 天の川のような帯。こまかい星の集まりを、暗いちりの筋が横切る
  let axis = normalize(vec3f(0.35, 0.8, 0.45));
  let high = dot(d, axis); let band = exp(-high * high * 9.0);
  let cloud = fbm3(d * 3.2, 5); let dark = smoothstep(0.44, 0.62, fbm3(d * 5.5 + 9.0, 5));
  var color = vec3f(0.0016, 0.0023, 0.0055) + vec3f(0.0025, 0.004, 0.011) * smoothstep(0.35, 0.7, fbm3(d * 1.3 + 3.0, 3));
  color += band * smoothstep(0.3, 0.75, cloud) * (1.0 - dark * 0.85) * mix(vec3f(0.016, 0.022, 0.042), vec3f(0.045, 0.03, 0.024), exp(-high * high * 50.0));
  // 星。明るい星ほど少ない
  for (var k = 0; k < 4; k++) {
    let size = 45.0 + f32(k) * 62.0; let q = d * size;
    let cell = floor(q); let h = hash3(cell + f32(k) * 13.0);
    if (h < 0.994 - band * 0.012 * f32(k)) { continue; }
    let shift = vec3f(hash3(cell + 5.0), hash3(cell + 8.0), hash3(cell + 3.0)) * 0.5 + 0.25;
    let off = length(fract(q) - shift) / size; let power = pow(hash3(cell + 21.0), 14.0) * 3.2 + 0.1;
    let wide = max(0.0008, 1.1 / frame.size.y);
    color += mix(vec3f(1.0, 0.76, 0.56), vec3f(0.66, 0.8, 1.0), hash3(cell + 31.0)) * exp(-off * off / (wide * wide) * 1.6) * power;
  }
  return vec4f(color, 1.0);
}

// ---- 太陽 ----
struct Ball { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) n: u32 }
@vertex fn glowVertex(@builtin(vertex_index) i: u32) -> Ball {
  let c = corner(i); let r = scene.sun.x * 9.0;
  return Ball(frame.viewProjection * vec4f((cameraRight() * c.x + cameraUp() * c.y) * r, 1.0), c, 0u);
}
@fragment fn glowFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv); let a = atan2(v.uv.y, v.uv.x);
  let rays = 0.62 + 0.38 * noise(vec2f(a * 7.0, frame.time * 0.12)) + 0.5 * pow(abs(cos(a * 3.0 + 0.4)), 24.0);
  let glow = exp(-r * 6.5) * 1.5 * rays + 0.012 / (r * r + 0.02) * (1.0 - r);
  return vec4f(vec3f(1.0, 0.44, 0.1) * glow * smoothstep(1.0, 0.55, r), 0.0);
}
// ---- 小惑星 ----
@vertex fn dustVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let d = dust[n]; let h = hash(vec2f(f32(n), 3.0));
  let at = vec3f(d.x - scene.sun.y, (hash(vec2f(f32(n), 8.0)) - 0.5) * 0.12, -(d.y - scene.sun.z));
  let depth = -(frame.view * vec4f(at, 1.0)).z;
  let r = max(mix(0.003 + 0.007 * h * h * h, 0.0016 + 0.002 * h, scene.sun.w), depth * 0.0009);
  let c = corner(i);
  return Ball(frame.viewProjection * vec4f(at + (cameraRight() * c.x + cameraUp() * c.y) * r, 1.0), c, n);
}
@fragment fn dustFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  if (r > 1.0) { discard; }
  let h = hash(vec2f(f32(v.n), 21.0));
  return vec4f(mix(vec3f(0.42, 0.3, 0.2), vec3f(0.35, 0.4, 0.48), h) * (1.0 - r * r) * mix(0.5, 0.16, scene.sun.w), 0.0);
}

// ---- 線と矢印 ----
struct Line { @builtin(position) position: vec4f, @location(0) side: f32, @location(1) color: vec3f }
@vertex fn lineVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Line {
  let a = lines[n * 2u]; let b = lines[n * 2u + 2u]; let k = i >> 1u;
  let p = select(a, b, k == 1u); let color = lines[(n + k) * 2u + 1u];
  let side = f32(i & 1u) * 2.0 - 1.0;
  let depth = -(frame.view * vec4f(p.xyz, 1.0)).z;
  let across = normalize(cross(b.xyz - a.xyz, frame.eye - p.xyz) + vec3f(1e-7));
  let wide = p.w * depth * lines[n * 2u + 1u].w;
  return Line(frame.viewProjection * vec4f(p.xyz + across * side * wide, 1.0), side, color.xyz);
}
@fragment fn lineFragment(v: Line) -> @location(0) vec4f { return vec4f(v.color * (1.0 - v.side * v.side), 0.0); }`;

export async function createOrbitGpu(gpu: Gpu) {
  const { device, buffer } = gpu;
  const { STORAGE, UNIFORM, COPY_DST } = GPUBufferUsage;
  const params = buffer(STRIDE * MAX_STEPS, UNIFORM | COPY_DST);
  const dust = buffer(DUST * 16, STORAGE | COPY_DST);
  const lines = buffer((MAX_LINES + 1) * 32, STORAGE | COPY_DST);
  const scene = buffer(16 + MAX_BODIES * BODY * 4, UNIFORM | COPY_DST);
  const earth = buffer(MAP_WIDTH * MAP_HEIGHT * 4, STORAGE | COPY_DST);
  device.queue.writeBuffer(earth, 0, packEarth(drawEarth()));
  const layout = gpu.bindings(['dynamic', 'write'], GPUShaderStage.COMPUTE);
  const group = gpu.bind(layout, [{ buffer: params, size: MAX_BODIES * 16 + 16 }, dust]);
  const sceneLayout = gpu.bindings(['uniform', 'read', 'read', 'read'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const sceneGroup = gpu.bind(sceneLayout, [scene, dust, lines, earth]);
  const picture = (name: string, extra = {}) => gpu.draw({ code: DRAW, vertex: `${name}Vertex`, fragment: `${name}Fragment`, layout: sceneLayout, ...extra });
  const [step, sky, glow, sun, planet, ring, rocks, line] = await Promise.all([
    gpu.compute(COMPUTE, 'step', layout), picture('sky', { depthTest: false }), picture('glow', { blend: 'add' }),
    picture('sun', { blend: 'over', depthWrite: true }), picture('planet', { blend: 'over', depthWrite: true }), picture('ring', { blend: 'over' }),
    picture('dust', { blend: 'add' }), picture('line', { blend: 'add' }),
  ]);

  return {
    restart(system: System) {
      if (!gpu.closed) device.queue.writeBuffer(dust, 0, createDust(DUST, system.input.sun) as Float32Array<ArrayBuffer>);
    },
    /** 天体の位置の記録 bodies（一回ごとに [x, y, G×質量, 0] の並び）に合わせて、小惑星を進める */
    step(bodies: Float32Array[], count: number) {
      if (gpu.closed || !bodies.length) return;
      const steps = bodies.slice(-MAX_STEPS), data = new ArrayBuffer(STRIDE * steps.length);
      steps.forEach((b, i) => {
        new Float32Array(data, i * STRIDE, b.length).set(b);
        new Uint32Array(data, i * STRIDE + MAX_BODIES * 16, 1)[0] = count;
      });
      device.queue.writeBuffer(params, 0, data);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      pass.setPipeline(step);
      steps.forEach((_, i) => {
        pass.setBindGroup(0, group, [i * STRIDE]);
        pass.dispatchWorkgroups(Math.ceil(DUST / 64));
      });
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
    draw(camera: OrbitCamera, seconds: number, system: System, trails: Trails, effect: boolean, bare: boolean) {
      if (gpu.closed) return;
      const values = new Float32Array(4 + MAX_BODIES * BODY);
      values.set([SUN_SIZE * Math.cbrt(system.input.sun), system.place[0], system.place[1], bare ? 1 : 0]);
      // 遠くから見ているときは、惑星を少し大きく描く
      const grown = Math.min(1.7, Math.max(1, camera.distance / 2.6));
      const hidden = system.outcome === 'collided';
      system.kinds.forEach((kind, i) => {
        const look = LOOKS[kind.id], { x, y } = system.around(i + 1);
        values.set([...toWorld(x, y), i === 0 && hidden ? 0 : look.size * grown, ...look.a, look.kind, ...look.b, look.spin, ...look.air, (look.tilt * Math.PI) / 180, kind.id === 'jupiter' ? 3.4 : i * 1.7, look.ring ? 1 : 0, 0, 0], 4 + i * BODY);
      });
      device.queue.writeBuffer(scene, 0, values);

      const data = new Float32Array((MAX_LINES + 1) * 8);
      let n = 0;
      // 最後の点のつながりを0にすると、次の線とは結ばれない
      const add = (points: Vec3[], width: number, color: (k: number) => number[], joined: (i: number) => boolean = () => true) => points.forEach((p, i) => {
        if (n < MAX_LINES) data.set([...p, width, ...color(i / Math.max(1, points.length - 1)), i < points.length - 1 && joined(i) ? 1 : 0], n++ * 8);
      });
      if (!bare) trails.past.forEach((points, i) => add(points, 0.0014, () => [0.42, 0.3, 0.62].map((c) => c * (i ? 0.3 : 0.6))));
      if (!bare) trails.lines.forEach((points, i) => {
        const now = system.around(i + 1);
        add([...points, toWorld(now.x, now.y)], i === 0 ? 0.0022 : 0.0014, (k) => (i === 0 ? [0.25, 0.62, 1.1] : [0.42, 0.34, 0.2]).map((c) => c * (0.12 + 0.88 * k)));
      });
      if (effect && !bare) {
        add(theoryPath(system.input).map(([x, y]) => toWorld(x, y)), 0.0014, () => [0.7, 0.75, 0.8], (i) => i % 4 < 2);
        if (!hidden) for (const { from, to, color } of arrows(system)) {
          const way = to.map((v, i) => v - from[i]) as Vec3, length = Math.hypot(...way) || 1, unit = way.map((v) => v / length);
          const wing = (s: number): Vec3 => [to[0] - unit[0] * 0.09 - unit[2] * 0.05 * s, 0, to[2] - unit[2] * 0.09 + unit[0] * 0.05 * s];
          add([from, to], 0.0032, () => color);
          add([wing(1), to, wing(-1)], 0.0032, () => color);
        }
      }
      device.queue.writeBuffer(lines, 0, data, 0, (n + 1) * 8);
      gpu.render(camera, seconds, { clear: [0, 0, 0], bloom: 0.5, exposure: 1.15 }, (pass) => {
        pass.setBindGroup(1, sceneGroup);
        const show = (pipeline: GPURenderPipeline, instances = 1) => {
          pass.setPipeline(pipeline);
          pass.draw(4, instances);
        };
        show(sky);
        show(sun);
        show(planet, system.kinds.length);
        show(rocks, DUST);
        show(line, Math.max(1, n - 1));
        show(ring, system.kinds.length);
        show(glow);
      });
    },
  };
}
