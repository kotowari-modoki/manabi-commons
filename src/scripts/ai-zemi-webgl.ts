// ABOUTME: Zero-dependency WebGL 3D renderers for AI-Zemi Adventure Map and 5-stage Explorer Base.
// ABOUTME: Gracefully falls back to static SVG when WebGL is unavailable and respects prefers-reduced-motion.

import type { ThemeId } from './ai-zemi-core';

export interface WebGLMapState {
  theme: ThemeId;
  completedAreas: string[];
  reviewAreas: string[];
  boatUnlocked: boolean;
}

export interface WebGLBaseState {
  theme: ThemeId;
  level: 1 | 2 | 3 | 4 | 5;
  placedItems: string[];
}

export interface MeshBuilder {
  positions: number[];
  normals: number[];
  colors: number[];
}

export function createBuilder(): MeshBuilder {
  return { positions: [], normals: [], colors: [] };
}

export function pushBox(
  b: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rgb: [number, number, number],
): void {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz - hz;
  const z1 = cz + hz;

  const faces: Array<{ n: [number, number, number]; v: Array<[number, number, number]> }> = [
    { n: [0, 1, 0], v: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] }, // top
    { n: [0, -1, 0], v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] }, // bottom
    { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] }, // front
    { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] }, // back
    { n: [1, 0, 0], v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] }, // right
    { n: [-1, 0, 0], v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] }, // left
  ];

  for (const f of faces) {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const k of idx) {
      const p = f.v[k];
      b.positions.push(p[0], p[1], p[2]);
      b.normals.push(f.n[0], f.n[1], f.n[2]);
      b.colors.push(rgb[0], rgb[1], rgb[2]);
    }
  }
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

