// ABOUTME: 波の世界の GPU 版です。約26万個の格子点の波動方程式と振幅の集計を compute shader で行い、同じバッファを水面として描きます。
// ABOUTME: 読み取るのは、観測点の高さの記録と、観測点を通る横一列の振幅だけです。
import type { Gpu } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { EDGE, GRID, PERIODS, SIZE, SPEED, SPREAD_CM, cellOf, type Drive, type Metronome, type Setup } from './model';
import { DEEP, LIFT, PROBE_COLOR, SHALLOW, SKY, SOURCE_COLOR, UNIT } from './look';

export const HISTORY = 2048;
const MAX_STEPS = 24;
const STRIDE = 256;
const MESH = 420;
const READ_BYTES = (HISTORY + GRID) * 4;

const COMPUTE = /* wgsl */ `
struct Params { drives: vec4f, wave: vec4f, a: vec4f, b: vec4f, dt: f32, courant: f32, window: f32, pad: f32, probe: u32, slot: u32, pad1: u32, pad2: u32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> now: array<f32>;
// 前の高さを読み、同じ場所に次の高さを書く。ほかの格子点の前の高さは読まないので競合しない
@group(0) @binding(2) var<storage, read_write> other: array<f32>;
@group(0) @binding(3) var<storage, read_write> waves: array<vec2f>;
@group(0) @binding(4) var<storage, read_write> amplitude: array<f32>;
@group(0) @binding(5) var<storage, read_write> trace: array<f32>;
const N = ${GRID}u;
fn bump(at: vec2f, source: vec2f) -> f32 {
  let d = at - source;
  return exp(-dot(d, d) / ${2 * SPREAD_CM * SPREAD_CM}) / ${2 * Math.PI * SPREAD_CM * SPREAD_CM};
}
@compute @workgroup_size(8, 8)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y * N + id.x;
  var next = 0.0;
  if (id.x > 0u && id.y > 0u && id.x < N - 1u && id.y < N - 1u) {
    let at = ((vec2f(id.xy) + 0.5) / f32(N) - 0.5) * ${SIZE}.0;
    let depth = max(0.0, max(abs(at.x), abs(at.y)) - ${SIZE / 2 - EDGE}.0) / ${EDGE}.0;
    let g = 9.0 * depth * depth * params.dt;
    let push = params.drives.x * bump(at, params.a.xy) + params.drives.y * bump(at, params.a.zw) + params.drives.z * bump(at, params.b.xy);
    next = (2.0 * now[i] - (1.0 - g) * other[i] + params.courant * (now[i - 1u] + now[i + 1u] + now[i - N] + now[i + N] - 4.0 * now[i])) / (1.0 + g)
      + params.dt * params.dt * push;
  }
  other[i] = next;
  waves[i] += next * params.wave.xy;
  if (i == params.probe) { trace[params.slot] = next; }
}
@compute @workgroup_size(8, 8)
fn latch(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y * N + id.x;
  amplitude[i] = 2.0 * length(waves[i]) / params.window;
  waves[i] = vec2f(0.0);
}`;

