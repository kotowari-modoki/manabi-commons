// ABOUTME: 分子の世界の GPU 版です。粒の更新・力積の集計・速さの分布を compute shader で行い、同じバッファから描きます。
// ABOUTME: 粒ごとの欄に足してから段階的に合計するので、書きこみは競合しません。読み取りは0.5秒ごとの小さな結果だけです。
import type { DrawOptions, Gpu } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { DT, MARK_SECONDS, SPEED_BINS, SPEED_BIN_WIDTH, sampleFromTally, type GasConditions, type Particles, type Sample } from './model';
import { FAST, FASTEST, MIDDLE, SLOW, TRAIL, drawRadius, markStrength, type Trail } from './look';

/** 一つのグループが足し合わせる粒の数 */
const GROUP = 256;
const RESULT_BYTES = 32 + SPEED_BINS * 4;
/** 読み取り中でも次の測定を始められるように用意する、読み取り用バッファの数 */
const READERS = 3;

const COMPUTE = /* wgsl */ `
struct Params { width: f32, speed: f32, dt: f32, pad: f32, count: u32, steps: u32, pad1: u32, pad2: u32 }
struct Result { impulse: vec4f, squares: vec4f, bins: array<atomic<u32>, ${SPEED_BINS}> }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> place: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> motion: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> marks: array<vec4f>;
// 左右・上下・前後の力積と、当たった回数
@group(0) @binding(4) var<storage, read_write> tally: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> groups: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> result: Result;

// model.ts の stepParticles と同じ順序の計算
@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  let stride = vec3f(params.speed * params.dt / params.width, params.speed * params.dt, params.speed * params.dt);
  var p = place[i].xyz;
  var age = place[i].w;
  var v = motion[i].xyz;
  var hit = marks[i];
  var sum = tally[i];
  for (var s = 0u; s < params.steps; s++) {
    age += params.dt;
    p += v * stride;
    for (var k = 0u; k < 3u; k++) {
      if (p[k] < 0.0 || p[k] > 1.0) {
        p[k] = select(2.0 - p[k], -p[k], p[k] < 0.0);
        v[k] = -v[k];
        sum[k] += 2.0 * abs(v[k]) * params.speed;
        sum.w += 1.0;
        hit = vec4f(p, f32(k));
        hit[k] = select(1.0, 0.0, p[k] < 0.5);
        age = 0.0;
      }
    }
  }
  place[i] = vec4f(p, age);
  motion[i] = vec4f(v, 0.0);
  marks[i] = hit;
  tally[i] = sum;
}

// 一段目: 粒 ${GROUP} 個ごとに足し、速さの分布を数える
@compute @workgroup_size(16)
fn reduceGroups(@builtin(global_invocation_id) id: vec3u) {
  let first = id.x * ${GROUP}u;
  if (first >= params.count) { return; }
  var sum = vec4f(0.0);
  var squares = 0.0;
  for (var i = first; i < min(first + ${GROUP}u, params.count); i++) {
    let square = dot(motion[i].xyz, motion[i].xyz);
    squares += square;
    sum += tally[i];
    tally[i] = vec4f(0.0);
    atomicAdd(&result.bins[min(u32(sqrt(square) / ${SPEED_BIN_WIDTH}), ${SPEED_BINS - 1}u)], 1u);
  }
  groups[id.x * 2u] = sum;
  groups[id.x * 2u + 1u] = vec4f(squares, 0.0, 0.0, 0.0);
}

// 二段目: グループの合計を一つにまとめる
@compute @workgroup_size(1)
fn reduceTotal() {
  var sum = vec4f(0.0);
  var squares = vec4f(0.0);
  for (var g = 0u; g < (params.count + ${GROUP - 1}u) / ${GROUP}u; g++) { sum += groups[g * 2u]; squares += groups[g * 2u + 1u]; }
  result.impulse = sum;
  result.squares = squares;
}`;