interface GLScene {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  setMesh: (mesh: MeshBuilder, bg: [number, number, number], redraw?: boolean) => void;
  setAngles: (yaw: number, pitch: number, dist: number) => void;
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
): GLScene | null {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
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
  let dragging = false;
  let paused = false;
  let disposed = false;
  let lastX = 0;
  let lastY = 0;
  let rafId: number | null = null;
  let frameCb: ((t: number) => void) | null = null;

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
    const effectiveDist = aspect < 1.5 ? dist * (1.5 / Math.max(0.85, aspect)) : dist;
    const proj = mat4Perspective((42 * Math.PI) / 180, aspect, 0.1, 60);
    const eye: [number, number, number] = [
      Math.sin(yaw) * Math.cos(pitch) * effectiveDist,
      Math.sin(pitch) * effectiveDist,
      Math.cos(yaw) * Math.cos(pitch) * effectiveDist,
    ];
    const view = mat4LookAt(eye, [0, 0.3, 0], [0, 1, 0]);
    const mvp = mat4Multiply(proj, view);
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
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      yaw += 0.22;
      renderOnce();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      pitch = Math.min(1.15, pitch + 0.1);
      renderOnce();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      pitch = Math.max(0.25, pitch - 0.1);
      renderOnce();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      paused = !paused;
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * 0.01;
    pitch = Math.max(0.25, Math.min(1.15, pitch + dy * 0.008));
    renderOnce();
  });
  const endDrag = () => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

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
      if (!document.hidden && frameCb && (orbit || (!paused && t - lastFrame >= 50))) {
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

function buildMapMesh(state: WebGLMapState, t: number): { mesh: MeshBuilder; bg: [number, number, number] } {
  const pal = THEME_PALETTE[state.theme] ?? THEME_PALETTE.lab;
  const b = createBuilder();

  // Sea / space plane
  pushBox(b, 0, -0.45, 0, 9.6, 0.25, 4.6, pal.water);

  // 5 islands along an adventure curve
  const islands: Array<{ id: string; x: number; z: number; color: [number, number, number] }> = [
    { id: 'day-1', x: -3.4, z: 0.7, color: [0.32, 0.82, 0.56] },
    { id: 'day-2', x: -1.7, z: -0.65, color: [0.36, 0.78, 0.88] },
    { id: 'day-3', x: 0.0, z: 0.55, color: [0.98, 0.78, 0.34] },
    { id: 'day-4', x: 1.85, z: -0.55, color: [0.44, 0.85, 0.44] },
    { id: 'day-5', x: 3.5, z: 0.45, color: [0.68, 0.56, 0.96] },
  ];

  islands.forEach((isl, idx) => {
    const done = state.completedAreas.includes(isl.id);
    const review = state.reviewAreas.includes(isl.id);
    const bob = Math.sin(t * 1.4 + idx) * 0.04;

    // A stepped shore, a grassy ledge and a lookout with a contrasting roof.
    pushBox(b, isl.x, -0.25 + bob, isl.z, 1.5, 0.26, 1.45, [0.96, 0.8, 0.51]);
    pushBox(b, isl.x, -0.01 + bob, isl.z, 1.21, 0.24, 1.18, [0.65, 0.4, 0.29]);
    pushBox(b, isl.x, 0.16 + bob, isl.z, 1.29, 0.1, 1.26, done ? isl.color : pal.ground);
    const height = 0.32 + idx % 3 * 0.12;
    pushBox(b, isl.x, 0.21 + height / 2 + bob, isl.z, 0.44, height, 0.45, [0.97, 0.94, 0.85]);
    pushBox(b, isl.x, 0.27 + height + bob, isl.z, 0.56, 0.12, 0.54, done ? [1, 0.8, 0.17] : isl.color);
    pushBox(b, isl.x, 0.32 + bob, isl.z + 0.23, 0.14, 0.22, 0.03, [0.14, 0.23, 0.39]);
    pushBox(b, isl.x - 0.42, 0.34 + bob, isl.z + 0.23, 0.09, 0.26, 0.09, [0.48, 0.31, 0.21]);
    pushBox(b, isl.x - 0.42, 0.55 + bob, isl.z + 0.23, 0.27, 0.29, 0.27, [0.1, 0.59, 0.35]);

    // Victory flag when cleared
    if (done) {
      pushBox(b, isl.x + 0.36, 0.68 + bob, isl.z - 0.25, 0.06, 0.75, 0.06, [0.4, 0.25, 0.15]);
      pushBox(b, isl.x + 0.54, 0.95 + bob, isl.z - 0.25, 0.32, 0.2, 0.06, [0.98, 0.45, 0.12]);
    }
    // Floating review beacon
    if (review) {
      const pulse = 1.15 + Math.sin(t * 4) * 0.12;
      pushBox(b, isl.x, pulse + bob, isl.z, 0.24, 0.24, 0.24, [0.98, 0.36, 0.24]);
    }
  });

  // Stepping bridges between Day 1-2-3
  pushBox(b, -2.55, -0.15, 0.02, 0.7, 0.08, 0.26, [0.82, 0.66, 0.42]);
  pushBox(b, -0.85, -0.15, -0.05, 0.7, 0.08, 0.26, [0.82, 0.66, 0.42]);

  // 3D Explorer Boat sailing between Day 3 and Day 4
  const boatProgress = state.boatUnlocked ? 0.5 + Math.sin(t * 0.9) * 0.32 : 0.0;
  const bx = 0.75 + boatProgress * 0.55;
  const bz = 0.05 + Math.sin(t * 1.8) * 0.08;
  const by = -0.18 + Math.sin(t * 2.5) * 0.04;
  pushBox(b, bx, by, bz, 0.56, 0.18, 0.28, [0.76, 0.38, 0.14]);
  pushBox(b, bx, by + 0.32, bz, 0.05, 0.52, 0.05, [0.95, 0.92, 0.85]);
  pushBox(b, bx + 0.14, by + 0.38, bz, 0.26, 0.3, 0.04, state.boatUnlocked ? [1.0, 0.95, 0.45] : [0.95, 0.98, 1.0]);

  return { mesh: b, bg: pal.bg };
}

export function renderWebGLAdventureMap(
  container: HTMLElement,
  state: WebGLMapState,
  onContextLost?: () => void,
): boolean {
  let ctrl = mapControllers.get(container);
  if (!ctrl) {
    const canvas = document.createElement('canvas');
    canvas.className = 'az-webgl-canvas';
    canvas.setAttribute('aria-label', '3D冒険マップ（ドラッグまたは矢印キーで回転、スペースキーで一時停止できます）');
    canvas.setAttribute('role', 'img');
    container.textContent = '';
    container.appendChild(canvas);

    const scene = createGLScene(canvas, 0.12, 0.62, 7.6, () => {
      mapControllers.delete(container);
      container.textContent = '';
      onContextLost?.();
    });
    if (!scene) {
      container.textContent = '';
      return false;
    }

    let currentState = state;
    scene.startLoop((t) => {
      const built = buildMapMesh(currentState, t);
      scene.setMesh(built.mesh, built.bg, false);
    });

    ctrl = {
      update(next) {
        currentState = next;
        const built = buildMapMesh(currentState, 0);
        scene.setMesh(built.mesh, built.bg, true);
      },
    };
    mapControllers.set(container, ctrl);
  } else {
    ctrl.update(state);
  }
  return true;
}

// ============================================================================
// 2. WebGL 5-Stage Explorer Base (3 themes × 5 buildings + up to 6 3D items)
// ============================================================================

const baseControllers = new WeakMap<HTMLElement, { update: (state: WebGLBaseState) => void }>();

function buildBaseMesh(state: WebGLBaseState, t: number): { mesh: MeshBuilder; bg: [number, number, number] } {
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
