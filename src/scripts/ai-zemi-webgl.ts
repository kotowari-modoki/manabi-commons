// ABOUTME: Zero-dependency WebGL 3D renderers for AI-Zemi Adventure Map and 5-stage Explorer Base.
// ABOUTME: Gracefully falls back to static SVG when WebGL is unavailable and respects prefers-reduced-motion.

import type { ThemeId } from './ai-zemi-core';
import {
  bladeAngle, boatPosition, buildIslands, homeView, hub, islands, mapCamera, mapPins,
  pickIsland, project, visitorCamera, windmillBlades, type WebGLMapState,
} from './ai-zemi-islands';
import {
  chooseSeaVisitor, clouds, gulls, mapFragment, mapVertex, ocean, sailboat, seaVisitorMesh, visitorClues,
  visitorPosition, visitorStroke,
} from './ai-zemi-map-art';
import { bindMapControls } from './ai-zemi-map-controls';
import { createBuilder, pushBox, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
export { createBuilder, pushBox, type MeshBuilder } from './ai-zemi-mesh';
export type { WebGLMapState } from './ai-zemi-islands';

export interface WebGLBaseState {
  theme: ThemeId;
  level: 1 | 2 | 3 | 4 | 5;
  placedItems: string[];
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      out[j * 4 + i] =
        a[0 * 4 + i] * b[j * 4 + 0] +
        a[1 * 4 + i] * b[j * 4 + 1] +
        a[2 * 4 + i] * b[j * 4 + 2] +
        a[3 * 4 + i] * b[j * 4 + 3];
    }
  }
  return out;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(
  eye: [number, number, number],
  target: [number, number, number],
  up: [number, number, number],
): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen;
  zy /= zLen;
  zz /= zLen;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen;
  xy /= xLen;
  xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