const DRAW = /* wgsl */ `
struct Scene { width: f32, radius: f32, speed: f32, marks: f32, head: vec4f, trail: array<vec4f, ${TRAIL}> }
@group(1) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(1) var<storage, read> place: array<vec4f>;
@group(1) @binding(2) var<storage, read> motion: array<vec4f>;
@group(1) @binding(3) var<storage, read> marks: array<vec4f>;
const SLOW = vec3f(${SLOW.join(',')});
const FAST = vec3f(${FAST.join(',')});
fn world(p: vec3f) -> vec3f { return vec3f((p.x - 0.5) * scene.width, p.y, p.z - 0.5); }

// 粒や箱に映りこむ、暗い部屋と三つの明かり
fn room(d: vec3f) -> vec3f {
  let up = d.y * 0.5 + 0.5;
  var c = mix(vec3f(0.006, 0.009, 0.022), vec3f(0.02, 0.032, 0.075), up * up);
  c += vec3f(1.0, 0.93, 0.82) * 2.6 * smoothstep(0.82, 0.9, dot(d, normalize(vec3f(-0.55, 0.72, 0.42))));
  c += vec3f(0.35, 0.55, 1.0) * 1.1 * smoothstep(0.72, 0.95, dot(d, normalize(vec3f(0.9, 0.12, -0.35))));
  return c + vec3f(1.0, 0.5, 0.25) * 0.35 * smoothstep(0.6, 1.0, dot(d, normalize(vec3f(-0.8, -0.1, -0.6))));
}
struct Back { @builtin(position) position: vec4f, @location(0) at: vec3f }
@vertex fn skyVertex(@builtin(vertex_index) i: u32) -> Back {
  let c = corner(i);
  return Back(vec4f(c, 1.0, 1.0), -cameraBack() + cameraRight() * (c.x + frame.shift) * 0.3764 * frame.aspect + cameraUp() * c.y * 0.3764);
}
@fragment fn skyFragment(v: Back) -> @location(0) vec4f {
  let d = normalize(v.at); let low = exp(-abs(d.y + 0.1) * 3.2);
  return vec4f(mix(vec3f(0.004, 0.006, 0.016), vec3f(0.024, 0.042, 0.095), low), 1.0);
}
// ---- つやのある台。箱の明かりがぼんやり映る ----
@vertex fn floorVertex(@builtin(vertex_index) i: u32) -> Back {
  let c = corner(i) * 14.0;
  return Back(frame.viewProjection * vec4f(c.x, -0.035, c.y, 1.0), vec3f(c.x, 0.0, c.y));
}
@fragment fn floorFragment(v: Back) -> @location(0) vec4f {
  let p = v.at.xz; let q = max(abs(p) - vec2f(scene.width * 0.5, 0.5), vec2f(0.0)); let off = length(q);
  let to = normalize(frame.eye - v.at); let far = exp(-dot(p, p) * 0.06);
  let mirror = pow(1.0 - max(0.0, to.y), 3.0);
  var c = vec3f(0.012, 0.018, 0.036) * far + vec3f(0.06, 0.12, 0.28) * exp(-off * 5.5) * (0.35 + mirror) + vec3f(0.1, 0.1, 0.1) * exp(-off * 60.0) * 0.7;
  c *= 1.0 - 0.55 * exp(-off * 14.0) * (1.0 - smoothstep(0.0, 0.03, off));
  let haze = smoothstep(2.0, 11.0, length(p));
  return vec4f(mix(c + vec3f(0.024, 0.042, 0.095) * mirror * far * 0.7, vec3f(0.0185, 0.032, 0.072), haze), 1.0);
}
// ---- ガラスの箱の面。ななめから見るほど光る ----
struct Pane { @builtin(position) position: vec4f, @location(0) at: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f }
@vertex fn paneVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> Pane {
  let c = corner(i) * 0.5 + 0.5; let side = f32(k & 1u); let axis = k >> 1u;
  var p = vec3f(side, c.x, c.y); var n = vec3f(side * 2.0 - 1.0, 0.0, 0.0);
  if (axis == 1u) { p = vec3f(c.x, side, c.y); n = n.yxz; }
  if (axis == 2u) { p = vec3f(c.x, c.y, side); n = n.zyx; }
  let at = world(p);
  return Pane(frame.viewProjection * vec4f(at, 1.0), at, n, c);
}
@fragment fn paneFragment(v: Pane) -> @location(0) vec4f {
  let to = normalize(frame.eye - v.at); let n = v.n * sign(dot(v.n, to));
  let f = 0.03 + 0.7 * pow(1.0 - abs(dot(n, to)), 4.0);
  let e = min(min(v.uv.x, 1.0 - v.uv.x), min(v.uv.y, 1.0 - v.uv.y));
  return vec4f(room(reflect(-to, n)) * f + vec3f(0.02, 0.045, 0.09) * exp(-e * 26.0), 0.0);
}

// ---- 線（入れ物のふちと、輪のついた粒の通り道） ----
struct Line { @builtin(position) position: vec4f, @location(0) side: f32, @location(1) color: vec3f }
fn ribbon(a: vec3f, b: vec3f, width: f32, i: u32, color: vec3f) -> Line {
  let p = mix(a, b, f32(i >> 1u));
  let side = f32(i & 1u) * 2.0 - 1.0;
  let across = normalize(cross(b - a, frame.eye - p) + vec3f(1e-6));
  return Line(frame.viewProjection * vec4f(p + across * side * width, 1.0), side, color);
}
@vertex fn edgeVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Line {
  let a = f32((n >> 0u) & 1u); let b = f32((n >> 1u) & 1u); let axis = n >> 2u;
  var start = vec3f(0.0, a, b); var end = vec3f(1.0, a, b);
  if (axis == 1u) { start = vec3f(a, 0.0, b); end = vec3f(a, 1.0, b); }
  if (axis == 2u) { start = vec3f(a, b, 0.0); end = vec3f(a, b, 1.0); }
  return ribbon(world(start), world(end), 0.0052, i, vec3f(0.3, 0.46, 0.72));
}
@vertex fn trailVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Line {
  let a = scene.trail[n]; let b = scene.trail[n + 1u];
  return ribbon(a.xyz, b.xyz, 0.007 * b.w, i, vec3f(0.95, 0.95, 0.8) * b.w * b.w);
}
@fragment fn lineFragment(v: Line) -> @location(0) vec4f {
  let k = 1.0 - abs(v.side);
  return vec4f(v.color * (k * k * 0.9 + smoothstep(0.55, 1.0, k) * 0.8), 0.0);
}

// ---- つやのある粒 ----
struct Ball { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f, @location(2) soft: f32, @location(3) dim: f32, @location(4) center: vec3f, @location(5) size: f32 }
fn tint(v: vec3f) -> vec3f {
  let t = clamp(length(v) * scene.speed / ${FASTEST}, 0.0, 1.0);
  return mix(mix(SLOW, vec3f(${MIDDLE.join(',')}), smoothstep(0.2, 0.46, t)), FAST, smoothstep(0.44, 0.72, t));
}
@vertex fn ballVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let at = world(place[n].xyz); let depth = -(frame.view * vec4f(at, 1.0)).z;
  // カメラのすぐ前の粒は、見たい所をかくさないように小さくして消す
  let r = max(scene.radius, depth * 0.0011) * smoothstep(0.3, 0.55, depth / max(0.2, frame.focus)); let c = corner(i) * 1.04;
  return Ball(frame.viewProjection * vec4f(at + (cameraRight() * c.x + cameraUp() * c.y) * r, 1.0), c, tint(motion[n].xyz), smoothstep(0.012, 0.004, scene.radius), 1.0, at, r);
}
struct Shown { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn ballFragment(v: Ball) -> Shown {
  let r = length(v.uv); let blur = max(fwidth(r), 0.001);
  if (r > 1.0) { discard; }
  let z = sqrt(1.0 - r * r); let to = normalize(frame.eye - v.center);
  let n = normalize(cameraRight() * v.uv.x + cameraUp() * v.uv.y + cameraBack() * z);
  let key = normalize(vec3f(-0.55, 0.72, 0.42)); let face = dot(n, key);
  // 中へしみこむ光で、影の側もやわらかく色づく
  let soft = smoothstep(-0.65, 1.0, face); let away = pow(1.0 - max(0.0, dot(n, to)), 3.0);
  // 箱のまん中に近い粒ほど、まわりの粒にかくれて少し暗い
  let open = 0.62 + 0.38 * smoothstep(0.1, 0.62, length((v.center - vec3f(0.0, 0.5, 0.0)) / vec3f(scene.width, 1.0, 1.0)));
  var c = v.color * (0.09 + soft * soft * 1.25) * open + v.color * away * 0.75;
  c += room(reflect(-to, n)) * (0.05 + 0.5 * away) * (1.0 - v.soft);
  c = mix(c, v.color * 1.6, v.soft);
  let far = length(frame.eye - v.center) / max(0.2, frame.focus);
  c = mix(c, vec3f(0.012, 0.02, 0.05), smoothstep(1.05, 1.75, far) * 0.55);
  let edge = 1.0 - smoothstep(1.0 - blur * 1.6, 1.0, r);
  let clip = frame.viewProjection * vec4f(v.center + cameraBack() * z * v.size, 1.0);
  return Shown(vec4f(c * edge, edge), clip.z / clip.w);
}
// 速い粒ほど長い、動いてきた向きの尾
@vertex fn tailVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Line {
  let p = place[n]; let v = motion[n].xyz * scene.speed;
  let long = min(0.09, max(0.0, p.w)); let at = world(p.xyz);
  let depth = -(frame.view * vec4f(at, 1.0)).z; let k = f32(1u - (i >> 1u));
  var l = ribbon(at - v * long, at, max(scene.radius * mix(0.86, 0.1, k), depth * 0.0008) * smoothstep(0.3, 0.55, depth / max(0.2, frame.focus)), i, tint(motion[n].xyz) * (1.0 - k) * scene.head.w);
  return l;
}
@fragment fn tailFragment(v: Line) -> @location(0) vec4f { return vec4f(v.color * (1.0 - v.side * v.side), 0.0); }
@vertex fn ringVertex(@builtin(vertex_index) i: u32) -> Ball {
  let c = corner(i);
  let r = max(scene.radius, 0.014) + 0.02;
  return Ball(frame.viewProjection * vec4f(scene.head.xyz + (cameraRight() * c.x + cameraUp() * c.y) * r, 1.0), c, vec3f(1.0, 0.98, 0.85), 0.0, 1.0, scene.head.xyz, r);
}
@fragment fn ringFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  return vec4f(v.color * smoothstep(0.17, 0.0, abs(r - 0.83)) * 0.9, 0.0);
}

// ---- 壁に当たった印 ----
@vertex fn markVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ball {
  let hit = marks[n];
  let left = max(0.0, 1.0 - place[n].w / ${MARK_SECONDS});
  let c = corner(i) * select(0.0, 0.035 + 0.06 * (1.0 - left), left > 0.0);
  var offset = vec3f(0.0, c.x, c.y);
  if (hit.w > 0.5) { offset = vec3f(c.x, 0.0, c.y); }
  if (hit.w > 1.5) { offset = vec3f(c.x, c.y, 0.0); }
  return Ball(frame.viewProjection * vec4f(world(hit.xyz) + offset, 1.0), corner(i), vec3f(1.0, 0.72, 0.36), 1.0 - left, left * left * scene.marks, vec3f(0.0), 0.0);
}
@fragment fn markFragment(v: Ball) -> @location(0) vec4f {
  let r = length(v.uv);
  let ring = smoothstep(0.13, 0.0, abs(r - 0.82));
  let core = max(0.0, 1.0 - r);
  return vec4f(v.color * (core * core * (1.0 - v.soft) * 0.9 + ring * 0.5) * v.dim, 0.0);
}`;

