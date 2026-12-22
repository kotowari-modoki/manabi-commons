// ABOUTME: 粒の更新・力積の集計・分布の計数を WebGPU の compute shader で行い、同じバッファから描画します。
// ABOUTME: 準備の失敗、装置の喪失、実行中のエラーは onFailure で知らせ、CPU 版への切りかえは呼び出し側にまかせます。
import {
  DT, MARK_SECONDS, SPEED_BINS, SPEED_BIN_WIDTH, sampleFromTally,
  type GasConditions,
} from './gas-model';
import {
  FASTEST_COLOR, MARGIN, VIEW_HEIGHT, VIEW_WIDTH, drawRadius, fitCanvas, markAlpha,
  type BackendEvents, type GasBackend,
} from './gas-view';

/** 一つのグループが足し合わせる粒の数 */
const GROUP = 256;
const RESULT_BYTES = 16 + SPEED_BINS * 4;
/** 読み取り中でも次の測定を始められるように用意する、読み取り用バッファの数 */
const READERS = 3;

const COMPUTE = /* wgsl */ `
struct Params {
  width: f32, height: f32, speed: f32, dt: f32,
  count: u32, steps: u32, pad0: u32, pad1: u32,
}
struct Result {
  total: vec4f,
  bins: array<atomic<u32>, ${SPEED_BINS}>,
}
@group(0) @binding(0) var<uniform> params: Params;
// state: x, y, vx, vy ／ marks: x, y, 当たってからの秒, 強さ ／ tally: 左右の力積, 上下の力積, 回数, 未使用
@group(0) @binding(1) var<storage, read_write> state: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> marks: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> tally: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> groups: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> result: Result;

// gas-model.ts の stepParticles と同じ順序の計算。力積は粒ごとの欄に足すので、書きこみは競合しない。
@compute @workgroup_size(64)
fn step(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  let stride = vec2f(params.speed * params.dt / params.width, params.speed * params.dt / params.height);
  var p = state[i].xy;
  var v = state[i].zw;
  var mark = marks[i];
  var sum = tally[i];
  for (var s = 0u; s < params.steps; s++) {
    mark.z += params.dt;
    p += v * stride;
    if (p.x < 0.0 || p.x > 1.0) {
      p.x = select(2.0 - p.x, -p.x, p.x < 0.0);
      v.x = -v.x;
      let hit = abs(v.x) * params.speed;
      sum += vec4f(2.0 * hit, 0.0, 1.0, 0.0);
      mark = vec4f(select(1.0, 0.0, p.x < 0.5), p.y, 0.0, hit);
    }
    if (p.y < 0.0 || p.y > 1.0) {
      p.y = select(2.0 - p.y, -p.y, p.y < 0.0);
      v.y = -v.y;
      let hit = abs(v.y) * params.speed;
      sum += vec4f(0.0, 2.0 * hit, 1.0, 0.0);
      mark = vec4f(p.x, select(1.0, 0.0, p.y < 0.5), 0.0, hit);
    }
  }
  state[i] = vec4f(p, v);
  marks[i] = mark;
  tally[i] = sum;
}

// 一段目: 粒 ${GROUP} 個ごとに力積・回数・速度の二乗を足し、速さの分布を数える。
@compute @workgroup_size(16)
fn reduceGroups(@builtin(global_invocation_id) id: vec3u) {
  let first = id.x * ${GROUP}u;
  if (first >= params.count) { return; }
  var sum = vec4f(0.0);
  for (var i = first; i < min(first + ${GROUP}u, params.count); i++) {
    let v = state[i].zw;
    let square = dot(v, v);
    sum += vec4f(tally[i].xyz, square);
    tally[i] = vec4f(0.0);
    let bin = min(u32(sqrt(square) / ${SPEED_BIN_WIDTH}), ${SPEED_BINS - 1}u);
    atomicAdd(&result.bins[bin], 1u);
  }
  groups[id.x] = sum;
}

// 二段目: グループの合計を一つにまとめる。
@compute @workgroup_size(1)
fn reduceTotal() {
  var sum = vec4f(0.0);
  for (var g = 0u; g < (params.count + ${GROUP - 1}u) / ${GROUP}u; g++) { sum += groups[g]; }
  result.total = sum;
}`;

