// ABOUTME: WebGL2 renderer for the AI-Zemi scenes: sun shadows, soft contact shade, surfaces, glow and tone mapping.
// ABOUTME: Draws one static mesh plus instanced props, and lowers its own quality on devices that cannot keep up.

import { type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { placementRow, type Prop } from './ai-zemi-shapes';

export type Mat4 = Float32Array;

/** The light and air of a scene. Colours are ordinary sRGB values from 0 to 1. */
export interface SceneLook {
  /** Colour of the air near the horizon. */
  sky: Vec3;
  /** Direction towards the sun or moon. */
  sun?: Vec3;
  sunColor?: Vec3;
  /** 1 = clear noon, 0 = no direct light. Lower values also soften the shadows. */
  sunPower?: number;
  /** Strength of the light from the sky. */
  ambient?: number;
}

export interface View { matrix: Mat4; eye: Vec3 }

/** 2 = everything, 1 = no contact shade and smaller buffers, 0 = plain light with a small shadow. */
export type Quality = 0 | 1 | 2;

export interface Stage {
  gl: WebGL2RenderingContext;
  setBase: (mesh: MeshBuilder) => void;
  setMoving: (mesh: MeshBuilder) => void;
  setProps: (props: Prop[]) => void;
  setLook: (look: SceneLook) => void;
  render: (view: View, seconds: number) => void;
  /** Tells the renderer how long a frame took, so that slow devices get a lighter picture. */
  noteFrame: (milliseconds: number) => void;
  quality: () => Quality;
  dispose: () => void;
}

export function getWebGL2(canvas: HTMLCanvasElement, options: WebGLContextAttributes = {}): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', ...options });
  } catch {
    return null;
  }
}

export function linkProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source.trim());
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      console.warn('[ai-zemi] shader failed:', gl.getShaderInfoLog(shader));
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  if (!gl.isContextLost()) console.warn('[ai-zemi] program failed:', gl.getProgramInfoLog(program));
  gl.deleteProgram(program);
  return null;
}

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const FINISH_GLSL = `// Compress only the brightest channel, so that red stays red and blue stays blue.
vec3 finish(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  float mapped = peak * (1.0 + peak / 9.0) / (0.56 + peak * 0.74);
  return pow(max(c * mapped / max(peak, 1e-5), 0.0), vec3(1.0 / 2.2));
}
`;

/** Shared by the scene and the island map, so that both are lit the same way. */
export const LIGHT_GLSL = `
uniform mat4 uShadowMatrix;
uniform sampler2DShadow uShadow;
uniform vec3 uSun, uSunColor, uSkyColor;
uniform float uAmbient, uShadowTexel;
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
${FINISH_GLSL}float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float sunlight(vec3 p, vec3 n) {
  // Moving the sample along the normal hides the striped self-shadow on slopes.
  vec4 q = uShadowMatrix * vec4(p + n * uShadowTexel * 2.2, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
  float texel = 1.0 / float(textureSize(uShadow, 0).x), light = 0.0;
  s.z -= 0.0008;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    light += texture(uShadow, s + vec3(vec2(x, y) * texel * 1.3, 0.0));
  }
  return light / 9.0;
}
vec3 skyLight(vec3 d) {
  vec3 horizon = toLinear(uSkyColor);
  vec3 zenith = horizon * vec3(0.5, 0.74, 0.98);
  vec3 ground = horizon * vec3(0.62, 0.57, 0.48);
  return d.y > 0.0 ? mix(horizon, zenith, 1.0 - exp(-2.6 * d.y)) : mix(horizon, ground, 1.0 - exp(4.0 * d.y));
}
`;

