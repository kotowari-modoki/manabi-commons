// ABOUTME: Zero-dependency WebGL 3D renderers for AI-Zemi Adventure Map and 5-stage Explorer Base.
// ABOUTME: Gracefully falls back to static SVG when WebGL is unavailable and respects prefers-reduced-motion.

import {
  bladeAngle, boatPosition, buildIslands, homeView, hub, islands, mapCamera, mapPins,
  pickIsland, project, visitorCamera, windmillBlades, type WebGLMapState,
} from './ai-zemi-islands';
import {
  chooseSeaVisitor, clouds, gulls, mapFragment, mapVertex, ocean, sailboat, seaVisitorMesh, visitorClues,
  visitorPosition, visitorStroke,
} from './ai-zemi-map-art';
import { bindMapControls } from './ai-zemi-map-controls';
import { THEME_PALETTE, buildBaseFloating, buildBaseStill, type WebGLBaseState } from './ai-zemi-base-models';
import { createShadowMap, createStage, getWebGL2, linkProgram, sunMatrix, type SceneLook } from './ai-zemi-gl2';
import { createBuilder, pushBox, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { smoothNormals, type Prop } from './ai-zemi-shapes';
export { createBuilder, pushBox, type MeshBuilder } from './ai-zemi-mesh';
export type { WebGLMapState } from './ai-zemi-islands';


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

export interface SceneCamera {
  yaw: number;
  pitch: number;
  dist: number;
  target: Vec3;
  /** Stands exactly here, for example at someone's eyes: no stepping back on narrow screens, and no turning by hand. */
  fixed?: boolean;
}

// Narrow canvases step back so the whole scene still fits across the width.
export function cameraEye(camera: SceneCamera, aspect: number): Vec3 {
  const effectiveDist = aspect < 1.5 && !camera.fixed ? camera.dist * (1.5 / Math.max(0.85, aspect)) : camera.dist;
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
  /** Called after every picture, for labels that follow the scene. */
  onRender?: () => void;
}

export interface GLScene {
  canvas: HTMLCanvasElement;
  setMesh: (mesh: MeshBuilder, bg: Vec3, redraw?: boolean) => void;
  /** Like setMesh with its own light, and without drawing yet. */
  setBase: (mesh: MeshBuilder, look: SceneLook) => void;
  /** Parts that change shape while they move. Everything else belongs in setMesh or setProps. */
  setMoving: (mesh: MeshBuilder) => void;
  setProps: (props: Prop[]) => void;
  /** False while paused, under reduced motion or before the loop starts. */
  animating: () => boolean;
  setCamera: (camera: SceneCamera) => void;
  getCamera: () => SceneCamera;
  startLoop: (onFrame: (t: number) => void, orbit?: boolean) => void;
  renderOnce: () => void;
  dispose: () => void;
}

/** Ordinary daylight, or moonlight when the background is dark. */
export function lookFor(bg: Vec3): SceneLook {
  const dark = (bg[0] + bg[1] + bg[2]) / 3 < 0.35;
  return dark
    ? { sky: bg, sun: [0.55, 0.85, 0.45], sunColor: [0.82, 0.86, 1], sunPower: 0.8, ambient: 6 }
    : { sky: bg, sun: [0.55, 0.85, 0.45] };
}

export function createGLScene(
  canvas: HTMLCanvasElement,
  initialYaw: number,
  initialPitch: number,
  initialDist: number,
  onContextLost?: () => void,
  options: GLSceneOptions = {},
): GLScene | null {
  const stage = createStage(canvas);
  if (!stage) return null;

  let seconds = 0;
  let yaw = initialYaw;
  let pitch = initialPitch;
  let dist = initialDist;
  let target: Vec3 = options.target ?? [0, 0.3, 0];
  let fixed = false;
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

  function renderOnce(): void {
    if (disposed) return;
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const camera = { yaw, pitch, dist, target, fixed };
    stage!.render({ matrix: cameraMatrix(camera, aspect), eye: cameraEye(camera, aspect) }, seconds);
    options.onRender?.();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    visibility?.disconnect();
    sizes?.disconnect();
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    rafId = null;
    frameCb = null;
    stage!.dispose();
  }

  // The first size can arrive after the first drawing, for example when a hidden panel opens.
  const sizes = 'ResizeObserver' in window ? new ResizeObserver(() => renderOnce()) : null;
  sizes?.observe(canvas);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dispose();
    onContextLost?.();
  });

  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (e) => {
    if (fixed) return;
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
    if (!options.zoom || fixed) return;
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
    if (fixed) return;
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

  function startLoop(onFrame: (t: number) => void, orbit = true): void {
    frameCb = onFrame;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onFrame(0);
      renderOnce();
      return;
    }
    if (rafId !== null) return;
    let last = -Infinity;
    const tick = (t: number) => {
      if (disposed || !canvas.isConnected) {
        dispose();
        return;
      }
      if (visible && !document.hidden && frameCb && !paused) {
        const gap = t - last;
        // Fast displays do not need more than 60 pictures a second.
        if (gap >= 14) {
          last = t;
          if (Number.isFinite(gap)) stage!.noteFrame(gap);
          const step = Number.isFinite(gap) ? Math.min(gap, 100) / 1000 : 0;
          seconds += step;
          if (orbit && !dragging) yaw += 0.13 * step;
          frameCb(seconds);
          renderOnce();
        }
      } else last = -Infinity;
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
  }

  return {
    canvas,
    setMesh(mesh, bg, redraw = true) {
      if (disposed) return;
      stage.setBase(mesh);
      stage.setLook(lookFor(bg));
      if (redraw) renderOnce();
    },
    setMoving: mesh => { if (!disposed) stage.setMoving(mesh); },
    setProps: props => { if (!disposed) stage.setProps(props); },
    setBase(mesh, look) {
      if (disposed) return;
      stage.setBase(mesh);
      stage.setLook(look);
    },
    animating: () => rafId !== null && !paused,
    setCamera(camera) {
      yaw = camera.yaw;
      fixed = camera.fixed ?? false;
      pitch = fixed ? camera.pitch : Math.max(minPitch, Math.min(maxPitch, camera.pitch));
      dist = options.zoom && !fixed ? Math.min(options.zoom.max, Math.max(options.zoom.min, camera.dist)) : camera.dist;
      target = camera.target;
      renderOnce();
    },
    getCamera: () => ({ yaw, pitch, dist, target, fixed }),
    startLoop,
    renderOnce,
    dispose,
  };
}