const rgb = (c: number[]) => `vec3f(${c.join(',')})`;
const DRAW = /* wgsl */ `
struct Scene { points: array<vec4f, 4>, show: vec4f }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> field: array<f32>;
@group(1) @binding(2) var<storage, read> amplitude: array<f32>;
const N = ${GRID}.0;
const HALF = ${SIZE / 2 / UNIT};
fn grid(p: vec2f) -> vec2f { return clamp((p / HALF * 0.5 + 0.5) * N - 0.5, vec2f(0.0), vec2f(N - 1.001)); }
fn inside(p: vec2f) -> f32 { let d = max(abs(p.x), abs(p.y)); return 1.0 - smoothstep(HALF * 0.8, HALF * 0.98, d); }
fn height(p: vec2f) -> f32 {
  let g = grid(p); let i = vec2u(g); let f = fract(g); let k = i.y * ${GRID}u + i.x;
  return mix(mix(field[k], field[k + 1u], f.x), mix(field[k + ${GRID}u], field[k + ${GRID + 1}u], f.x), f.y);
}
fn strength(p: vec2f) -> f32 {
  let g = grid(p); let i = vec2u(g); let f = fract(g); let k = i.y * ${GRID}u + i.x;
  return mix(mix(amplitude[k], amplitude[k + 1u], f.x), mix(amplitude[k + ${GRID}u], amplitude[k + ${GRID + 1}u], f.x), f.y);
}
// 波源のまわりの高いところは、なだらかに頭を打たせて描く
fn drawn(p: vec2f) -> f32 { let h = height(p); return ${LIFT} * 2.4 * tanh(h / 2.4) * inside(p); }

struct Water { @builtin(position) position: vec4f, @location(0) at: vec3f }
@vertex fn waterVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) row: u32) -> Water {
  let p = (vec2f(f32(v >> 1u), f32(row + (v & 1u))) / ${MESH}.0 * 2.0 - 1.0) * HALF;
  let at = vec3f(p.x, drawn(p), p.y);
  return Water(frame.viewProjection * vec4f(at, 1.0), at);
}
// 計算の外側は、しずかな水面として地平線まで続ける
@vertex fn seaVertex(@builtin(vertex_index) i: u32) -> Water {
  let c = corner(i) * 60.0;
  return Water(frame.viewProjection * vec4f(c.x, 0.0, c.y, 1.0), vec3f(c.x, 0.0, c.y));
}
fn sky(d: vec3f) -> vec3f {
  let up = clamp(d.y, 0.0, 1.0);
  let sun = pow(max(0.0, dot(d, normalize(vec3f(-0.35, 0.42, -0.84)))), 60.0);
  return mix(${rgb(SKY)} * 1.5, vec3f(0.002, 0.018, 0.07), pow(up, 0.5)) + vec3f(0.55, 0.85, 1.0) * sun * 1.3;
}
fn shade(at: vec3f, n: vec3f, h: f32, strong: f32) -> vec4f {
  let to = normalize(frame.eye - at);
  let far = length(frame.eye - at);
  let facing = max(dot(n, to), 0.02);
  let fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  let light = clamp(dot(n, normalize(vec3f(-0.5, 0.62, -0.6))), 0.0, 1.0);
  var water = mix(${rgb(DEEP)}, ${rgb(SHALLOW)}, clamp(0.3 + h * 0.2 + (light - 0.62) * 1.25, 0.0, 1.35));
  let half_ = normalize(to + normalize(vec3f(-0.35, 0.42, -0.84)));
  let glint = pow(max(dot(n, half_), 0.0), 180.0);
  water = mix(water, sky(reflect(-to, n)), min(fresnel, 0.75)) + vec3f(0.75, 0.95, 1.0) * glint * 0.9;
  if (scene.show.x > 0.5) {
    let up = smoothstep(1.05, 1.9, strong); let low = 1.0 - smoothstep(0.12, 0.55, strong);
    water = mix(water, vec3f(1.0, 0.62, 0.16) * (0.35 + light * 0.6), up * 0.34);
    water = mix(water, vec3f(0.03, 0.02, 0.16), low * 0.72 * scene.show.y * inside(at.xz));
  }
  let haze = 1.0 - exp(-max(0.0, far - 2.2) * 0.22);
  return vec4f(mix(water, ${rgb(SKY)} * 0.62, haze), 1.0);
}
@fragment fn waterFragment(v: Water) -> @location(0) vec4f {
  let e = 2.0 * HALF / N;
  let p = v.at.xz;
  let slope = vec2f(drawn(p + vec2f(e, 0.0)) - drawn(p - vec2f(e, 0.0)), drawn(p + vec2f(0.0, e)) - drawn(p - vec2f(0.0, e))) / (2.0 * e);
  return shade(v.at, normalize(vec3f(-slope.x, 1.0, -slope.y)), height(p) * inside(p), strength(p));
}
@fragment fn seaFragment(v: Water) -> @location(0) vec4f {
  if (max(abs(v.at.x), abs(v.at.z)) < HALF * 0.995) { discard; }
  return shade(v.at, vec3f(0.0, 1.0, 0.0), 0.0, 0.6);
}
struct Back { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn backVertex(@builtin(vertex_index) i: u32) -> Back { let c = corner(i); return Back(vec4f(c, 1.0, 1.0), c); }
@fragment fn backFragment(v: Back) -> @location(0) vec4f {
  let low = exp(-abs(v.uv.y - 0.55) * 2.2);
  return vec4f(mix(vec3f(0.002, 0.012, 0.045), ${rgb(SKY)} * 0.62, low), 1.0);
}

// ---- 波源と観測点。水面にうかぶ玉と、そのまわりの輪 ----
struct Ball { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f }
fn color(n: u32) -> vec3f { return select(${rgb(SOURCE_COLOR)}, ${rgb(PROBE_COLOR)}, n == 3u); }
@vertex fn ballVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let s = scene.points[n]; let c = corner(i); let r = 0.03 * s.w;
  let at = vec3f(s.x, drawn(s.xy) + 0.022, s.y) + (cameraRight() * c.x + cameraUp() * c.y) * r;
  return Ball(frame.viewProjection * vec4f(at, 1.0), c, color(n));
}
@fragment fn ballFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  if (r > 1.0) { discard; }
  let n = vec3f(v.uv, sqrt(1.0 - r * r));
  let light = 0.35 + 0.75 * max(0.0, dot(n, normalize(vec3f(-0.4, 0.8, 0.5))));
  let edge = 1.0 - smoothstep(0.9, 1.0, r);
  return vec4f((v.color * light + pow(max(0.0, dot(n, normalize(vec3f(-0.4, 0.7, 0.6)))), 30.0) * 0.8) * edge, edge);
}
@vertex fn haloVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let s = scene.points[n]; let c = corner(i) * 0.085 * s.w;
  return Ball(frame.viewProjection * vec4f(s.x + c.x, drawn(s.xy) + 0.03, s.y + c.y, 1.0), corner(i), color(n));
}
@fragment fn haloFragment(v: Ball) -> @location(0) vec4f {
  return vec4f(v.color * smoothstep(0.1, 0.0, abs(length(v.uv) - 0.86)) * 0.8, 0.0);
}`;