export interface GasGpu {
  reset(particles: Particles, conditions: GasConditions): void;
  setConditions(conditions: GasConditions): void;
  step(steps: number): void;
  /** ここまでにはかった値を onSample へ送り、次の測定を始める */
  sample(): void;
  draw(camera: OrbitCamera, seconds: number, trail: Trail, effect: boolean, bare: boolean): void;
  /** 答え合わせ用に、粒の位置を読み出す */
  readPlace(): Promise<Float32Array>;
}

export async function createGasGpu(gpu: Gpu, maxCount: number, onSample: (sample: Sample) => void): Promise<GasGpu> {
  const { device, buffer } = gpu;
  const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
  const params = buffer(32, UNIFORM | COPY_DST);
  const place = buffer(maxCount * 16, STORAGE | COPY_DST | COPY_SRC);
  const motion = buffer(maxCount * 16, STORAGE | COPY_DST);
  const marks = buffer(maxCount * 16, STORAGE | COPY_DST);
  const tally = buffer(maxCount * 16, STORAGE | COPY_DST);
  const groups = buffer(Math.ceil(maxCount / GROUP) * 32, STORAGE);
  const result = buffer(RESULT_BYTES, STORAGE | COPY_SRC | COPY_DST);
  const readers = Array.from({ length: READERS }, () => ({ buffer: buffer(RESULT_BYTES, MAP_READ | COPY_DST), busy: false }));
  const layout = gpu.bindings(['uniform', 'write', 'write', 'write', 'write', 'write', 'write'], GPUShaderStage.COMPUTE);
  const group = gpu.bind(layout, [params, place, motion, marks, tally, groups, result]);

  const scene = buffer(32 + TRAIL * 16, UNIFORM | COPY_DST);
  const sceneLayout = gpu.bindings(['uniform', 'read', 'read', 'read'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const sceneGroup = gpu.bind(sceneLayout, [scene, place, motion, marks]);
  const picture = (name: string, extra: Partial<DrawOptions> = {}, fragment = name) =>
    gpu.draw({ code: DRAW, vertex: `${name}Vertex`, fragment: `${fragment}Fragment`, blend: 'add', layout: sceneLayout, ...extra });
  const [step, reduceGroups, reduceTotal, sky, floor, pane, line, trailLine, ball, tail, ring, mark] = await Promise.all([
    gpu.compute(COMPUTE, 'step', layout), gpu.compute(COMPUTE, 'reduceGroups', layout), gpu.compute(COMPUTE, 'reduceTotal', layout),
    picture('sky', { blend: 'none', depthTest: false }), picture('floor', { blend: 'none', depthWrite: true }), picture('pane'), picture('edge', {}, 'line'), picture('trail', {}, 'line'),
    picture('ball', { blend: 'over', depthWrite: true }), picture('tail'), picture('ring'), picture('mark'),
  ]);

  let conditions: GasConditions;
  let steps = 0;
  /** 条件が変わるたびに増やし、変わる前の測定の結果を見分ける */
  let epoch = 0;
  const data = new ArrayBuffer(32);
  const writeParams = (nextSteps: number) => {
    new Float32Array(data, 0, 3).set([conditions.width, conditions.speed, DT]);
    new Uint32Array(data, 16, 2).set([conditions.count, nextSteps]);
    device.queue.writeBuffer(params, 0, data);
  };
  const run = (record: (encoder: GPUCommandEncoder) => void) => {
    const encoder = device.createCommandEncoder();
    record(encoder);
    device.queue.submit([encoder.finish()]);
  };
  const clear = () => {
    steps = 0;
    epoch++;
    run((encoder) => encoder.clearBuffer(tally));
  };

  return {
    reset(particles, next) {
      if (gpu.closed) return;
      conditions = next;
      device.queue.writeBuffer(place, 0, particles.place as Float32Array<ArrayBuffer>);
      device.queue.writeBuffer(motion, 0, particles.motion as Float32Array<ArrayBuffer>);
      device.queue.writeBuffer(marks, 0, particles.marks as Float32Array<ArrayBuffer>);
      clear();
    },
    setConditions(next) {
      if (gpu.closed) return;
      conditions = next;
      clear();
    },
    step(count) {
      if (gpu.closed || count === 0) return;
      writeParams(count);
      run((encoder) => {
        const pass = encoder.beginComputePass();
        pass.setPipeline(step);
        pass.setBindGroup(0, group);
        pass.dispatchWorkgroups(Math.ceil(conditions.count / 64));
        pass.end();
      });
      steps += count;
    },
    sample() {
      // 読み取りが追いつかないときは集計を続け、次の機会に長い時間ぶんとしてまとめて読む。
      const reader = readers.find((r) => !r.busy);
      if (gpu.closed || steps === 0 || !reader) return;
      writeParams(0);
      run((encoder) => {
        encoder.clearBuffer(result);
        const pass = encoder.beginComputePass();
        pass.setBindGroup(0, group);
        pass.setPipeline(reduceGroups);
        pass.dispatchWorkgroups(Math.ceil(conditions.count / GROUP / 16));
        pass.setPipeline(reduceTotal);
        pass.dispatchWorkgroups(1);
        pass.end();
        encoder.copyBufferToBuffer(result, 0, reader.buffer, 0, RESULT_BYTES);
      });
      const measured = { conditions, steps, epoch };
      steps = 0;
      reader.busy = true;
      reader.buffer.mapAsync(GPUMapMode.READ).then(() => {
        const bytes = reader.buffer.getMappedRange().slice(0);
        reader.buffer.unmap();
        reader.busy = false;
        if (gpu.closed || measured.epoch !== epoch) return;
        const [x, y, z, hits, squares] = new Float32Array(bytes, 0, 5);
        onSample(sampleFromTally(
          { steps: measured.steps, hits, impulse: [x, y, z] }, measured.conditions,
          squares / measured.conditions.count, new Uint32Array(bytes, 32, SPEED_BINS),
        ));
      }).catch(() => gpu.fail('GPU からはかった値を読めません'));
    },
    draw(camera, seconds, trail, effect, bare) {
      if (gpu.closed) return;
      const { count, width, speed } = conditions;
      const values = new Float32Array(8 + TRAIL * 4);
      values.set([width, drawRadius(count), speed, effect && !bare ? markStrength(count) : 0, ...trail.head, effect ? Math.min(0.34, 7 / Math.sqrt(count)) : 0]);
      trail.points.forEach((p, i) => values.set([...p, (i + 1) / trail.points.length], 8 + i * 4));
      device.queue.writeBuffer(scene, 0, values);
      gpu.render(camera, seconds, { clear: [0.006, 0.008, 0.028], bloom: 0.42, exposure: 1.1 }, (pass) => {
        pass.setBindGroup(1, sceneGroup);
        const show = (pipeline: GPURenderPipeline, instances = 1) => {
          pass.setPipeline(pipeline);
          pass.draw(4, instances);
        };
        show(sky);
        show(floor);
        show(ball, count);
        show(pane, 6);
        show(line, 12);
        if (effect) show(tail, count);
        if (effect && !bare) show(mark, count);
        if (trail.points.length > 1) show(trailLine, trail.points.length - 1);
        show(ring);
      });
    },
    async readPlace() {
      const size = conditions.count * 16;
      const reader = buffer(size, MAP_READ | COPY_DST);
      run((encoder) => encoder.copyBufferToBuffer(place, 0, reader, 0, size));
      await reader.mapAsync(GPUMapMode.READ);
      const copy = new Float32Array(reader.getMappedRange().slice(0));
      reader.destroy();
      return copy;
    },
  };
}
