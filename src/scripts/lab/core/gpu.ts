// ABOUTME: WebGPU の準備と、四つの世界が共通に使う描画の土台（奥行き・なめらかな輪郭・光のにじみ・色の調整）です。
// ABOUTME: 準備の失敗は理由つきの Error、動作中の失敗は onFailure で知らせます。物理の計算はここに入れません。
import type { OrbitCamera } from './camera';

export const HDR: GPUTextureFormat = 'rgba16float';
const DEPTH: GPUTextureFormat = 'depth24plus';
const SAMPLES = 4;
const BLOOM_LEVELS = 5;

/** どのシェーダーからも @group(0) で読める、カメラと画面の情報 */
export const FRAME_WGSL = /* wgsl */ `
struct Frame {
  viewProjection: mat4x4f,
  view: mat4x4f,
  eye: vec3f, time: f32,
  size: vec2f, focus: f32, aspect: f32,
  // 操作のぶん中心をずらした量。背景の向きを合わせるのに使う
  shift: f32,
}
@group(0) @binding(0) var<uniform> frame: Frame;
fn corner(vertex: u32) -> vec2f { return vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0; }
fn cameraRight() -> vec3f { return vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); }
fn cameraUp() -> vec3f { return vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y); }
fn cameraBack() -> vec3f { return vec3f(frame.view[0].z, frame.view[1].z, frame.view[2].z); }
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn noise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn fbm(p: vec2f) -> f32 {
  var q = p; var sum = 0.0; var gain = 0.5;
  for (var i = 0; i < 4; i++) { sum += gain * noise(q); q = q * 2.03 + 17.0; gain *= 0.5; }
  return sum;
}`;

/** 立体の中の模様。使うシェーダーだけに足す */
export const NOISE3_WGSL = /* wgsl */ `
fn hash3(p: vec3f) -> f32 { let q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); let r = q + dot(q, q.yzx + 33.33); return fract((r.x + r.y) * r.z); }
fn noise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3f(1.0, 0.0, 0.0)), u.x), mix(hash3(i + vec3f(0.0, 1.0, 0.0)), hash3(i + vec3f(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(hash3(i + vec3f(0.0, 0.0, 1.0)), hash3(i + vec3f(1.0, 0.0, 1.0)), u.x), mix(hash3(i + vec3f(0.0, 1.0, 1.0)), hash3(i + vec3f(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
/** 細かさの違う模様を重ねる。octaves は、画面での大きさに合わせて減らす */
fn fbm3(p: vec3f, octaves: i32) -> f32 {
  var q = p + 31.7; var sum = 0.0; var gain = 0.5; var total = 0.0;
  for (var i = 0; i < octaves; i++) { sum += gain * noise3(q); total += gain; q = q.yzx * 2.03 + 11.3; gain *= 0.5; }
  return sum / total;
}
`;

export type Blend = 'none' | 'over' | 'add';
const BLENDS: Record<Blend, GPUBlendState | undefined> = {
  none: undefined,
  over: {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  },
  add: {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
  },
};

export interface DrawOptions {
  code: string;
  vertex: string;
  fragment: string;
  /** 二つ目のグループ。省くとカメラだけを使う */
  layout?: GPUBindGroupLayout;
  buffers?: GPUVertexBufferLayout[];
  blend?: Blend;
  depthWrite?: boolean;
  depthTest?: boolean;
  topology?: GPUPrimitiveTopology;
}

export interface Look { clear: [number, number, number]; bloom: number; exposure: number; focus?: number }