const DRAW = /* wgsl */ `
struct View {
  origin: vec2f, scale: vec2f,
  unit: vec2f, radius: f32, speed: f32,
  slow: vec4f, fast: vec4f, mark: vec4f, ink: vec4f,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> state: array<vec4f>;
@group(0) @binding(2) var<storage, read> marks: array<vec4f>;

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) corner: vec2f,
  @location(1) color: vec4f,
  @location(2) hole: f32,
}
fn corner(vertex: u32) -> vec2f {
  return vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
}
fn place(at: vec2f, radius: f32, vertex: u32, color: vec4f, hole: f32) -> Vertex {
  let c = corner(vertex);
  return Vertex(vec4f(view.origin + at * view.scale + c * radius * view.unit, 0.0, 1.0), c, color, hole);
}
@vertex fn particle(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Vertex {
  let s = state[i];
  let t = clamp(length(s.zw) * view.speed / ${FASTEST_COLOR}, 0.0, 1.0);
  return place(s.xy, view.radius, vertex, mix(view.slow, view.fast, t), 0.0);
}
@vertex fn mark(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Vertex {
  let m = marks[i];
  let left = max(0.0, 1.0 - m.z / ${MARK_SECONDS});
  return place(m.xy, select(0.0, 0.035, left > 0.0), vertex, vec4f(view.mark.rgb, view.mark.a * left), 0.0);
}
@vertex fn focus(@builtin(vertex_index) vertex: u32) -> Vertex {
  let radius = max(view.radius, 0.012) + 0.012;
  return place(state[0].xy, radius, vertex, view.ink, 1.0 - 0.009 / radius);
}
@fragment fn disc(in: Vertex) -> @location(0) vec4f {
  let r = length(in.corner);
  let soft = fwidth(r);
  let alpha = in.color.a * (1.0 - smoothstep(1.0 - soft, 1.0, r)) * select(1.0, smoothstep(in.hole - soft, in.hole, r), in.hole > 0.0);
  return vec4f(in.color.rgb * alpha, alpha);
}`;

export interface WebGpuBackend extends GasBackend {
  /** 答え合わせ用に、粒の状態を読み出す */
  readState(): Promise<Float32Array>;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** 使えないときは、理由を持つ Error で失敗する */
export async function createWebGpuBackend(
  canvas: HTMLCanvasElement,
  maxCount: number,
  events: BackendEvents,
): Promise<WebGpuBackend> {
  if (!navigator.gpu) throw new Error('このブラウザは WebGPU に対応していません');
  const adapter = await withTimeout(navigator.gpu.requestAdapter(), 4000, 'GPU の応答がありません');
  if (!adapter) throw new Error('使える GPU が見つかりません');
  if (adapter.info?.isFallbackAdapter) throw new Error('GPU の代わりのソフトウェアしか使えません');
  const { limits } = adapter;
  if (limits.maxStorageBuffersPerShaderStage < 5 || limits.maxStorageBufferBindingSize < maxCount * 16) {
    throw new Error('GPU の上限が足りません');
  }
  const device = await withTimeout(adapter.requestDevice(), 4000, 'GPU の準備が終わりません');

  let closed = false;
  const fail = (reason: string) => {
    if (closed) return;
    closed = true;
    device.destroy();
    events.onFailure(reason);
  };

  try {
    return await build();
  } catch (error) {
    closed = true;
    device.destroy();
    throw error;
  }

  async function build(): Promise<WebGpuBackend> {
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('WebGPU の画面を作れません');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'premultiplied' });

    const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
    const buffer = (size: number, usage: number) => device.createBuffer({ size, usage });
    const params = buffer(32, UNIFORM | COPY_DST);
    const view = buffer(96, UNIFORM | COPY_DST);
    const state = buffer(maxCount * 16, STORAGE | COPY_DST | COPY_SRC);
    const marks = buffer(maxCount * 16, STORAGE | COPY_DST);
    const tally = buffer(maxCount * 16, STORAGE | COPY_DST);
    const groups = buffer(Math.ceil(maxCount / GROUP) * 16, STORAGE);
    const result = buffer(RESULT_BYTES, STORAGE | COPY_SRC | COPY_DST);
    const readers = Array.from({ length: READERS }, () => ({ buffer: buffer(RESULT_BYTES, MAP_READ | COPY_DST), busy: false }));

