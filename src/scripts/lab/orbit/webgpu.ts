// ABOUTME: 宇宙の世界の GPU 版です。約2万個の小惑星の動きを compute shader で計算し、太陽・惑星・通った道といっしょに描きます。
// ABOUTME: 太陽と惑星の動きは、精度の要る計算なので CPU（model.ts）で行い、その位置を小惑星の計算に渡します。
import type { Gpu } from '../core/gpu';
import type { OrbitCamera, Vec3 } from '../core/camera';
import { DT, DUST_EVERY, DUST_SOFTENING, G, createDust, theoryPath, type System } from './model';
import { DUST, LOOKS, SUN_SIZE, TRAIL, arrows, toWorld, type Trails } from './look';

const MAX_BODIES = 8;
const MAX_STEPS = 32;
const STRIDE = 256;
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
struct Body { place: vec4f, a: vec4f, b: vec4f }
struct Scene { sun: vec4f, bodies: array<Body, ${MAX_BODIES}> }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> dust: array<vec4f>;
// 点（xyz と太さ）と色（rgb とつながり）の組
@group(1) @binding(2) var<storage, read> lines: array<vec4f>;

// ---- 星とガス ----
struct Sky { @builtin(position) position: vec4f, @location(0) way: vec3f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> Sky {
  let c = corner(i);
  let way = -cameraBack() + cameraRight() * c.x * 0.3764 * frame.aspect + cameraUp() * c.y * 0.3764;
  return Sky(vec4f(c, 1.0, 1.0), way);
}
@fragment fn skyFragment(v: Sky) -> @location(0) vec4f {
  let d = normalize(v.way);
  // 天の川のような帯を、いくつかの細かさの雲を重ねて作る
  let axis = normalize(vec3f(0.35, 0.8, 0.45));
  let band = exp(-pow(dot(d, axis) * 2.3, 2.0));
  let q = vec2f(atan2(d.z, d.x) * 1.6, d.y * 3.0);
  let cloud = fbm(q * 1.6 + vec2f(fbm(q * 2.4) * 1.4, 3.0));
  let dark = smoothstep(0.42, 0.75, fbm(q * 3.1 + 9.0));
  var color = vec3f(0.0035, 0.005, 0.011);
  color += (band + 0.25) * 2.6 * pow(cloud, 2.6) * (vec3f(0.03, 0.075, 0.12) + vec3f(0.17, 0.075, 0.035) * smoothstep(0.35, 0.7, fbm(q * 1.1 + 4.0))) * (1.0 - dark * 0.75);
  for (var k = 0; k < 3; k++) {
    let size = 60.0 + f32(k) * 70.0;
    let cell = floor(d * size); let f = fract(d * size) - 0.5;
    let h = hash(cell.xy + cell.z * 17.3 + f32(k) * 5.0);
    if (h > 0.985) {
      let shift = vec3f(hash(cell.yz), hash(cell.zx), hash(cell.xy)) * 0.5 - 0.25;
      let glow = exp(-dot(f - shift, f - shift) * 160.0);
      color += mix(vec3f(1.0, 0.75, 0.55), vec3f(0.65, 0.8, 1.0), hash(cell.xz)) * glow * (0.3 + 1.6 * pow(fract(h * 977.0), 6.0));
    }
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
@vertex fn sunVertex(@builtin(vertex_index) i: u32) -> Ball {
  let c = corner(i);
  return Ball(frame.viewProjection * vec4f((cameraRight() * c.x + cameraUp() * c.y) * scene.sun.x, 1.0), c, 0u);
}
@fragment fn sunFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  if (r > 1.0) { discard; }
  let z = sqrt(1.0 - r * r);
  let boil = fbm(v.uv / (0.35 + z) * 5.0 + frame.time * 0.06);
  let edge = 1.0 - smoothstep(0.92, 1.0, r);
  return vec4f(mix(vec3f(2.6, 0.75, 0.12), vec3f(3.4, 2.5, 1.35), z * (0.55 + boil * 0.7)) * edge, edge);
}

// ---- 惑星 ----
@vertex fn planetVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let b = scene.bodies[n]; let c = corner(i) * 1.03;
  return Ball(frame.viewProjection * vec4f(b.place.xyz + (cameraRight() * c.x + cameraUp() * c.y) * b.place.w, 1.0), c, n);
}
@fragment fn planetFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  if (r > 1.0) { discard; }
  let b = scene.bodies[v.n];
  let n = cameraRight() * v.uv.x + cameraUp() * v.uv.y + cameraBack() * sqrt(1.0 - r * r);
  let axis = normalize(vec3f(0.25, 1.0, 0.12));
  let turn = frame.time * 0.35;
  let side = normalize(cross(axis, vec3f(cos(turn), 0.0, sin(turn)))); let front = cross(side, axis);
  let at = vec2f(atan2(dot(n, side), dot(n, front)), dot(n, axis));
  var k = fbm(at * vec2f(2.2, 5.0) + 3.0);
  if (b.a.w > 0.5) { k = 0.5 + 0.5 * sin(at.y * 17.0 + fbm(at * vec2f(1.3, 9.0)) * 3.6); }
  if (b.a.w > 1.5) { k = smoothstep(0.47, 0.53, fbm(at * vec2f(1.4, 2.6) + 7.0)); }
  var color = mix(b.a.xyz, b.b.xyz, k);
  if (b.a.w > 1.5) { color = mix(color, vec3f(0.85, 0.92, 1.0), max(smoothstep(0.78, 0.9, abs(at.y)), smoothstep(0.52, 0.7, fbm(at * vec2f(2.4, 5.5) + turn * 0.1 + 20.0)) * 0.8)); }
  let light = max(0.0, dot(n, normalize(-b.place.xyz)));
  let rim = pow(1.0 - sqrt(1.0 - r * r), 3.0);
  let shown = color * (light * 1.45 + 0.05) + b.a.xyz * rim * (0.1 + light) * 0.7;
  let edge = 1.0 - smoothstep(0.95, 1.0, r);
  return vec4f(shown * edge, edge);
}
@vertex fn ringVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let b = scene.bodies[n]; let c = corner(i) * 2.4 * b.place.w * b.b.w;
  let x = normalize(vec3f(1.0, -0.25, 0.0)); let y = normalize(cross(vec3f(0.25, 1.0, 0.12), x));
  return Ball(frame.viewProjection * vec4f(b.place.xyz + x * c.x + y * c.y, 1.0), corner(i) * 2.4, n);
}
@fragment fn ringFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  let band = smoothstep(1.3, 1.36, r) * smoothstep(2.3, 2.22, r) * (0.45 + 0.55 * noise(vec2f(r * 22.0, 1.0))) * (1.0 - 0.85 * smoothstep(0.05, 0.0, abs(r - 1.95)));
  return vec4f(mix(scene.bodies[v.n].a.xyz, vec3f(0.8), 0.25) * band * 0.75, band * 0.7);
}