export interface Gpu {
  device: GPUDevice;
  frameLayout: GPUBindGroupLayout;
  frameGroup: GPUBindGroup;
  buffer(size: number, usage: number): GPUBuffer;
  /** 使い方の決まった束を、並び順どおりに作る */
  bindings(kinds: ('uniform' | 'read' | 'write' | 'dynamic')[], visibility: number): GPUBindGroupLayout;
  bind(layout: GPUBindGroupLayout, buffers: (GPUBuffer | GPUBufferBinding)[]): GPUBindGroup;
  compute(code: string, entryPoint: string, layout: GPUBindGroupLayout): Promise<GPUComputePipeline>;
  draw(options: DrawOptions): Promise<GPURenderPipeline>;
  render(camera: OrbitCamera, seconds: number, look: Look, scene: (pass: GPURenderPassEncoder) => void, before?: (encoder: GPUCommandEncoder) => void): void;
  fail(reason: string): void;
  readonly closed: boolean;
  destroy(): void;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** 表示の大きさに合わせて画素数をそろえる。細かすぎる画面では負担を抑える */
export function fitCanvas(canvas: HTMLCanvasElement, limit = 1.75): void {
  const ratio = Math.min(limit, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
}

const POST = /* wgsl */ `
@group(0) @binding(0) var linear: sampler;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var<uniform> look: vec4f;
struct Vertex { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn full(@builtin(vertex_index) i: u32) -> Vertex {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Vertex(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
fn blur(uv: vec2f, spread: f32) -> vec3f {
  let t = spread / vec2f(textureDimensions(source));
  var sum = textureSampleLevel(source, linear, uv, 0.0).rgb * 4.0;
  sum += (textureSampleLevel(source, linear, uv + vec2f(t.x, 0.0), 0.0).rgb + textureSampleLevel(source, linear, uv - vec2f(t.x, 0.0), 0.0).rgb
    + textureSampleLevel(source, linear, uv + vec2f(0.0, t.y), 0.0).rgb + textureSampleLevel(source, linear, uv - vec2f(0.0, t.y), 0.0).rgb) * 2.0;
  sum += textureSampleLevel(source, linear, uv + t, 0.0).rgb + textureSampleLevel(source, linear, uv - t, 0.0).rgb
    + textureSampleLevel(source, linear, uv + vec2f(t.x, -t.y), 0.0).rgb + textureSampleLevel(source, linear, uv + vec2f(-t.x, t.y), 0.0).rgb;
  return sum / 16.0;
}
@fragment fn bright(v: Vertex) -> @location(0) vec4f {
  let c = blur(v.uv, 1.0);
  let peak = max(c.r, max(c.g, c.b));
  return vec4f(c * clamp((peak - 0.75) / max(peak, 0.001), 0.0, 1.0), 1.0);
}
@fragment fn down(v: Vertex) -> @location(0) vec4f { return vec4f(blur(v.uv, 1.0), 1.0); }
@fragment fn up(v: Vertex) -> @location(0) vec4f { return vec4f(blur(v.uv, 1.4) * 0.85, 1.0); }
@fragment fn finish(v: Vertex) -> @location(0) vec4f {
  let edge = v.uv - 0.5;
  var c = textureSampleLevel(source, linear, v.uv, 0.0).rgb + textureSampleLevel(bloom, linear, v.uv, 0.0).rgb * look.x;
  c *= look.y * (1.0 - dot(edge, edge) * 0.45);
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  c = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308));
  return vec4f(c + (fract(sin(dot(v.position.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0);
}`;

/** 使えないときは、画面に出せる理由を持つ Error で失敗する */
export async function openGpu(canvas: HTMLCanvasElement, minStorageBytes: number, onFailure: (reason: string) => void): Promise<Gpu> {
  if (!navigator.gpu) throw new Error('このブラウザは WebGPU に対応していません');
  const adapter = await withTimeout(navigator.gpu.requestAdapter(), 4000, 'GPU の応答がありません');
  if (!adapter) throw new Error('使える GPU が見つかりません');
  if (adapter.info?.isFallbackAdapter) throw new Error('GPU の代わりのソフトウェアしか使えません');
  if (adapter.limits.maxStorageBufferBindingSize < minStorageBytes) throw new Error('GPU の上限が足りません');
  const device = await withTimeout(adapter.requestDevice(), 4000, 'GPU の準備が終わりません');
  try {
    return await build(canvas, device, onFailure);
  } catch (error) {
    device.destroy();
    throw error;
  }
}

async function build(canvas: HTMLCanvasElement, device: GPUDevice, onFailure: (reason: string) => void): Promise<Gpu> {
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU の画面を作れません');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  let closed = false;
  const fail = (reason: string) => {
    if (closed) return;
    closed = true;
    device.destroy();
    onFailure(reason);
  };
  device.lost.then((info) => { if (info.reason !== 'destroyed') fail('GPU とのつながりが切れました'); });
  device.addEventListener('uncapturederror', () => fail('GPU の計算でエラーが起きました'));

  const { UNIFORM, COPY_DST } = GPUBufferUsage;
  const buffer = (size: number, usage: number) => device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage });
  const bindings: Gpu['bindings'] = (kinds, visibility) => device.createBindGroupLayout({
    entries: kinds.map((kind, binding) => ({
      binding, visibility,
      buffer: {
        type: kind === 'read' ? 'read-only-storage' : kind === 'write' ? 'storage' : 'uniform',
        hasDynamicOffset: kind === 'dynamic',
      } as GPUBufferBindingLayout,
    })),
  });
  const bind: Gpu['bind'] = (layout, buffers) => device.createBindGroup({
    layout, entries: buffers.map((b, binding) => ({ binding, resource: 'buffer' in b ? b : { buffer: b } })),
  });