    const computeModule = device.createShaderModule({ code: COMPUTE });
    const drawModule = device.createShaderModule({ code: DRAW });
    const computeLayout = device.createBindGroupLayout({
      entries: [0, 1, 2, 3, 4, 5].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: binding === 0 ? 'uniform' : 'storage' } as GPUBufferBindingLayout,
      })),
    });
    const drawLayout = device.createBindGroupLayout({
      entries: [0, 1, 2].map((binding) => ({
        binding,
        visibility: GPUShaderStage.VERTEX,
        buffer: { type: binding === 0 ? 'uniform' : 'read-only-storage' } as GPUBufferBindingLayout,
      })),
    });
    const bind = (layout: GPUBindGroupLayout, buffers: GPUBuffer[]) =>
      device.createBindGroup({ layout, entries: buffers.map((b, binding) => ({ binding, resource: { buffer: b } })) });
    const computeGroup = bind(computeLayout, [params, state, marks, tally, groups, result]);
    const drawGroup = bind(drawLayout, [view, state, marks]);

    const compute = (entryPoint: string) =>
      device.createComputePipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [computeLayout] }),
        compute: { module: computeModule, entryPoint },
      });
    const over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    const render = (entryPoint: string) =>
      device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [drawLayout] }),
        vertex: { module: drawModule, entryPoint },
        fragment: { module: drawModule, entryPoint: 'disc', targets: [{ format, blend: { color: over, alpha: over } }] },
        primitive: { topology: 'triangle-strip' },
      });
    const [stepPipeline, groupsPipeline, totalPipeline, particlePipeline, markPipeline, focusPipeline] = await withTimeout(
      Promise.all([compute('step'), compute('reduceGroups'), compute('reduceTotal'), render('particle'), render('mark'), render('focus')]),
      8000,
      'GPU の計算の準備が終わりません',
    );

    device.lost.then((info) => {
      if (info.reason !== 'destroyed') fail('GPU とのつながりが切れました');
    });
    device.addEventListener('uncapturederror', () => fail('GPU の計算でエラーが起きました'));

    let conditions: GasConditions;
    let steps = 0;
    /** 条件が変わるたびに増やし、変わる前の測定の結果を見分ける */
    let epoch = 0;

    const paramData = new ArrayBuffer(32);
    const writeParams = (nextSteps: number) => {
      new Float32Array(paramData, 0, 4).set([conditions.width, conditions.height, conditions.speed, DT]);
      new Uint32Array(paramData, 16, 2).set([conditions.count, nextSteps]);
      device.queue.writeBuffer(params, 0, paramData);
    };
    const clearTally = () => {
      steps = 0;
      epoch++;
      const encoder = device.createCommandEncoder();
      encoder.clearBuffer(tally);
      device.queue.submit([encoder.finish()]);
    };

    return {
      kind: 'webgpu',
      reset(particles, next) {
        if (closed) return;
        conditions = next;
        device.queue.writeBuffer(state, 0, particles.state as Float32Array<ArrayBuffer>);
        device.queue.writeBuffer(marks, 0, particles.marks as Float32Array<ArrayBuffer>);
        clearTally();
      },
      setConditions(next) {
        if (closed) return;
        conditions = next;
        clearTally();
      },
      step(count) {
        if (closed || count === 0) return;
        writeParams(count);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(stepPipeline);
        pass.setBindGroup(0, computeGroup);
        pass.dispatchWorkgroups(Math.ceil(conditions.count / 64));
        pass.end();
        device.queue.submit([encoder.finish()]);
        steps += count;
      },
      sample() {
        // 読み取りが追いつかないときは集計を続け、次の機会に長い時間ぶんとしてまとめて読む。
        const reader = readers.find((r) => !r.busy);
        if (closed || steps === 0 || !reader) return;
        writeParams(0);
        const encoder = device.createCommandEncoder();
        encoder.clearBuffer(result);
        const pass = encoder.beginComputePass();
        pass.setBindGroup(0, computeGroup);
        pass.setPipeline(groupsPipeline);
        pass.dispatchWorkgroups(Math.ceil(conditions.count / GROUP / 16));
        pass.setPipeline(totalPipeline);
        pass.dispatchWorkgroups(1);
        pass.end();
        encoder.copyBufferToBuffer(result, 0, reader.buffer, 0, RESULT_BYTES);
        device.queue.submit([encoder.finish()]);
        const measured = { conditions, steps, epoch };
        steps = 0;
        reader.busy = true;
        reader.buffer.mapAsync(GPUMapMode.READ).then(() => {
          const bytes = reader.buffer.getMappedRange().slice(0);
          reader.buffer.unmap();
          reader.busy = false;
          if (closed || measured.epoch !== epoch) return;
          const [impulseX, impulseY, hits, squares] = new Float32Array(bytes, 0, 4);
          events.onSample(sampleFromTally(
            { steps: measured.steps, hits, impulseX, impulseY },
            measured.conditions,
            squares / measured.conditions.count,
            new Uint32Array(bytes, 16, SPEED_BINS),
          ));
        }).catch(() => fail('GPU からはかった値を読めません'));
      },
      draw(style) {
        if (closed) return;
        fitCanvas(canvas);
        const { width, height, count, speed } = conditions;
        const unit = [2 / VIEW_WIDTH, 2 / VIEW_HEIGHT];
        device.queue.writeBuffer(view, 0, new Float32Array([
          -1 + MARGIN * unit[0], -1 + MARGIN * unit[1], width * unit[0], height * unit[1],
          unit[0], unit[1], Math.max(drawRadius(count), VIEW_WIDTH / canvas.width), speed,
          ...style.slow, 1, ...style.fast, 1, ...style.mark, markAlpha(count), ...style.ink, 1,
        ]));
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        });
        pass.setBindGroup(0, drawGroup);
        if (style.showMarks) {
          pass.setPipeline(markPipeline);
          pass.draw(4, count);
        }
        pass.setPipeline(particlePipeline);
        pass.draw(4, count);
        pass.setPipeline(focusPipeline);
        pass.draw(4);
        pass.end();
        device.queue.submit([encoder.finish()]);
      },
      async readState() {
        const size = conditions.count * 16;
        const reader = buffer(size, MAP_READ | COPY_DST);
        const encoder = device.createCommandEncoder();
        encoder.copyBufferToBuffer(state, 0, reader, 0, size);
        device.queue.submit([encoder.finish()]);
        await reader.mapAsync(GPUMapMode.READ);
        const copy = new Float32Array(reader.getMappedRange().slice(0));
        reader.destroy();
        return copy;
      },
      destroy() {
        closed = true;
        device.destroy();
      },
    };
  }
}