export interface Read { trace: Float32Array; row: Float32Array; /** 読み取りを頼んだときの、計算の回数 */ step: number }

export async function createWaveGpu(gpu: Gpu, onRead: (read: Read) => void) {
  const { device, buffer } = gpu;
  const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
  const cells = GRID * GRID;
  const params = buffer(STRIDE * MAX_STEPS, UNIFORM | COPY_DST);
  const fields = [0, 1].map(() => buffer(cells * 4, STORAGE | COPY_DST));
  const waves = buffer(cells * 8, STORAGE | COPY_DST);
  const amplitude = buffer(cells * 4, STORAGE | COPY_SRC | COPY_DST);
  const trace = buffer(HISTORY * 4, STORAGE | COPY_SRC | COPY_DST);
  const readers = [0, 1, 2].map(() => ({ buffer: buffer(READ_BYTES, MAP_READ | COPY_DST), busy: false }));
  const layout = gpu.bindings(['dynamic', 'read', 'write', 'write', 'write', 'write'], GPUShaderStage.COMPUTE);
  const groups = [0, 1].map((i) => gpu.bind(layout, [{ buffer: params, size: 96 }, fields[i], fields[1 - i], waves, amplitude, trace]));
  const scene = buffer(80, UNIFORM | COPY_DST);
  const sceneLayout = gpu.bindings(['uniform', 'read', 'read'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const scenes = fields.map((field) => gpu.bind(sceneLayout, [scene, field, amplitude]));
  const picture = (vertex: string, fragment: string, extra = {}) => gpu.draw({ code: DRAW, vertex, fragment, layout: sceneLayout, ...extra });
  const [step, latch, back, sea, water, ball, halo] = await Promise.all([
    gpu.compute(COMPUTE, 'step', layout), gpu.compute(COMPUTE, 'latch', layout),
    picture('backVertex', 'backFragment', { depthTest: false }), picture('seaVertex', 'seaFragment', { depthWrite: true }),
    picture('waterVertex', 'waterFragment', { depthWrite: true }),
    picture('ballVertex', 'ballFragment', { blend: 'over' }), picture('haloVertex', 'haloFragment', { blend: 'add' }),
  ]);

  let setup: Setup;
  /** いまの高さが入っているほう */
  let current = 0;
  let epoch = 0;
  const run = (record: (encoder: GPUCommandEncoder) => void) => {
    if (gpu.closed) return;
    const encoder = device.createCommandEncoder();
    record(encoder);
    device.queue.submit([encoder.finish()]);
  };
  const probeIndex = () => cellOf(GRID, setup.probe.z) * GRID + cellOf(GRID, setup.probe.x);

  return {
    restart(next: Setup) {
      setup = next;
      epoch++;
      run((encoder) => { for (const b of [...fields, waves, amplitude, trace]) encoder.clearBuffer(b); });
    },
    change(next: Setup) {
      setup = next;
      epoch++;
      run((encoder) => { encoder.clearBuffer(waves); encoder.clearBuffer(trace); });
    },
    /** 観測点だけを動かす。水面と、振幅の集計は続ける */
    moveProbe(next: Setup) {
      setup = next;
      epoch++;
      run((encoder) => encoder.clearBuffer(trace));
    },
    step(drives: Drive[], clock: Metronome) {
      if (gpu.closed || !drives.length) return;
      const data = new ArrayBuffer(STRIDE * drives.length), { dt } = clock.timing, at = setup.sources.flatMap((s) => [s.x, s.z]);
      const first = clock.step - drives.length;
      drives.forEach((d, i) => {
        new Float32Array(data, i * STRIDE, 20).set([...d.drives, 0, d.cos, d.sin, 0, 0, ...at, ...Array(8 - at.length).fill(0), dt, ((SPEED * dt * GRID) / SIZE) ** 2, clock.window, 0]);
        new Uint32Array(data, i * STRIDE + 80, 2).set([probeIndex(), (first + i + 1) % HISTORY]);
      });
      device.queue.writeBuffer(params, 0, data);
      run((encoder) => {
        const pass = encoder.beginComputePass(), size = GRID / 8;
        drives.forEach((d, i) => {
          pass.setBindGroup(0, groups[current], [i * STRIDE]);
          pass.setPipeline(step);
          pass.dispatchWorkgroups(size, size);
          if (d.latch) {
            pass.setPipeline(latch);
            pass.dispatchWorkgroups(size, size);
          }
          current = 1 - current;
        });
        pass.end();
      });
    },
    read(clock: Metronome) {
      const reader = readers.find((r) => !r.busy);
      if (!reader || gpu.closed) return;
      run((encoder) => {
        encoder.copyBufferToBuffer(trace, 0, reader.buffer, 0, HISTORY * 4);
        encoder.copyBufferToBuffer(amplitude, cellOf(GRID, setup.probe.z) * GRID * 4, reader.buffer, HISTORY * 4, GRID * 4);
      });
      const asked = epoch, step = clock.step;
      reader.busy = true;
      reader.buffer.mapAsync(GPUMapMode.READ).then(() => {
        const data = new Float32Array(reader.buffer.getMappedRange().slice(0));
        reader.buffer.unmap();
        reader.busy = false;
        if (!gpu.closed && asked === epoch) onRead({ trace: data.subarray(0, HISTORY), row: data.subarray(HISTORY), step });
      }).catch(() => gpu.fail('GPU からはかった値を読めません'));
    },
    draw(camera: OrbitCamera, seconds: number, effect: boolean, settled: number) {
      if (gpu.closed) return;
      const points = new Float32Array(20);
      setup.sources.forEach((s, i) => points.set([s.x / UNIT, s.z / UNIT, 0, 1], i * 4));
      points.set([setup.probe.x / UNIT, setup.probe.z / UNIT, 0, 0.85], 12);
      points.set([effect ? 1 : 0, settled], 16);
      device.queue.writeBuffer(scene, 0, points);
      gpu.render(camera, seconds, { clear: [0.004, 0.02, 0.06], bloom: 0.3, exposure: 1.25 }, (pass) => {
        pass.setBindGroup(1, scenes[current]);
        const show = (pipeline: GPURenderPipeline, vertices = 4, instances = 1) => {
          pass.setPipeline(pipeline);
          pass.draw(vertices, instances);
        };
        show(back);
        show(sea);
        show(water, (MESH + 1) * 2, MESH);
        show(halo, 4, 4);
        show(ball, 4, 4);
      });
    },
  };
}