const SCENE_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aSurface;
layout(location = 4) in vec4 iRow0;
layout(location = 5) in vec4 iRow1;
layout(location = 6) in vec4 iRow2;
layout(location = 7) in vec4 iTint;
uniform mat4 uViewProj;
uniform float uTime;
uniform bool uShadowPass;
out vec3 vPos;
out vec3 vNormal;
out vec3 vColor;
out vec3 vLocal;
flat out int vSurface;
void main() {
  vec4 local = vec4(aPos, 1.0);
  vec3 world = vec3(dot(iRow0, local), dot(iRow1, local), dot(iRow2, local));
  mat3 m = transpose(mat3(iRow0.xyz, iRow1.xyz, iRow2.xyz));
  vec3 scale = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  vNormal = m * (aNormal / max(scale, 1e-6));
  vSurface = int(aSurface + 0.5);
  // Leaves and grass sway a little, more at the top.
  if (vSurface == 7) world.x += 0.022 * aPos.y * sin(1.7 * uTime + 2.1 * world.x + 1.3 * world.z);
  vColor = all(greaterThan(aColor, vec3(0.9995))) && all(lessThan(aColor, vec3(1.0005))) ? iTint.rgb : aColor;
  vPos = world;
  vLocal = aPos;
  gl_Position = uViewProj * vec4(world, 1.0);
  // Lamps, light rays and water do not block the sun.
  if (uShadowPass && (vSurface == 6 || max(vColor.r, max(vColor.g, vColor.b)) > 1.02)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const SCENE_FS = `${HEAD}${LIGHT_GLSL}
in vec3 vPos;
in vec3 vNormal;
in vec3 vColor;
in vec3 vLocal;
flat in int vSurface;
uniform vec3 uEye;
uniform float uTime;
out vec4 outColor;
void main() {
  // Colours above 1 are light sources: 1 / 0.45 stands for full brightness.
  if (max(vColor.r, max(vColor.g, vColor.b)) > 1.02) {
    outColor = vec4(toLinear(min(vColor * 0.45, 1.0)) * 1.7, 1.0);
    return;
  }
  vec3 n = normalize(vNormal), view = normalize(uEye - vPos);
  if (dot(n, view) < 0.0) n = -n;
  vec3 color = toLinear(vColor);
  float rough = 0.75, shine = 0.04, metal = 0.0;
  if (vSurface == 1) {
    vec2 g = abs(n.y) > 0.6 ? vLocal.xz : vec2(vLocal.x + vLocal.z, vLocal.y);
    float ringed = noise(g * vec2(3.0, 34.0)) * 0.6 + noise(g * vec2(9.0, 90.0)) * 0.4;
    color *= 0.78 + 0.4 * ringed;
    rough = 0.6;
  } else if (vSurface == 2) {
    rough = 0.28; shine = 0.6; metal = 0.75;
  } else if (vSurface == 3) {
    rough = 0.16; shine = 0.07;
  } else if (vSurface == 4) {
    if (n.y > 0.5) {
      float patches = noise(vPos.xz * 1.6), blades = noise(vPos.xz * vec2(46.0, 30.0));
      color *= mix(vec3(0.8, 0.86, 0.72), vec3(1.14, 1.1, 1.02), patches) * (0.84 + 0.32 * blades);
    }
    rough = 0.95;
  } else if (vSurface == 5) {
    color *= 0.74 + 0.3 * noise(vPos.xz * 19.0 + vPos.y * 23.0) + 0.24 * noise(vPos.xz * 5.0 + vPos.y * 9.0);
    rough = 1.0;
  } else if (vSurface == 6) {
    vec2 w = vPos.xz * 5.5;
    float e = 0.16;
    #define WAVE(q) (noise((q) + vec2(uTime * 0.5, uTime * 0.3)) + 0.5 * noise((q) * 2.2 - vec2(uTime * 0.6, 0.0)))
    if (n.y > 0.5) n = normalize(vec3(WAVE(w - vec2(e, 0)) - WAVE(w + vec2(e, 0)), 3.2, WAVE(w - vec2(0, e)) - WAVE(w + vec2(0, e))));
    else color *= 0.82 + 0.3 * noise(vec2(vPos.x + vPos.z, vPos.y * 1.7 - uTime * 0.12) * 3.2);
    rough = 0.08; shine = 0.05;
  } else if (vSurface == 7) {
    color *= 0.86 + 0.28 * noise(vLocal.xy * 21.0 + vLocal.z * 17.0);
    rough = 0.8;
  } else if (vSurface == 8) {
    color *= 0.8 + 0.36 * noise(vPos.xz * 7.0 + vPos.y * 13.0);
    rough = 0.9;
  }
  vec3 sun = normalize(uSun), halfway = normalize(sun + view);
  float facing = dot(n, sun), lit = facing > 0.0 ? sunlight(vPos, n) : 0.0;
  // Leaves let some sun through.
  float diffuse = vSurface == 7 ? max(0.75 * facing + 0.25, 0.0) * mix(0.55, 1.0, lit) : max(facing, 0.0) * lit;
  float fresnel = shine + (1.0 - shine) * pow(1.0 - max(dot(n, view), 0.0), 5.0) * (1.0 - rough);
  float power = 2.0 / max(pow(rough, 4.0), 1e-3);
  float glint = pow(max(dot(n, halfway), 0.0), power) * (power + 8.0) / 25.0;
  vec3 tint = mix(vec3(1.0), color, metal);
  vec3 light = uSunColor * diffuse + skyLight(n) * uAmbient;
  vec3 mirrored = skyLight(reflect(-view, n)) * uAmbient * 1.25 * tint * fresnel;
  vec3 result = color * light * (1.0 - metal * 0.55) * (1.0 - fresnel * 0.6) + mirrored
    + uSunColor * tint * min(glint, 14.0) * fresnel * lit * max(facing, 0.0);
  outColor = vec4(result, 1.0);
}`;

const SHADOW_FS = `${HEAD}
in vec3 vColor;
void main() {}`;

export const FULLSCREEN_VS = `${HEAD}
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
}`;

const SKY_FS = `${HEAD}${LIGHT_GLSL}
in vec2 vUv;
uniform mat4 uInverse;
uniform vec3 uEye;
out vec4 outColor;
void main() {
  vec4 far = uInverse * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w - uEye);
  // The camera looks down at small models, so the backdrop follows the screen more than the true horizon.
  vec3 c = skyLight(normalize(vec3(d.x, mix(d.y, vUv.y * 0.8 - 0.12, 0.8), d.z)));
  float glow = max(dot(d, normalize(uSun)), 0.0);
  outColor = vec4(c + uSunColor * (0.05 * pow(glow, 5.0) + 0.2 * pow(glow, 60.0)), 1.0);
}`;

const CONTACT_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uDepth;
uniform mat4 uInverse;
uniform vec2 uSize;
uniform float uReach;
out vec4 outColor;
vec3 place(vec2 uv) {
  vec4 p = uInverse * vec4(vec3(uv, textureLod(uDepth, uv, 0.0).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  float depth = textureLod(uDepth, vUv, 0.0).r;
  if (depth >= 0.99999) { outColor = vec4(1.0); return; }
  vec3 p = place(vUv);
  vec2 texel = 1.0 / uSize;
  vec3 r = place(vUv + vec2(texel.x, 0.0)) - p, l = p - place(vUv - vec2(texel.x, 0.0));
  vec3 u = place(vUv + vec2(0.0, texel.y)) - p, d = p - place(vUv - vec2(0.0, texel.y));
  vec3 n = normalize(cross(dot(r, r) < dot(l, l) ? r : l, dot(u, u) < dot(d, d) ? u : d));
  // The size of the reach on screen follows from the distance to a neighbouring pixel.
  float radius = clamp(uReach / max(min(length(r), length(l)), 1e-4), 3.0, 60.0);
  float angle = 6.283 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), shade = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + 0.5) / 12.0, a = angle + float(i) * 2.399963;
    vec3 v = place(vUv + vec2(cos(a), sin(a)) * sqrt(t) * radius * texel) - p;
    float q = dot(v, v);
    shade += max(dot(v, n) - 0.012 * uReach, 0.0) / (sqrt(q) + 1e-4) * smoothstep(uReach * uReach * 2.2, 0.0, q);
  }
  outColor = vec4(clamp(1.0 - shade * 0.17, 0.0, 1.0));
}`;

export const SHRINK_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uStep;
uniform float uCut;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture(uImage, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uStep).rgb, vec3(8.0));
  c *= 0.25;
  float bright = max(c.r, max(c.g, c.b));
  outColor = vec4(c * smoothstep(uCut, uCut * 1.8, bright), 1.0);
}`;

export const BLUR_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uStep;
out vec4 outColor;
void main() {
  vec4 c = texture(uImage, vUv) * 0.227;
  c += (texture(uImage, vUv + uStep * 1.3846) + texture(uImage, vUv - uStep * 1.3846)) * 0.3162;
  c += (texture(uImage, vUv + uStep * 3.2308) + texture(uImage, vUv - uStep * 3.2308)) * 0.0703;
  outColor = c;
}`;

const FINISH_FS = `${HEAD}${FINISH_GLSL}
in vec2 vUv;
uniform sampler2D uImage, uContact, uGlow;
uniform float uGlowAmount, uShade;
out vec4 outColor;
void main() {
  vec3 c = texture(uImage, vUv).rgb;
  c *= mix(1.0, texture(uContact, vUv).r, uShade);
  c += texture(uGlow, vUv).rgb * uGlowAmount;
  vec2 q = vUv - 0.5;
  c = finish(c * (1.0 - 0.3 * dot(q, q)));
  c += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

/** Inverse of a 4×4 matrix by elimination; returns the identity for a singular one. */
export function invert(m: Mat4): Mat4 {
  const rows = [0, 1, 2, 3].map(r => [...[0, 1, 2, 3].map(c => m[c * 4 + r]), ...[0, 1, 2, 3].map(c => (c === r ? 1 : 0))]);
  for (let i = 0; i < 4; i += 1) {
    let best = i;
    for (let r = i + 1; r < 4; r += 1) if (Math.abs(rows[r][i]) > Math.abs(rows[best][i])) best = r;
    [rows[i], rows[best]] = [rows[best], rows[i]];
    const pivot = rows[i][i];
    if (Math.abs(pivot) < 1e-12) return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    rows[i] = rows[i].map(v => v / pivot);
    for (let r = 0; r < 4; r += 1) {
      if (r === i) continue;
      const f = rows[r][i];
      rows[r] = rows[r].map((v, k) => v - f * rows[i][k]);
    }
  }
  const out = new Float32Array(16);
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) out[c * 4 + r] = rows[r][c + 4];
  return out;
}

/** A square view from the sun that just covers a ball around the scene. */
export function sunMatrix(sun: Vec3, center: Vec3, radius: number): Mat4 {
  const l = Math.hypot(...sun) || 1;
  const z = sun.map(v => v / l);
  const up = Math.abs(z[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let x = cross(up, z);
  const xl = Math.hypot(...x);
  x = x.map(v => v / xl);
  const y = cross(z, x);
  const s = 1 / radius;
  const dot = (a: number[]) => a[0] * center[0] + a[1] * center[1] + a[2] * center[2];
  return new Float32Array([
    x[0] * s, y[0] * s, -z[0] * s, 0,
    x[1] * s, y[1] * s, -z[1] * s, 0,
    x[2] * s, y[2] * s, -z[2] * s, 0,
    -dot(x) * s, -dot(y) * s, dot(z) * s, 1,
  ]);
}

const FLOATS = 10;
/** A square depth texture that shaders compare against, for shadows. */
export function createShadowMap(gl: WebGL2RenderingContext, size: number) {
  const frame = gl.createFramebuffer()!, image = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, image);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
  ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, image, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { frame, image, size };
}

export function interleave(mesh: MeshBuilder): Float32Array {
  const count = mesh.positions.length / 3;
  const data = new Float32Array(count * FLOATS);
  const marks = mesh.surfaces ?? [];
  let mark = 0, current = 0;
  for (let i = 0, o = 0; i < count; i += 1) {
    while (mark < marks.length && marks[mark][0] <= i) current = marks[mark++][1];
    const k = i * 3;
    data[o++] = mesh.positions[k]; data[o++] = mesh.positions[k + 1]; data[o++] = mesh.positions[k + 2];
    data[o++] = mesh.normals[k]; data[o++] = mesh.normals[k + 1]; data[o++] = mesh.normals[k + 2];
    data[o++] = mesh.colors[k]; data[o++] = mesh.colors[k + 1]; data[o++] = mesh.colors[k + 2];
    data[o++] = current;
  }
  return data;
}

interface Batch { vao: WebGLVertexArrayObject; vertices: WebGLBuffer; instances: WebGLBuffer; count: number; copies: number }
interface Program { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
interface Buffers {
  width: number; height: number;
  drawing: WebGLFramebuffer; color: WebGLTexture; depth: WebGLTexture; resolved: WebGLFramebuffer;
  small: Array<{ frame: WebGLFramebuffer; image: WebGLTexture; width: number; height: number }>;
  renderbuffers: WebGLRenderbuffer[];
}

/** A slow device starts one step down; the picture is lowered further while frames stay late. */
export function startingQuality(cores = navigator.hardwareConcurrency || 4): Quality {
  return cores <= 2 ? 1 : 2;
}

export function createStage(canvas: HTMLCanvasElement): Stage | null {
  const context = getWebGL2(canvas);
  if (!context) return null;
  const gl = context;
  const make = (vs: string, fs: string): Program | null => {
    const program = linkProgram(gl, vs, fs);
    if (!program) return null;
    const known = new Map<string, WebGLUniformLocation | null>();
    return { program, at: name => {
      if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
      return known.get(name)!;
    } };
  };
  const built = [
    make(SCENE_VS, SCENE_FS), make(SCENE_VS, SHADOW_FS), make(FULLSCREEN_VS, SKY_FS), make(FULLSCREEN_VS, CONTACT_FS),
    make(FULLSCREEN_VS, SHRINK_FS), make(FULLSCREEN_VS, BLUR_FS), make(FULLSCREEN_VS, FINISH_FS),
  ];
  if (built.some(p => !p)) return null;
  const [scene, shadow, sky, contact, shrink, blur, finish] = built as Program[];

  // Without this extension the picture is kept in ordinary 8-bit colour: no glow, everything else stays.
  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const colorFormat = hdr ? gl.RGBA16F : gl.RGBA8;
  const colorType = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);

  let quality = startingQuality();
  let look: SceneLook = { sky: [0.8, 0.92, 1] };
  let center: Vec3 = [0, 0, 0], radius = 4;
  let buffers: Buffers | null = null;
  let shadowMap: { frame: WebGLFramebuffer; image: WebGLTexture; size: number } | null = null;
  const empty = gl.createVertexArray()!;

  const texture = (format: number, width: number, height: number, layout: number, type: number, filter: number) => {
    const image = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, layout, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return image;
  };

  function freeBuffers() {
    if (!buffers) return;
    gl.deleteFramebuffer(buffers.drawing);
    gl.deleteFramebuffer(buffers.resolved);
    gl.deleteTexture(buffers.color);
    gl.deleteTexture(buffers.depth);
    buffers.renderbuffers.forEach(b => gl.deleteRenderbuffer(b));
    buffers.small.forEach(s => { gl.deleteFramebuffer(s.frame); gl.deleteTexture(s.image); });
    buffers = null;
  }

  function prepareBuffers(width: number, height: number): Buffers {
    if (buffers && buffers.width === width && buffers.height === height) return buffers;
    freeBuffers();
    const drawing = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawing);
    const renderbuffers = [[colorFormat, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, slot]) => {
      const b = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b);
      return b;
    });
    const resolved = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolved);
    const color = texture(colorFormat, width, height, gl.RGBA, colorType, gl.LINEAR);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
    const depth = texture(gl.DEPTH_COMPONENT24, width, height, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    // Two half-size images for the contact shade, two quarter-size ones for the glow.
    const small = [2, 2, 4, 4].map(part => {
      const w = Math.max(1, Math.ceil(width / part)), h = Math.max(1, Math.ceil(height / part));
      const frame = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      const image = part === 2
        ? texture(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)
        : texture(colorFormat, w, h, gl.RGBA, colorType, gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
      return { frame, image, width: w, height: h };
    });
    buffers = { width, height, drawing, color, depth, resolved, small, renderbuffers };
    return buffers;
  }

  function prepareShadow(size: number) {
    if (shadowMap?.size === size) return shadowMap;
    if (shadowMap) {
      gl.deleteFramebuffer(shadowMap.frame);
      gl.deleteTexture(shadowMap.image);
    }
    shadowMap = createShadowMap(gl, size);
    return shadowMap;
  }

  function createBatch(): Batch {
    const vao = gl.createVertexArray()!, vertices = gl.createBuffer()!, instances = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    [[3, 0], [3, 12], [3, 24], [1, 36]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, offset);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let i = 0; i < 4; i += 1) {
      gl.enableVertexAttribArray(4 + i);
      gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(4 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vertices, instances, count: 0, copies: 0 };
  }
  function fill(batch: Batch, mesh: MeshBuilder, usage: number) {
    batch.count = mesh.positions.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, interleave(mesh), usage);
  }
  const once = new Float32Array(16);
  placementRow({ at: [0, 0, 0] }, once, 0);
  const single = () => {
    const batch = createBatch();
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.instances);
    gl.bufferData(gl.ARRAY_BUFFER, once, gl.STATIC_DRAW);
    batch.copies = 1;
    return batch;
  };
  const base = single(), moving = single();
  // One batch per shape. Shapes are built once per page, so the map stays small.
  const props = new Map<MeshBuilder, Batch>();

  function drawAll() {
    for (const batch of [base, moving, ...props.values()]) {
      if (!batch.count || !batch.copies) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, batch.count, batch.copies);
    }
  }
  function pass(p: Program, target: { frame: WebGLFramebuffer; width: number; height: number } | null, width = 0, height = 0) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.frame : null);
    gl.viewport(0, 0, target ? target.width : width, target ? target.height : height);
    gl.useProgram(p.program);
  }
  function bind(p: Program, name: string, unit: number, image: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.uniform1i(p.at(name), unit);
  }
  const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function setLight(p: Program, matrix: Mat4, map: { image: WebGLTexture; size: number }) {
    const power = look.sunPower ?? 1;
    const [r, g, b] = (look.sunColor ?? [1, 0.95, 0.84]).map(v => v ** 2.2 * 1.75 * power);
    gl.uniformMatrix4fv(p.at('uShadowMatrix'), false, matrix);
    gl.uniform3f(p.at('uSunColor'), r, g, b);
    gl.uniform3fv(p.at('uSun'), look.sun ?? [0.55, 0.85, 0.45]);
    gl.uniform3fv(p.at('uSkyColor'), look.sky);
    gl.uniform1f(p.at('uAmbient'), look.ambient ?? 0.62);
    gl.uniform1f(p.at('uShadowTexel'), 2 * radius / map.size);
    bind(p, 'uShadow', 0, map.image);
  }

  function render({ matrix, eye }: View, seconds: number) {
    if (gl.isContextLost() || !canvas.clientWidth || !canvas.clientHeight) return;
    const ratio = Math.min(window.devicePixelRatio || 1, quality === 2 ? 2 : quality === 1 ? 1.5 : 1);
    const width = Math.max(2, Math.round(canvas.clientWidth * ratio)), height = Math.max(2, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const map = prepareShadow(quality === 2 ? 2048 : 1024);
    const light = sunMatrix(look.sun ?? [0.55, 0.85, 0.45], center, radius);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.frame);
    gl.viewport(0, 0, map.size, map.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadow.program);
    gl.uniformMatrix4fv(shadow.at('uViewProj'), false, light);
    gl.uniform1f(shadow.at('uTime'), seconds);
    gl.uniform1i(shadow.at('uShadowPass'), 1);
    drawAll();

    const b = prepareBuffers(width, height);
    const inverse = invert(matrix);
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.drawing);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.program);
    gl.bindVertexArray(empty);
    setLight(sky, light, map);
    gl.uniformMatrix4fv(sky.at('uInverse'), false, inverse);
    gl.uniform3fv(sky.at('uEye'), eye);
    full();
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(scene.program);
    setLight(scene, light, map);
    gl.uniformMatrix4fv(scene.at('uViewProj'), false, matrix);
    gl.uniform3fv(scene.at('uEye'), eye);
    gl.uniform1f(scene.at('uTime'), seconds);
    gl.uniform1i(scene.at('uShadowPass'), 0);
    drawAll();

    // Resolve the smooth-edged picture, then work on ordinary textures.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, b.drawing);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.resolved);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(empty);
    const [shadeA, shadeB, glowA, glowB] = b.small;
    if (quality === 2) {
      pass(contact, shadeA);
      bind(contact, 'uDepth', 0, b.depth);
      gl.uniformMatrix4fv(contact.at('uInverse'), false, inverse);
      gl.uniform2f(contact.at('uSize'), shadeA.width, shadeA.height);
      gl.uniform1f(contact.at('uReach'), Math.min(0.45, radius * 0.09));
      full();
      for (const [from, to, x, y] of [[shadeA, shadeB, 1, 0], [shadeB, shadeA, 0, 1]] as const) {
        pass(blur, to);
        bind(blur, 'uImage', 0, from.image);
        gl.uniform2f(blur.at('uStep'), x / to.width, y / to.height);
        full();
      }
    }
    const glowing = hdr && quality > 0;
    if (glowing) {
      pass(shrink, glowA);
      bind(shrink, 'uImage', 0, b.color);
      gl.uniform2f(shrink.at('uStep'), 1 / width, 1 / height);
      gl.uniform1f(shrink.at('uCut'), 1.25);
      full();
      for (const wide of [1, 2.4]) {
        for (const [from, to, x, y] of [[glowA, glowB, 1, 0], [glowB, glowA, 0, 1]] as const) {
          pass(blur, to);
          bind(blur, 'uImage', 0, from.image);
          gl.uniform2f(blur.at('uStep'), wide * x / to.width, wide * y / to.height);
          full();
        }
      }
    }
    pass(finish, null, width, height);
    bind(finish, 'uImage', 0, b.color);
    bind(finish, 'uContact', 1, shadeA.image);
    bind(finish, 'uGlow', 2, glowA.image);
    gl.uniform1f(finish.at('uGlowAmount'), glowing ? 0.55 : 0);
    gl.uniform1f(finish.at('uShade'), quality === 2 ? 0.85 : 0);
    full();
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }

  let slow = 0, seen = 0;
  return {
    gl,
    setBase(mesh) {
      fill(base, mesh, gl.STATIC_DRAW);
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      mesh.positions.forEach((v, i) => {
        low[i % 3] = Math.min(low[i % 3], v);
        high[i % 3] = Math.max(high[i % 3], v);
      });
      if (!Number.isFinite(low[0])) return;
      // Props stand on the base, so the lit ball leaves some room above it.
      center = [0, 1, 2].map(k => (low[k] + high[k]) / 2) as Vec3;
      radius = Math.hypot(...[0, 1, 2].map(k => (high[k] - low[k]) / 2)) * 1.04 + 0.4;
    },
    setMoving: mesh => fill(moving, mesh, gl.DYNAMIC_DRAW),
    setProps(list) {
      const used = new Set(list.map(p => p.shape));
      for (const [shape, batch] of props) if (!used.has(shape)) batch.copies = 0;
      for (const { shape, items } of list) {
        let batch = props.get(shape);
        if (!batch) {
          batch = createBatch();
          fill(batch, shape, gl.STATIC_DRAW);
          props.set(shape, batch);
        }
        const rows = new Float32Array(items.length * 16);
        items.forEach((item, i) => placementRow(item, rows, i * 16));
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.instances);
        gl.bufferData(gl.ARRAY_BUFFER, rows, gl.DYNAMIC_DRAW);
        batch.copies = items.length;
      }
    },
    setLook: next => { look = next; },
    render,
    noteFrame(ms) {
      // Long gaps come from hidden tabs or a busy page, not from drawing.
      if (quality === 0 || ms > 400) return;
      seen += 1;
      if (ms > 30) slow += 1;
      if (seen < 45) return;
      if (slow > 27) quality = (quality - 1) as Quality;
      seen = slow = 0;
    },
    quality: () => quality,
    dispose() {
      if (gl.isContextLost()) return;
      freeBuffers();
      if (shadowMap) {
        gl.deleteFramebuffer(shadowMap.frame);
        gl.deleteTexture(shadowMap.image);
      }
      for (const batch of [base, moving, ...props.values()]) {
        gl.deleteVertexArray(batch.vao);
        gl.deleteBuffer(batch.vertices);
        gl.deleteBuffer(batch.instances);
      }
      gl.deleteVertexArray(empty);
      [scene, shadow, sky, contact, shrink, blur, finish].forEach(p => gl.deleteProgram(p.program));
    },
  };
}