const VERT_SRC = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  uniform mat4 uMvp;
  varying vec3 vNormal;
  varying vec3 vColor;
  void main() {
    vNormal = aNormal;
    vColor = aColor;
    gl_Position = uMvp * vec4(aPos, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  varying vec3 vNormal;
  varying vec3 vColor;
  uniform vec3 uLightDir;
  uniform vec3 uAmbient;
  void main() {
    float diff = max(dot(normalize(vNormal), normalize(uLightDir)), 0.0);
    vec3 lit = vColor * (uAmbient + vec3(0.68) * diff);
    gl_FragColor = vec4(lit, 1.0);
  }
`;

function getWebGL(canvas: HTMLCanvasElement) {
  try {
    return canvas.getContext('webgl', { antialias: true, alpha: false });
  } catch {
    return null;
  }
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export interface SceneCamera {
  yaw: number;
  pitch: number;
  dist: number;
  target: Vec3;
}

// Narrow canvases step back so the whole scene still fits across the width.
export function cameraEye(camera: SceneCamera, aspect: number): Vec3 {
  const effectiveDist = aspect < 1.5 ? camera.dist * (1.5 / Math.max(0.85, aspect)) : camera.dist;
  const [tx, ty, tz] = camera.target;
  return [
    tx + Math.sin(camera.yaw) * Math.cos(camera.pitch) * effectiveDist,
    ty + Math.sin(camera.pitch) * effectiveDist,
    tz + Math.cos(camera.yaw) * Math.cos(camera.pitch) * effectiveDist,
  ];
}

export function cameraMatrix(camera: SceneCamera, aspect: number): Float32Array {
  const proj = mat4Perspective((42 * Math.PI) / 180, aspect, 0.1, 60);
  return mat4Multiply(proj, mat4LookAt(cameraEye(camera, aspect), camera.target, [0, 1, 0]));
}

// Clip-space x and y (-1..1) and depth for a world point, or null behind the camera.
export function projectPoint(matrix: Float32Array, p: Vec3): [number, number, number] | null {
  const x = matrix[0] * p[0] + matrix[4] * p[1] + matrix[8] * p[2] + matrix[12];
  const y = matrix[1] * p[0] + matrix[5] * p[1] + matrix[9] * p[2] + matrix[13];
  const z = matrix[2] * p[0] + matrix[6] * p[1] + matrix[10] * p[2] + matrix[14];
  const w = matrix[3] * p[0] + matrix[7] * p[1] + matrix[11] * p[2] + matrix[15];
  if (w <= 1e-6) return null;
  return [x / w, y / w, z / w];
}

export interface GLSceneOptions {
  target?: Vec3;
  zoom?: { min: number; max: number };
  pitchRange?: [number, number];
  onTap?: (x: number, y: number) => void;
  onCamera?: (camera: SceneCamera) => void;
}

export interface GLScene {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  setMesh: (mesh: MeshBuilder, bg: [number, number, number], redraw?: boolean) => void;
  setAngles: (yaw: number, pitch: number, dist: number) => void;
  setCamera: (camera: SceneCamera) => void;
  getCamera: () => SceneCamera;
  startLoop: (onFrame: (t: number) => void, orbit?: boolean) => void;
  renderOnce: () => void;
  dispose: () => void;
}

export function createGLScene(
  canvas: HTMLCanvasElement,
  initialYaw: number,
  initialPitch: number,
  initialDist: number,
  onContextLost?: () => void,
  options: GLSceneOptions = {},
): GLScene | null {
  const gl = getWebGL(canvas);
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  const posBuf = gl.createBuffer();
  const normBuf = gl.createBuffer();
  const colBuf = gl.createBuffer();
  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aNormal = gl.getAttribLocation(prog, 'aNormal');
  const aColor = gl.getAttribLocation(prog, 'aColor');
  const uMvp = gl.getUniformLocation(prog, 'uMvp');
  const uLightDir = gl.getUniformLocation(prog, 'uLightDir');
  const uAmbient = gl.getUniformLocation(prog, 'uAmbient');

  let vertexCount = 0;
  let bgColor: [number, number, number] = [0.88, 0.96, 1.0];
  let yaw = initialYaw;
  let pitch = initialPitch;
  let dist = initialDist;
  let target: Vec3 = options.target ?? [0, 0.3, 0];
  const [minPitch, maxPitch] = options.pitchRange ?? [0.25, 1.15];
  let dragging = false;
  let paused = false;
  let disposed = false;
  let lastX = 0;
  let lastY = 0;
  let rafId: number | null = null;
  let frameCb: ((t: number) => void) | null = null;
  // The explorer base shares the home page with the map, usually several screens below it.
  let visible = !('IntersectionObserver' in window);
  const visibility = visible ? null : new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
  });
  visibility?.observe(canvas);

  function resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(140, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function renderOnce(): void {
    if (disposed || gl.isContextLost()) return;
    resize();
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(bgColor[0], bgColor[1], bgColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (vertexCount === 0) return;

    gl.useProgram(prog);
    const aspect = canvas.width / Math.max(1, canvas.height);
    const mvp = cameraMatrix({ yaw, pitch, dist, target }, aspect);
    gl.uniformMatrix4fv(uMvp, false, mvp);
    gl.uniform3f(uLightDir, 0.55, 0.85, 0.45);
    gl.uniform3f(uAmbient, 0.44, 0.46, 0.52);

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.enableVertexAttribArray(aNormal);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    visibility?.disconnect();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    frameCb = null;
    if (!gl.isContextLost()) {
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteBuffer(colBuf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dispose();
    onContextLost?.();
  });

  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      yaw -= 0.22;
      renderOnce();
      notifyCamera();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      yaw += 0.22;
      renderOnce();
      notifyCamera();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      pitch = Math.min(maxPitch, pitch + 0.1);
      renderOnce();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      pitch = Math.max(minPitch, pitch - 0.1);
      renderOnce();
    } else if (options.zoom && (e.key === '+' || e.key === '-')) {
      e.preventDefault();
      zoomBy(e.key === '+' ? 0.8 : 1.25);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      paused = !paused;
    }
  });

  function notifyCamera(): void {
    options.onCamera?.({ yaw, pitch, dist, target });
  }

  function zoomBy(factor: number): void {
    if (!options.zoom) return;
    dist = Math.min(options.zoom.max, Math.max(options.zoom.min, dist * factor));
    renderOnce();
    notifyCamera();
  }

  // Scenes with options.zoom pinch with two fingers; a press that barely moves counts as a tap.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchGap = 0;
  let tapStart: { x: number; y: number } | null = null;
  const gapOf = () => {
    const [a, b] = [...pointers.values()];
    return Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
  };

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tapStart = pointers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    if (pointers.size === 2) pinchGap = gapOf();
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) >= 7) tapStart = null;
    if (pointers.size >= 2 && options.zoom) {
      const gap = gapOf();
      zoomBy(pinchGap / gap);
      pinchGap = gap;
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * 0.01;
    pitch = Math.max(minPitch, Math.min(maxPitch, pitch + dy * 0.008));
    renderOnce();
    notifyCamera();
  });
  const endDrag = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (e.type === 'pointerup' && tapStart && options.onTap && pointers.size === 0) {
      const rect = canvas.getBoundingClientRect();
      options.onTap(e.clientX - rect.left, e.clientY - rect.top);
    }
    tapStart = null;
    if (pointers.size === 0) dragging = false;
    else {
      const [rest] = [...pointers.values()];
      lastX = rest.x;
      lastY = rest.y;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  if (options.zoom) {
    // At a zoom limit the wheel scrolls the page instead.
    canvas.addEventListener('wheel', (e) => {
      const before = dist;
      zoomBy(Math.exp(e.deltaY * (e.deltaMode === 0 ? 1 : 16) * 0.0015));
      if (dist !== before) e.preventDefault();
    }, { passive: false });
  }

  function setMesh(mesh: MeshBuilder, bg: [number, number, number], redraw = true): void {
    if (disposed || gl.isContextLost()) return;
    bgColor = bg;
    vertexCount = mesh.positions.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.colors), gl.DYNAMIC_DRAW);
    if (redraw) renderOnce();
  }

  function startLoop(onFrame: (t: number) => void, orbit = true): void {
    frameCb = onFrame;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onFrame(0);
      renderOnce();
      return;
    }
    if (rafId !== null) return;
    let lastFrame = -Infinity;
    const tick = (t: number) => {
      if (disposed || !canvas.isConnected) {
        dispose();
        return;
      }
      if (visible && !document.hidden && frameCb && (orbit || (!paused && t - lastFrame >= 50))) {
        lastFrame = t;
        if (orbit && !dragging && !paused) yaw += 0.0022;
        frameCb(t * 0.001);
        renderOnce();
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
  }

  return {
    canvas,
    gl,
    setMesh,
    setAngles(y, p, d) {
      yaw = y;
      pitch = p;
      dist = d;
      renderOnce();
    },
    setCamera(camera) {
      yaw = camera.yaw;
      pitch = Math.max(minPitch, Math.min(maxPitch, camera.pitch));
      dist = options.zoom ? Math.min(options.zoom.max, Math.max(options.zoom.min, camera.dist)) : camera.dist;
      target = camera.target;
      renderOnce();
    },
    getCamera: () => ({ yaw, pitch, dist, target }),
    startLoop,
    renderOnce,
    dispose,
  };
}

const THEME_PALETTE: Record<
  ThemeId,
  {
    bg: [number, number, number];
    water: [number, number, number];
    ground: [number, number, number];
    accent: [number, number, number];
  }
> = {
  lab: {
    bg: [0.86, 0.95, 0.99],
    water: [0.22, 0.72, 0.88],
    ground: [0.55, 0.9, 0.75],
    accent: [0.06, 0.46, 0.43],
  },
  space: {
    bg: [0.1, 0.11, 0.27],
    water: [0.2, 0.18, 0.48],
    ground: [0.42, 0.36, 0.82],
    accent: [0.99, 0.82, 0.28],
  },
  nature: {
    bg: [0.85, 0.98, 0.89],
    water: [0.2, 0.76, 0.76],
    ground: [0.42, 0.82, 0.46],
    accent: [0.85, 0.47, 0.05],
  },
};

// ============================================================================
// 1. WebGL Adventure Map (5 islands + sailing boat + beacon for review areas)
// ============================================================================

const mapControllers = new WeakMap<HTMLElement, { update: (state: WebGLMapState) => void }>();
const failedMaps = new WeakSet<HTMLElement>();

function createMapPainter(gl: WebGLRenderingContext, metVisitors: readonly string[] = []) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, mapVertex);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, mapFragment);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (!vs || !fs || !program || !buffer) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  ['aPos', 'aNormal', 'aColor'].forEach((name, i) => {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 36, i * 12);
  });
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const camera = uniform('uMvp'), time = uniform('uTime'), boat = uniform('uBoat');
  const part = uniform('uPart'), water = uniform('uWater'), rotor = uniform('uRotor');
  gl.uniform3fv(uniform('uCoast[0]'), islands.flatMap(i => [i.x, i.z, i.radius]));
  const ranges: Array<{ first: number; count: number }> = [];
  // Roll once per map, independent of changes to progress, camera and theme.
  const visitor = chooseSeaVisitor(Math.random(), metVisitors);
  const swimmer = visitor && seaVisitorMesh(visitor);
  const location = uniform('uVisitor');
  if (visitor) gl.uniform3fv(uniform('uStroke'), visitorStroke(visitor));

  function upload(models: ReturnType<typeof buildIslands>, state: WebGLMapState, extra: MeshBuilder[] = []) {
    // One interleaved buffer. The ranges correspond to uPart in the map shaders.
    const groups = [
      [ocean()], models.map(i => i.mesh), [sailboat(state.boatUnlocked)],
      [clouds()], [gulls()], [windmillBlades(0)],
      // The visitor keeps part 6 and the extra shapes part 7, even when no visitor came.
      swimmer ? [swimmer] : [], extra,
    ];
    const size = groups.flat().reduce((sum, m) => sum + m.positions.length * 3, 0);
    const data = new Float32Array(size);
    ranges.length = 0;
    let offset = 0;
    for (const group of groups) {
      const first = offset / 9;
      for (const mesh of group) {
        for (let i = 0; i < mesh.positions.length; i += 3) {
          for (const values of [mesh.positions, mesh.normals, mesh.colors]) {
            data[offset++] = values[i];
            data[offset++] = values[i + 1];
            data[offset++] = values[i + 2];
          }
        }
      }
      ranges.push({ first, count: offset / 9 - first });
    }
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.uniform3fv(water, THEME_PALETTE[state.theme].water);
  }

  function draw(matrix: Float32Array, seconds: number, unlocked: boolean, position: Vec3 | null, observing: boolean, onlyExtra = false) {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(camera, false, matrix);
    gl.uniform1f(time, seconds);
    gl.uniform3fv(boat, boatPosition(unlocked, seconds));
    const angle = bladeAngle(seconds);
    gl.uniform4f(rotor, hub[0], hub[1], Math.cos(angle), Math.sin(angle));
    if (position) gl.uniform4f(location, ...position, observing ? 2 : 1);
    else if (visitor) gl.uniform4f(location, 0, 0, 0, 0);
    ranges.forEach(({ first, count }, i) => {
      if (observing && i !== 0 && i !== 6) return;
      if (onlyExtra && i !== 0 && i !== 7) return;
      if (i === 6 && !position) return;
      gl.uniform1i(part, i);
      gl.drawArrays(gl.TRIANGLES, first, count);
    });
  }

  return {
    upload, draw, visitor,
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

/** Optional extras for a page that plays on the map; the top page uses none of them. */
export interface AdventureMapHooks {
  /** Shapes drawn and lit like the islands, such as the contour-model hill. */
  extraMeshes?: MeshBuilder[];
  /** Called whenever the camera changes; the matrix is null while a sea visitor is being observed. */
  onProject?: (matrix: Float32Array | null, width: number, height: number) => void;
  /** While this returns true, only the sea and the extra shapes are drawn, e.g. for a clear side view. */
  onlyExtras?: () => boolean;
  /** Return true to handle a tap yourself instead of opening the tapped island. */
  onTap?: (u: number, v: number, island: string | undefined) => boolean;
  /** Sea creatures the learner has already met; a visit prefers the others. */
  metVisitors?: readonly string[];
  /** Called when a sea creature arrives on the map and when the learner observes it up close. */
  onVisitor?: (name: string, event: 'seen' | 'observed') => void;
  /** Receives camera control once the map is ready. */
  onReady?: (camera: { setView: (view: typeof homeView) => void; getView: () => typeof homeView }) => void;
}

export function renderWebGLAdventureMap(
  container: HTMLElement,
  state: WebGLMapState,
  onContextLost?: () => void,
  hooks: AdventureMapHooks = {},
): boolean {
  const current = mapControllers.get(container);
  if (current) {
    current.update(state);
    return true;
  }
  if (failedMaps.has(container)) return false;
  const canvas = container.querySelector('canvas');
  if (!canvas) return false;
  const gl = getWebGL(canvas);
  const painter = gl && createMapPainter(gl, hooks.metVisitors);
  if (!gl || !painter) {
    failedMaps.add(container);
    return false;
  }

  const controller = new AbortController();
  const { signal } = controller;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pause = container.querySelector<HTMLButtonElement>('[data-map-action="Enter"]')!;
  const notice = container.querySelector<HTMLElement>('[data-az-visitor]');
  const status = notice?.querySelector<HTMLElement>('[role="status"]');
  const observe = notice?.querySelector<HTMLButtonElement>('[data-az-observe]');
  const caption = container.querySelector<HTMLElement>('[data-az-visitor-caption]');
  const pins = Array.from(container.querySelectorAll<HTMLElement>('[data-az-pin]'));
  let view = homeView;
  let savedMap: typeof homeView | undefined;
  let matrix = mapCamera(view, 1, Boolean(painter.visitor));
  let models = buildIslands(state);
  const extra = hooks.extraMeshes ?? [];
  painter.upload(models, state, extra);

  // Position the labels in CSS pixels only when the projection changes.
  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (savedMap) {
      matrix = visitorCamera(view, width / height);
      hooks.onProject?.(null, width, height);
      return;
    }
    matrix = mapCamera(view, width / height, Boolean(painter.visitor));
    hooks.onProject?.(matrix, width, height);
    const layout = mapPins(matrix, width, height);
    pins.forEach((pin, i) => {
      const { x, y, visible } = layout[i];
      pin.hidden = !visible;
      pin.style.left = x + 'px';
      pin.style.top = y + 'px';
    });
  };

  let visible = !('IntersectionObserver' in window);
  let foregroundVisible = visible || !notice;
  let paused = false;
  let seconds = 0;
  let visitSeconds = 0;
  let last: number | undefined;
  let request: number | undefined;
  let dirty = true;

  function schedule() {
    if (signal.aborted || !visible || document.hidden || request !== undefined) return;
    if (dirty || (!paused && !motion.matches)) request = requestAnimationFrame(frame);
  }
  const frame = (now: number) => {
    request = undefined;
    if (!canvas.isConnected) return dispose();
    if (!visible || document.hidden || gl.isContextLost()) return;
    const elapsed = last === undefined ? 0 : now - last;
    if (dirty || elapsed >= 1000 / 30 - 1) {
      const step = paused || motion.matches ? 0 : Math.min(elapsed, 100) / 1000;
      seconds += step;
      last = now;
      if (painter.visitor && foregroundVisible && !savedMap) {
        // Show a still, surfaced pose even when the map starts with animation disabled.
        visitSeconds = motion.matches && visitSeconds === 0 ? 9 : visitSeconds + step;
      }
      const observing = Boolean(savedMap);
      const swimmer = painter.visitor && visitorPosition(visitSeconds, observing);
      painter.draw(matrix, seconds, state.boatUnlocked, swimmer, observing, Boolean(hooks.onlyExtras?.()));
      // The encounter stays available on this page even once the animal has dived.
      if (swimmer && observe?.hidden) {
        observe.hidden = false;
        if (status) status.textContent = painter.visitor + 'が来たよ！';
        hooks.onVisitor?.(painter.visitor, 'seen');
      }
      dirty = false;
    }
    schedule();
  };
  function refresh() {
    dirty = true;
    schedule();
  }
  function syncAnimation() {
    if (request !== undefined) cancelAnimationFrame(request);
    request = last = undefined;
    pause.hidden = motion.matches;
    pause.toggleAttribute('data-paused', paused);
    pause.textContent = paused ? '動かす' : '止める';
    pause.setAttribute('aria-label', paused ? '動かす' : '動きを止める');
    refresh();
  }

  const observer = visible ? null : new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === canvas) visible = entry.isIntersecting;
      else if (entry.target === notice) foregroundVisible = entry.isIntersecting;
    }
    syncAnimation();
  });
  observer?.observe(canvas);
  // The top of the map can be on screen long before the water at the bottom.
  if (painter.visitor && notice) observer?.observe(notice);
  const sizeObserver = new ResizeObserver(() => {
    resize();
    refresh();
  });
  sizeObserver.observe(canvas);
  motion.addEventListener('change', syncAnimation, { signal });
  document.addEventListener('visibilitychange', syncAnimation, { signal });

  const dispose = () => {
    controller.abort();
    observer?.disconnect();
    if (status) status.textContent = '';
    if (observe) observe.hidden = true;
    sizeObserver.disconnect();
    if (request !== undefined) cancelAnimationFrame(request);
    if (!gl.isContextLost()) painter.dispose();
    mapControllers.delete(container);
  };
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    dispose();
    failedMaps.add(container);
    onContextLost?.();
  }, { signal });
  document.addEventListener('astro:before-swap', dispose, { signal });

  const setView = bindMapControls(canvas, next => {
    view = next;
    resize();
    refresh();
  }, (u, v) => {
    if (savedMap) return;
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + (1 + u) * rect.width / 2;
    const y = rect.top + (1 - v) * rect.height / 2;
    const pin = pins.find(el => {
      if (el.hidden) return false;
      const box = el.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    });
    const id = pin?.dataset.azPin ?? pickIsland(models, matrix, u, v, seconds);
    if (hooks.onTap?.(u, v, id)) return;
    if (id) {
      container.closest('.az-base-map')?.querySelector<HTMLAnchorElement>(`[data-az-island="${id}"]`)?.click();
    } else if (observe && !observe.hidden) {
      // A tap can arrive before the first frame after returning from the close-up.
      const swimmer = visitorPosition(visitSeconds);
      if (!swimmer) return;
      const [cx, cy] = project(matrix, ...swimmer);
      const size = Math.hypot(matrix[0], matrix[8]) * rect.width / 2;
      const distance = Math.hypot((cx - u) * rect.width / 2, (cy - v) * rect.height / 2);
      if (distance <= Math.max(22, size)) observe.click();
    }
  }, () => {
    if (!motion.matches) paused = !paused;
    syncAnimation();
  }, signal);
  const visitor = painter.visitor;
  if (visitor && observe && caption) {
    const mapLabel = canvas.getAttribute('aria-label') ?? '';
    const label = observe.querySelector('span')!;
    const reset = container.querySelector<HTMLElement>('[data-map-action="Home"]')!;
    const help = container.querySelector<HTMLElement>('[data-az-observe-help]')!;
    const action = visitor + 'を見る';
    label.textContent = action;
    caption.querySelector('strong')!.textContent = visitor;
    caption.querySelector('span')!.textContent = visitorClues[visitor];

    const toggleObservation = () => {
      if (observe.hidden) return;
      const previous = savedMap;
      const observing = !previous;
      savedMap = observing ? view : undefined;
      if (observing) hooks.onVisitor?.(visitor, 'observed');
      container.toggleAttribute('data-observing', observing);
      label.textContent = observing ? '地図にもどる' : action;
      reset.setAttribute('aria-label', observing ? '向きと大きさを戻す' : 'もとに戻す');
      caption.hidden = help.hidden = !observing;
      canvas.setAttribute('aria-label', observing
        ? visitor + 'の観察。' + visitorClues[visitor] + ' 矢印キーで回転、＋と－で大きさを変えます。拡大中はShiftと矢印キーで移動、Escapeキーで地図にもどります。'
        : mapLabel);
      setView(previous ?? homeView);
      (observing ? canvas : observe).focus({ preventScroll: true });
    };
    observe.addEventListener('click', toggleObservation, { signal });
    container.addEventListener('keydown', e => {
      if (e.key === 'Escape' && savedMap) {
        e.preventDefault();
        toggleObservation();
      }
    }, { signal });
  }
  hooks.onReady?.({ setView, getView: () => view });
  resize();
  syncAnimation();

  mapControllers.set(container, {
    update(next) {
      if (JSON.stringify(state) === JSON.stringify(next)) return;
      state = next;
      models = buildIslands(state);
      painter.upload(models, state, extra);
      refresh();
    },
  });
  return true;
}

// ============================================================================
// 2. WebGL 5-Stage Explorer Base (3 themes × 5 buildings + up to 6 3D items)
// ============================================================================

const baseControllers = new WeakMap<HTMLElement, { update: (state: WebGLBaseState) => void }>();

export function buildBaseMesh(state: WebGLBaseState, t: number): { mesh: MeshBuilder; bg: [number, number, number] } {
  const pal = THEME_PALETTE[state.theme] ?? THEME_PALETTE.lab;
  const b = createBuilder();

  // Base platform island
  pushBox(b, 0, -0.35, 0, 5.2, 0.42, 5.2, [0.74, 0.6, 0.42]);
  pushBox(b, 0, -0.08, 0, 5.0, 0.16, 5.0, pal.ground);

  // 5-stage building
  if (state.level === 1) {
    // Tent
    pushBox(b, 0, 0.35, 0, 1.5, 0.7, 1.4, [0.97, 0.46, 0.12]);
    pushBox(b, 0, 0.85, 0, 1.0, 0.35, 1.2, [0.98, 0.58, 0.2]);
    pushBox(b, 0, 1.15, 0, 0.5, 0.25, 1.0, [0.99, 0.78, 0.2]);
    pushBox(b, 0, 0.28, 0.72, 0.42, 0.54, 0.06, [0.99, 0.88, 0.72]);
  } else if (state.level === 2) {
    // Wooden cabin
    pushBox(b, 0, 0.52, 0, 1.85, 1.0, 1.55, [0.84, 0.5, 0.16]);
    pushBox(b, 0, 1.15, 0, 2.05, 0.3, 1.75, [0.68, 0.32, 0.1]);
    pushBox(b, 0, 1.4, 0, 1.35, 0.25, 1.25, [0.74, 0.36, 0.12]);
    pushBox(b, 0, 0.35, 0.79, 0.45, 0.65, 0.06, [0.99, 0.94, 0.75]);
    pushBox(b, -0.55, 0.6, 0.79, 0.32, 0.32, 0.06, [0.65, 0.88, 0.98]);
    pushBox(b, 0.55, 0.6, 0.79, 0.32, 0.32, 0.06, [0.65, 0.88, 0.98]);
  } else if (state.level === 3) {
    // Science Lab
    pushBox(b, 0, 0.62, 0, 2.2, 1.2, 1.7, [0.96, 0.98, 1.0]);
    pushBox(b, 0, 1.35, 0, 1.7, 0.32, 1.3, [0.06, 0.48, 0.44]);
    pushBox(b, 0, 1.65, 0, 0.12, 0.35, 0.12, [0.98, 0.82, 0.2]);
    pushBox(b, -0.65, 0.72, 0.87, 0.42, 0.36, 0.06, [0.22, 0.74, 0.96]);
    pushBox(b, 0.65, 0.72, 0.87, 0.42, 0.36, 0.06, [0.22, 0.74, 0.96]);
    pushBox(b, 0, 0.38, 0.87, 0.5, 0.72, 0.06, [0.78, 0.98, 0.94]);
  } else if (state.level === 4) {
    // Observatory Dome
    pushBox(b, 0, 0.56, 0, 2.3, 1.08, 1.85, [0.96, 0.98, 1.0]);
    pushBox(b, 0, 1.28, 0, 1.55, 0.55, 1.45, [0.78, 0.88, 1.0]);
    pushBox(b, 0, 1.68, 0, 1.0, 0.3, 0.95, [0.62, 0.78, 0.98]);
    pushBox(b, 0, 1.98, 0, 0.1, 0.36, 0.1, [0.96, 0.62, 0.12]);
    pushBox(b, -0.7, 0.62, 0.94, 0.36, 0.36, 0.06, [0.22, 0.72, 0.96]);
    pushBox(b, 0.7, 0.62, 0.94, 0.36, 0.36, 0.06, [0.22, 0.72, 0.96]);
  } else {
    // Future Floating Base (Lv.5)
    const hover = Math.sin(t * 2.0) * 0.08;
    pushBox(b, 0, 0.12, 0, 2.0, 0.08, 2.0, [0.2, 0.75, 0.98]);
    pushBox(b, 0, 0.75 + hover, 0, 2.5, 0.85, 2.0, [0.96, 0.98, 1.0]);
    pushBox(b, 0, 1.38 + hover, 0, 1.5, 0.52, 1.4, [0.62, 0.92, 0.98]);
    pushBox(b, -0.85, 0.75 + hover, 1.02, 0.3, 0.3, 0.08, [0.98, 0.78, 0.2]);
    pushBox(b, 0, 0.75 + hover, 1.02, 0.36, 0.36, 0.08, [0.2, 0.86, 0.62]);
    pushBox(b, 0.85, 0.75 + hover, 1.02, 0.3, 0.3, 0.08, [0.98, 0.78, 0.2]);
  }

  // Placed base equipment items around the yard (up to 6 slots)
  const slots: Array<[number, number]> = [
    [-1.8, 1.5],
    [1.8, 1.5],
    [-1.85, -1.4],
    [1.85, -1.4],
    [0.0, 1.9],
    [0.0, -1.85],
  ];
  const itemColors: Record<string, [number, number, number]> = {
    'base-telescope': [0.22, 0.54, 0.96],
    'base-workbench': [0.94, 0.54, 0.16],
    'base-bookshelf': [0.64, 0.38, 0.18],
    'base-garden': [0.96, 0.44, 0.62],
    'base-solar': [0.16, 0.34, 0.68],
    'base-globe': [0.2, 0.78, 0.68],
    'base-rocket': [0.94, 0.28, 0.28],
  };

  state.placedItems.slice(0, 6).forEach((id, i) => {
    const [sx, sz] = slots[i];
    const col = itemColors[id] ?? pal.accent;
    const bob = id === 'base-rocket' ? Math.sin(t * 3 + i) * 0.08 : 0;
    pushBox(b, sx, 0.24 + bob, sz, 0.42, 0.48, 0.42, col);
    pushBox(b, sx, 0.58 + bob, sz, 0.26, 0.22, 0.26, [0.98, 0.92, 0.42]);
  });

  return { mesh: b, bg: pal.bg };
}

export function renderWebGLBaseScene(
  container: HTMLElement,
  state: WebGLBaseState,
  onContextLost?: () => void,
): boolean {
  let ctrl = baseControllers.get(container);
  if (!ctrl) {
    const canvas = document.createElement('canvas');
    canvas.className = 'az-webgl-canvas';
    canvas.setAttribute('aria-label', `3D探検ベース レベル${state.level}（ドラッグまたは矢印キーで回転、スペースキーで一時停止できます）`);
    canvas.setAttribute('role', 'img');
    container.textContent = '';
    container.appendChild(canvas);

    const scene = createGLScene(canvas, 0.48, 0.52, 6.2, () => {
      baseControllers.delete(container);
      container.textContent = '';
      onContextLost?.();
    });
    if (!scene) {
      container.textContent = '';
      return false;
    }

    let currentState = state;
    scene.startLoop((t) => {
      const built = buildBaseMesh(currentState, t);
      scene.setMesh(built.mesh, built.bg, false);
    });

    ctrl = {
      update(next) {
        currentState = next;
        canvas.setAttribute('aria-label', `3D探検ベース レベル${next.level}（ドラッグまたは矢印キーで回転、スペースキーで一時停止できます）`);
        const built = buildBaseMesh(currentState, 0);
        scene.setMesh(built.mesh, built.bg, true);
      },
    };
    baseControllers.set(container, ctrl);
  } else {
    ctrl.update(state);
  }
  return true;
}