  const frame = buffer(176, UNIFORM | COPY_DST);
  const frameLayout = bindings(['uniform'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const frameGroup = bind(frameLayout, [frame]);
  const frameData = new Float32Array(44);

  // ---- 光のにじみと仕上げ ----
  const lookBuffer = buffer(16, UNIFORM | COPY_DST);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const postLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: {} },
    ],
  });
  const postModule = device.createShaderModule({ code: POST });
  const post = (entryPoint: string, target: GPUTextureFormat, blend?: GPUBlendState) => device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [postLayout] }),
    vertex: { module: postModule, entryPoint: 'full' },
    fragment: { module: postModule, entryPoint, targets: [{ format: target, blend }] },
  });
  const [bright, down, up, finish] = await withTimeout(
    Promise.all([post('bright', HDR), post('down', HDR), post('up', HDR, BLENDS.add), post('finish', format)]), 8000, 'GPU の描画の準備が終わりません');

  let targets: { width: number; height: number; color: GPUTextureView; depth: GPUTextureView; resolved: GPUTextureView; bloom: GPUTextureView[]; textures: GPUTexture[]; groups: GPUBindGroup[]; upGroups: GPUBindGroup[]; last: GPUBindGroup } | null = null;
  function resize() {
    fitCanvas(canvas);
    const { width, height } = canvas;
    if (targets?.width === width && targets.height === height) return targets;
    targets?.textures.forEach((t) => t.destroy());
    const textures: GPUTexture[] = [];
    const texture = (size: [number, number], f: GPUTextureFormat, sampleCount = 1) => {
      const t = device.createTexture({ size, format: f, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT | (sampleCount === 1 ? GPUTextureUsage.TEXTURE_BINDING : 0) });
      textures.push(t);
      return t.createView();
    };
    const color = texture([width, height], HDR, SAMPLES), depth = texture([width, height], DEPTH, SAMPLES), resolved = texture([width, height], HDR);
    const bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) => texture([Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))], HDR));
    const group = (a: GPUTextureView, b: GPUTextureView) => device.createBindGroup({
      layout: postLayout, entries: [{ binding: 0, resource: sampler }, { binding: 1, resource: a }, { binding: 2, resource: b }, { binding: 3, resource: { buffer: lookBuffer } }],
    });
    targets = {
      width, height, color, depth, resolved, bloom, textures,
      groups: bloom.map((_, i) => group(i ? bloom[i - 1] : resolved, resolved)),
      upGroups: bloom.map((view) => group(view, resolved)),
      last: group(resolved, bloom[0]),
    };
    return targets;
  }

  return {
    device, frameLayout, frameGroup, buffer, bindings, bind, fail,
    get closed() { return closed; },
    compute(code, entryPoint, layout) {
      return device.createComputePipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module: device.createShaderModule({ code }), entryPoint },
      });
    },
    draw(o) {
      const module = device.createShaderModule({ code: FRAME_WGSL + o.code });
      return device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: o.layout ? [frameLayout, o.layout] : [frameLayout] }),
        vertex: { module, entryPoint: o.vertex, buffers: o.buffers },
        fragment: { module, entryPoint: o.fragment, targets: [{ format: HDR, blend: BLENDS[o.blend ?? 'none'] }] },
        primitive: { topology: o.topology ?? 'triangle-strip' },
        multisample: { count: SAMPLES },
        depthStencil: { format: DEPTH, depthWriteEnabled: o.depthWrite ?? false, depthCompare: o.depthTest === false ? 'always' : 'less-equal' },
      });
    },
    render(camera, seconds, look, scene, before) {
      if (closed) return;
      const t = resize();
      camera.aspect = t.width / t.height;
      frameData.set(camera.viewProjection, 0);
      frameData.set(camera.view, 16);
      frameData.set([...camera.eye, seconds, t.width, t.height, look.focus ?? camera.distance, camera.aspect, camera.shift * 2], 32);
      device.queue.writeBuffer(frame, 0, frameData);
      device.queue.writeBuffer(lookBuffer, 0, new Float32Array([look.bloom, look.exposure, 0, 0]));
      const encoder = device.createCommandEncoder();
      before?.(encoder);
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: t.color, resolveTarget: t.resolved, loadOp: 'clear', storeOp: 'discard', clearValue: [...look.clear, 1] }],
        depthStencilAttachment: { view: t.depth, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
      });
      pass.setBindGroup(0, frameGroup);
      scene(pass);
      pass.end();
      const fill = (view: GPUTextureView, pipeline: GPURenderPipeline, group: GPUBindGroup, keep = false) => {
        const p = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: keep ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
        p.setPipeline(pipeline);
        p.setBindGroup(0, group);
        p.draw(3);
        p.end();
      };
      t.bloom.forEach((view, i) => fill(view, i ? down : bright, t.groups[i]));
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) fill(t.bloom[i], up, t.upGroups[i + 1], true);
      fill(context.getCurrentTexture().createView(), finish, t.last);
      device.queue.submit([encoder.finish()]);
    },
    destroy() {
      closed = true;
      device.destroy();
    },
  };
}