// ---- 小惑星 ----
@vertex fn dustVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let d = dust[n]; let h = hash(vec2f(f32(n), 3.0));
  let at = vec3f(d.x - scene.sun.y, (hash(vec2f(f32(n), 8.0)) - 0.5) * 0.12, -(d.y - scene.sun.z));
  let depth = -(frame.view * vec4f(at, 1.0)).z;
  let r = max(0.003 + 0.007 * h * h * h, depth * 0.0009);
  let c = corner(i);
  return Ball(frame.viewProjection * vec4f(at + (cameraRight() * c.x + cameraUp() * c.y) * r, 1.0), c, n);
}
@fragment fn dustFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  if (r > 1.0) { discard; }
  let h = hash(vec2f(f32(v.n), 21.0));
  return vec4f(mix(vec3f(0.42, 0.3, 0.2), vec3f(0.35, 0.4, 0.48), h) * (1.0 - r * r) * 0.5, 0.0);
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
  const scene = buffer(16 + MAX_BODIES * 48, UNIFORM | COPY_DST);
  const layout = gpu.bindings(['dynamic', 'write'], GPUShaderStage.COMPUTE);
  const group = gpu.bind(layout, [{ buffer: params, size: MAX_BODIES * 16 + 16 }, dust]);
  const sceneLayout = gpu.bindings(['uniform', 'read', 'read'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const sceneGroup = gpu.bind(sceneLayout, [scene, dust, lines]);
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
    draw(camera: OrbitCamera, seconds: number, system: System, trails: Trails, effect: boolean) {
      if (gpu.closed) return;
      const values = new Float32Array(4 + MAX_BODIES * 12);
      values.set([SUN_SIZE * Math.cbrt(system.input.sun), system.place[0], system.place[1], 0]);
      const hidden = system.outcome === 'collided';
      system.kinds.forEach((kind, i) => {
        const look = LOOKS[kind.id], { x, y } = system.around(i + 1);
        values.set([...toWorld(x, y), i === 0 && hidden ? 0 : look.size, ...look.a, look.pattern, ...look.b, look.ring ? 1 : 0], 4 + i * 12);
      });
      device.queue.writeBuffer(scene, 0, values);

      const data = new Float32Array((MAX_LINES + 1) * 8);
      let n = 0;
      // 最後の点のつながりを0にすると、次の線とは結ばれない
      const add = (points: Vec3[], width: number, color: (k: number) => number[], joined: (i: number) => boolean = () => true) => points.forEach((p, i) => {
        if (n < MAX_LINES) data.set([...p, width, ...color(i / Math.max(1, points.length - 1)), i < points.length - 1 && joined(i) ? 1 : 0], n++ * 8);
      });
      trails.lines.forEach((points, i) => {
        const now = system.around(i + 1);
        add([...points, toWorld(now.x, now.y)], i === 0 ? 0.0022 : 0.0014, (k) => (i === 0 ? [0.25, 0.62, 1.1] : [0.42, 0.34, 0.2]).map((c) => c * (0.12 + 0.88 * k)));
      });
      if (effect) {
        add(theoryPath(system.input).map(([x, y]) => toWorld(x, y)), 0.0014, () => [0.7, 0.75, 0.8], (i) => i % 4 < 2);
        if (!hidden) for (const { from, to, color } of arrows(system)) {
          const way = to.map((v, i) => v - from[i]) as Vec3, length = Math.hypot(...way) || 1, unit = way.map((v) => v / length);
          const wing = (s: number): Vec3 => [to[0] - unit[0] * 0.09 - unit[2] * 0.05 * s, 0, to[2] - unit[2] * 0.09 + unit[0] * 0.05 * s];
          add([from, to], 0.0032, () => color);
          add([wing(1), to, wing(-1)], 0.0032, () => color);
        }
      }
      device.queue.writeBuffer(lines, 0, data, 0, (n + 1) * 8);
      gpu.render(camera, seconds, { clear: [0, 0, 0], bloom: 0.55, exposure: 1.2 }, (pass) => {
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