// ============================================================================
// 1. WebGL Adventure Map (5 islands + sailing boat + beacon for review areas)
// ============================================================================

const mapControllers = new WeakMap<HTMLElement, { update: (state: WebGLMapState) => void }>();
const failedMaps = new WeakSet<HTMLElement>();

const MAP_SUN: Vec3 = [-0.56, 0.86, 0.48];
const MAP_SHADOW_RADIUS = 5.6;

function createMapPainter(gl: WebGL2RenderingContext, metVisitors: readonly string[] = []) {
  const program = linkProgram(gl, mapVertex, mapFragment);
  const buffer = gl.createBuffer();
  if (!program || !buffer) return null;
  const shadow = createShadowMap(gl, 1536);

  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < 3; i += 1) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const camera = uniform('uMvp'), time = uniform('uTime'), boat = uniform('uBoat');
  const part = uniform('uPart'), water = uniform('uWater'), rotor = uniform('uRotor'), view = uniform('uView');
  gl.uniform3fv(uniform('uCoast[0]'), islands.flatMap(i => [i.x, i.z, i.radius]));
  const sunView = sunMatrix(MAP_SUN, [0, 0.2, -0.3], MAP_SHADOW_RADIUS);
  gl.uniformMatrix4fv(uniform('uShadowMatrix'), false, sunView);
  gl.uniform1f(uniform('uShadowTexel'), 2 * MAP_SHADOW_RADIUS / shadow.size);
  gl.uniform3fv(uniform('uSun'), MAP_SUN);
  gl.uniform3f(uniform('uSunColor'), 1.62, 1.5, 1.28);
  gl.uniform3f(uniform('uSkyColor'), 0.84, 0.92, 0.97);
  gl.uniform1f(uniform('uAmbient'), 0.68);
  const ranges: Array<{ first: number; count: number }> = [];
  // Roll once per map, independent of changes to progress, camera and theme.
  const visitor = chooseSeaVisitor(Math.random(), metVisitors);
  const swimmer = visitor && seaVisitorMesh(visitor);
  if (swimmer) smoothNormals(swimmer, 0, 0.4);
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
    gl.uniform1f(time, seconds);
    gl.uniform3fv(boat, boatPosition(unlocked, seconds));
    const angle = bladeAngle(seconds);
    gl.uniform4f(rotor, hub[0], hub[1], Math.cos(angle), Math.sin(angle));
    if (position) gl.uniform4f(location, ...position, observing ? 2 : 1);
    else if (visitor) gl.uniform4f(location, 0, 0, 0, 0);
    const show = (casting: boolean) => ranges.forEach(({ first, count }, i) => {
      if (casting && (i === 0 || i === 4)) return;
      if (observing && i !== 0 && i !== 6) return;
      if (onlyExtra && i !== 0 && i !== 7) return;
      if (i === 6 && !position) return;
      gl.uniform1i(part, i);
      gl.drawArrays(gl.TRIANGLES, first, count);
    });

    // First the scene as the sun sees it, then as the learner sees it. A texture must not be read while it is written.
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.frame);
    gl.viewport(0, 0, shadow.size, shadow.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(camera, false, sunView);
    show(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, shadow.image);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(camera, false, matrix);
    // The map camera has no perspective, so every point is seen from the same direction.
    const length = Math.hypot(matrix[2], matrix[6], matrix[10]) || 1;
    gl.uniform3f(view, -matrix[2] / length, -matrix[6] / length, -matrix[10] / length);
    show(false);
  }

  return {
    upload, draw, visitor,
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteFramebuffer(shadow.frame);
      gl.deleteTexture(shadow.image);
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
  const gl = getWebGL2(canvas, { antialias: true });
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

  // Lowered when frames keep arriving late.
  let sharpness = 2;
  let late = 0;
  // Position the labels in CSS pixels only when the projection changes.
  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, sharpness);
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
      late = step && elapsed > 55 && elapsed < 400 ? late + 1 : Math.max(0, late - 0.5);
      if (late > 25 && sharpness > 1) {
        sharpness = sharpness > 1.5 ? 1.5 : 1;
        late = 0;
        resize();
      }
      if (painter.visitor && foregroundVisible && !savedMap) {
        // Show a still, surfaced pose even when the map starts with animation disabled.
        visitSeconds = motion.matches && visitSeconds === 0 ? 9 : visitSeconds + step;
      }
      const observing = Boolean(savedMap);
      const swimmer = painter.visitor && visitorPosition(visitSeconds, observing);
      painter.draw(matrix, seconds, state.boatUnlocked, swimmer, observing, Boolean(hooks.onlyExtras?.()));
      // The encounter stays available on this page even once the animal has dived.
      if (painter.visitor && swimmer && observe?.hidden) {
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

    const scene = createGLScene(canvas, 0.48, 0.5, 6.7, () => {
      baseControllers.delete(container);
      container.textContent = '';
      onContextLost?.();
    });
    if (!scene) {
      container.textContent = '';
      return false;
    }

    let currentState = state;
    let seconds = 0;
    const show = () => {
      const { mesh, bg } = buildBaseStill(currentState);
      scene.setMoving(buildBaseFloating(currentState, seconds));
      scene.setMesh(mesh, bg, true);
    };
    show();
    scene.startLoop((t) => {
      seconds = t;
      scene.setMoving(buildBaseFloating(currentState, t));
    });

    ctrl = {
      update(next) {
        currentState = next;
        canvas.setAttribute('aria-label', `3D探検ベース レベル${next.level}（ドラッグまたは矢印キーで回転、スペースキーで一時停止できます）`);
        show();
      },
    };
    baseControllers.set(container, ctrl);
  } else {
    ctrl.update(state);
  }
  return true;
}
