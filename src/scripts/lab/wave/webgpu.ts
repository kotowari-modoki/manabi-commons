// ABOUTME: 波の世界の GPU 版です。約26万個の格子点の波動方程式と振幅の集計を compute shader で行い、同じバッファを水面として描きます。
// ABOUTME: 読み取るのは、観測点の高さの記録と、観測点を通る横一列の振幅だけです。
import { NOISE3_WGSL, type Gpu } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { EDGE, GRID, PERIODS, SIZE, SPEED, SPREAD_CM, cellOf, type Drive, type Metronome, type Setup } from './model';
import { LIFT, PROBE_COLOR, SOURCE_COLOR, UNIT } from './look';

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
const DRAW = NOISE3_WGSL + /* wgsl */ `
struct Scene { points: array<vec4f, 4>, show: vec4f }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> field: array<f32>;
@group(1) @binding(2) var<storage, read> amplitude: array<f32>;
const N = ${GRID}.0;
const HALF = ${SIZE / 2 / UNIT};
const SUN = vec3f(-0.38, 0.5, -0.778);
const FLOOR = -0.34;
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
  let c = corner(i) * 90.0;
  return Water(frame.viewProjection * vec4f(c.x, 0.0, c.y, 1.0), vec3f(c.x, 0.0, c.y));
}
fn sky(d: vec3f) -> vec3f {
  let up = max(0.0, d.y); let s = max(0.0, dot(d, SUN));
  var color = mix(vec3f(0.6, 0.74, 0.8), vec3f(0.055, 0.2, 0.5), 1.0 - exp(-up * 3.4)) + vec3f(1.0, 0.86, 0.62) * (pow(s, 900.0) * 14.0 + pow(s, 24.0) * 0.16);
  let p = d.xz / (up + 0.16); let puff = fbm3(vec3f(p * 0.75 + vec2f(frame.time * 0.004, 3.0), 1.0), 5);
  return mix(color, vec3f(1.0, 0.96, 0.9), smoothstep(0.5, 0.74, puff) * smoothstep(0.0, 0.22, up) * 0.82);
}
// 光の網目。水面の曲がり方で、底に光が集まる所と散る所ができる
fn net(p: vec2f) -> f32 {
  let e = 0.022; let c = drawn(p);
  let bend = (drawn(p + vec2f(e, 0.0)) + drawn(p - vec2f(e, 0.0)) + drawn(p + vec2f(0.0, e)) + drawn(p - vec2f(0.0, e)) - 4.0 * c) / (e * e);
  let q = p * 7.0; let t = frame.time * 0.22;
  let idle = pow(1.0 - abs(noise3(vec3f(q, t)) * 2.0 - 1.0), 5.0) + 0.6 * pow(1.0 - abs(noise3(vec3f(q * 1.9 + 7.0, t * 1.3)) * 2.0 - 1.0), 6.0);
  return 0.42 + 0.95 * smoothstep(-2.6, 2.6, -bend * inside(p)) + idle * 0.3;
}
fn bottom(p: vec2f) -> vec3f {
  let ripple = sin(p.x * 26.0 + fbm(p * 3.0) * 9.0 + p.y * 7.0) * 0.5 + 0.5;
  let sand = mix(vec3f(0.52, 0.42, 0.27), vec3f(0.76, 0.66, 0.46), fbm(p * 5.0) * 0.6 + ripple * 0.3) * (0.86 + 0.28 * noise(p * 160.0));
  let stone = smoothstep(0.63, 0.7, fbm(p * 2.1 + 30.0));
  return mix(sand, vec3f(0.17, 0.2, 0.17) * (0.6 + fbm(p * 14.0)), stone * 0.8);
}
fn shade(at: vec3f, smooth_: vec3f, strong: f32) -> vec4f {
  let to = normalize(frame.eye - at); let far = length(frame.eye - at);
  // ごく小さなさざ波。見た目だけのもので、はかる値には入らない
  let q = vec3f(at.xz * 13.0, frame.time * 0.55); let calm = 0.05 / (1.0 + far * 0.55) + 0.006 * far * (1.0 - inside(at.xz));
  let n = normalize(smooth_ + vec3f(noise3(q) - 0.5, 0.0, noise3(q + 40.0) - 0.5) * calm);
  let facing = max(dot(n, to), 0.02);
  let fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  // 水の中へ曲がって進む光が底に届く所の色を、深さのぶん青くする
  let ray = refract(-to, n, 0.75); let deep = (at.y - FLOOR) / max(0.18, -ray.y);
  let hit = at.xz + ray.xz * deep; let away = max(0.0, length(at.xz) - 1.4); let depth = deep * (1.0 + away * 0.9);
  let lost = exp(-depth * vec3f(3.6, 0.82, 0.56));
  var water = bottom(hit) * net(hit) * lost * 1.05 + vec3f(0.004, 0.13, 0.2) * (1.0 - exp(-depth * 1.25));
  let crest = clamp((at.y / ${LIFT}) * 0.16 + 0.1, 0.0, 0.5);
  water += vec3f(0.02, 0.2, 0.2) * crest * max(0.0, dot(normalize(vec3f(-to.x, 0.25, -to.z)), SUN));
  if (scene.show.x > 0.5) {
    let up = smoothstep(1.05, 1.9, strong); let low = 1.0 - smoothstep(0.1, 0.5, strong);
    water = mix(water, vec3f(1.0, 0.52, 0.1) * 0.8, up * 0.3 * inside(at.xz));
    water = mix(water, vec3f(0.045, 0.025, 0.24), low * 0.72 * scene.show.y * inside(at.xz));
  }
  let mirror = reflect(-to, n);
  var color = mix(water, sky(vec3f(mirror.x, abs(mirror.y), mirror.z)), min(fresnel, 0.9));
  color += vec3f(1.0, 0.92, 0.76) * pow(max(dot(n, normalize(to + SUN)), 0.0), 700.0) * 1.7;
  let haze = 1.0 - exp(-pow(max(0.0, far - 4.0) * 0.045, 1.3));
  return vec4f(mix(color, vec3f(0.55, 0.7, 0.77), haze), 1.0);
}
@fragment fn waterFragment(v: Water) -> @location(0) vec4f {
  let e = 2.0 * HALF / N;
  let p = v.at.xz;
  let slope = vec2f(drawn(p + vec2f(e, 0.0)) - drawn(p - vec2f(e, 0.0)), drawn(p + vec2f(0.0, e)) - drawn(p - vec2f(0.0, e))) / (2.0 * e);
  return shade(v.at, normalize(vec3f(-slope.x, 1.0, -slope.y)), strength(p));
}
@fragment fn seaFragment(v: Water) -> @location(0) vec4f {
  if (max(abs(v.at.x), abs(v.at.z)) < HALF * 0.995) { discard; }
  return shade(v.at, vec3f(0.0, 1.0, 0.0), 0.8);
}
struct Back { @builtin(position) position: vec4f, @location(0) way: vec3f }
@vertex fn backVertex(@builtin(vertex_index) i: u32) -> Back {
  let c = corner(i);
  return Back(vec4f(c, 1.0, 1.0), -cameraBack() + cameraRight() * (c.x + frame.shift) * 0.3764 * frame.aspect + cameraUp() * c.y * 0.3764);
}
@fragment fn backFragment(v: Back) -> @location(0) vec4f {
  let d = normalize(v.way); var color = sky(vec3f(d.x, max(0.0, d.y), d.z));
  // 遠くの島かげ
  let a = atan2(d.z, d.x);
  for (var k = 0; k < 2; k++) {
    let f = f32(k); let top = (fbm(vec2f(a * (4.0 + f * 3.0) + 11.0 + f * 5.0, f)) - 0.47 + f * 0.02) * (0.3 - f * 0.1);
    color = mix(color, mix(vec3f(0.5, 0.66, 0.74), vec3f(0.16, 0.34, 0.38), 0.35 + f * 0.3), smoothstep(top + 0.002, top - 0.002, d.y) * step(0.0, top));
  }
  return vec4f(color, 1.0);
}

// ---- 波源と観測点。水面にうかぶ玉と、そのまわりの輪 ----
struct Ball { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f, @location(2) at: vec3f, @location(3) @interpolate(flat) n: u32 }
fn color(n: u32) -> vec3f { return select(${rgb(SOURCE_COLOR)}, ${rgb(PROBE_COLOR)}, n == 3u); }
@vertex fn ballVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let s = scene.points[n]; let c = corner(i); let r = 0.042 * s.w;
  let at = vec3f(s.x, drawn(s.xy) + 0.014, s.y) + (cameraRight() * c.x + cameraUp() * c.y) * r;
  return Ball(frame.viewProjection * vec4f(at, 1.0), c, color(n), at, n);
}
struct Shown { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn ballFragment(v: Ball) -> Shown {
  let r = length(v.uv); let blur = fwidth(r);
  if (r > 1.0) { discard; }
  let z = sqrt(1.0 - r * r); let n = cameraRight() * v.uv.x + cameraUp() * v.uv.y + cameraBack() * z;
  let to = normalize(frame.eye - v.at); let s = scene.points[v.n];
  // 白い帯のある浮き
  let band = smoothstep(0.2 + blur, 0.2 - blur, abs(n.y - 0.12));
  let paint = mix(v.color * 0.85, vec3f(0.9), band);
  let light = max(0.0, dot(n, SUN)) * 1.5; let around = mix(vec3f(0.05, 0.2, 0.24), vec3f(0.42, 0.55, 0.68), n.y * 0.5 + 0.5);
  let mirror = sky(reflect(-to, n) * vec3f(1.0, sign(n.y + 0.4), 1.0));
  let shown = paint * (vec3f(1.0, 0.92, 0.78) * light + around) + mirror * (0.04 + 0.5 * pow(1.0 - max(0.0, dot(n, to)), 4.0)) + pow(max(0.0, dot(n, normalize(to + SUN))), 140.0) * 1.6;
  let edge = 1.0 - smoothstep(1.0 - blur * 1.5, 1.0, r);
  let clip = frame.viewProjection * vec4f(v.at + cameraBack() * z * 0.042 * s.w, 1.0);
  return Shown(vec4f(shown * edge, edge), clip.z / clip.w);
}
@vertex fn haloVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let s = scene.points[n]; let c = corner(i) * 0.085 * s.w;
  return Ball(frame.viewProjection * vec4f(s.x + c.x, drawn(s.xy) + 0.03, s.y + c.y, 1.0), corner(i), color(n), vec3f(0.0), n);
}
@fragment fn haloFragment(v: Ball) -> @location(0) vec4f {
  return vec4f(v.color * smoothstep(0.1, 0.0, abs(length(v.uv) - 0.86)) * 0.45 * scene.show.z, 0.0);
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
    picture('ballVertex', 'ballFragment', { blend: 'over', depthWrite: true }), picture('haloVertex', 'haloFragment', { blend: 'add' }),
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
    draw(camera: OrbitCamera, seconds: number, effect: boolean, settled: number, bare: boolean) {
      if (gpu.closed) return;
      const points = new Float32Array(20);
      setup.sources.forEach((s, i) => points.set([s.x / UNIT, s.z / UNIT, 0, 1], i * 4));
      points.set([setup.probe.x / UNIT, setup.probe.z / UNIT, 0, 0.85], 12);
      points.set([effect && !bare ? 1 : 0, settled, bare ? 0 : 1], 16);
      device.queue.writeBuffer(scene, 0, points);
      gpu.render(camera, seconds, { clear: [0.5, 0.66, 0.74], bloom: 0.22, exposure: 0.86 }, (pass) => {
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
