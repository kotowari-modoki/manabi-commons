// ABOUTME: Lab の四つの世界が共通に使う、注視点のまわりを回るカメラと行列の計算です。
// ABOUTME: GPU 版も軽量版（Canvas 2D）も同じカメラを使うので、どちらでも同じ位置に見えます。

export type Vec3 = [number, number, number];
/** 列優先の4×4行列 */
export type Mat4 = Float32Array;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function unit(a: Vec3): Vec3 {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
}

export function lookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  const z = unit(sub(eye, target)), x = unit(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

/** 奥行きを 0〜1 に写す透視投影（WebGPU の決まり） */
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, far / (near - far), -1, 0, 0, (near * far) / (near - far), 0]);
}

export function orthographic(half: number, near: number, far: number): Mat4 {
  return new Float32Array([1 / half, 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, 1 / (near - far), 0, 0, 0, near / (near - far), 1]);
}

export interface CameraOptions {
  target: Vec3;
  yaw: number;
  pitch: number;
  distance: number;
  pitchRange: [number, number];
  distanceRange: [number, number];
  /** 視野の縦の角度（ラジアン） */
  fov?: number;
  /** 操作パネルのぶん、中心を左へずらす割合（画面の横はばに対する比） */
  shift?: number;
}

/** カメラの置き方 */
export interface Pose { target: Vec3; yaw: number; pitch: number; distance: number; shift: number }

export interface Projected { x: number; y: number; depth: number; /** 長さ1が何画素になるか */ scale: number }

export class OrbitCamera {
  yaw: number;
  pitch: number;
  distance: number;
  target: Vec3;
  aspect = 1.6;
  shift: number;
  constructor(private options: CameraOptions) {
    this.yaw = options.yaw;
    this.pitch = options.pitch;
    this.distance = options.distance;
    this.target = [...options.target];
    this.shift = options.shift ?? 0;
  }

  /** 天体などに寄っているあいだの、近づける範囲。null ならもとの範囲 */
  range: [number, number] | null = null;

  get base(): Pose {
    const { target, yaw, pitch, distance, shift = 0 } = this.options;
    return { target: [...target], yaw, pitch, distance, shift };
  }
  get pose(): Pose {
    return { target: [...this.target], yaw: this.yaw, pitch: this.pitch, distance: this.distance, shift: this.shift };
  }
  set pose(p: Pose) { Object.assign(this, { ...p, target: [...p.target] }); }

  home(): void {
    this.range = null;
    const { shift: _, ...rest } = this.base;
    Object.assign(this, rest);
  }

  rotate(dx: number, dy: number): void {
    const [low, high] = this.options.pitchRange;
    this.yaw -= dx;
    this.pitch = Math.min(high, Math.max(low, this.pitch + dy));
  }

  zoom(factor: number): void {
    const [low, high] = this.range ?? this.options.distanceRange;
    this.distance = Math.min(high, Math.max(low, this.distance * factor));
  }

  /** 縦長の画面では、横はばに収まるように少し下がる */
  private get reach(): number {
    return this.distance * Math.max(1, 1.45 / this.aspect);
  }

  get eye(): Vec3 {
    const c = Math.cos(this.pitch), r = this.reach;
    return [
      this.target[0] + r * c * Math.sin(this.yaw),
      this.target[1] + r * Math.sin(this.pitch),
      this.target[2] + r * c * Math.cos(this.yaw),
    ];
  }

  get view(): Mat4 { return lookAt(this.eye, this.target); }

  /** 画面の右・上・手前の向き */
  get axes(): [Vec3, Vec3, Vec3] {
    const back = unit(sub(this.eye, this.target)), right = unit(cross([0, 1, 0], back));
    return [right, cross(back, right), back];
  }

  get projection(): Mat4 {
    const p = perspective(this.options.fov ?? 0.72, this.aspect, Math.min(0.05, this.distance * 0.05), 400);
    p[8] = this.shift * 2;
    return p;
  }

  get viewProjection(): Mat4 { return multiply(this.projection, this.view); }

  /** 画面の画素の位置へ写す。うしろにあるときは null */
  projector(width: number, height: number): (point: Vec3) => Projected | null {
    const m = this.viewProjection, f = 1 / Math.tan((this.options.fov ?? 0.72) / 2);
    return ([x, y, z]) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.05) return null;
      return {
        x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * width,
        y: (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * height,
        depth: w,
        scale: (f * height) / 2 / w,
      };
    };
  }

  /** 画面上の点（0〜1）から出る光線が、高さ y の水平面と交わる場所 */
  onPlane(u: number, v: number, y: number): Vec3 | null {
    const eye = this.eye, forward = unit(sub(this.target, eye)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward);
    const t = Math.tan((this.options.fov ?? 0.72) / 2);
    const nx = (u * 2 - 1 + this.shift * 2) * t * this.aspect, ny = (1 - v * 2) * t;
    const ray: Vec3 = [0, 1, 2].map((i) => forward[i] + right[i] * nx + up[i] * ny) as Vec3;
    const k = (y - eye[1]) / ray[1];
    return k > 0 ? [eye[0] + ray[0] * k, y, eye[2] + ray[2] * k] : null;
  }
}

/** 二つの置き方の間。距離は倍率で変えるので、遠くからでも一定の速さで寄って見える */
export function between(a: Pose, b: Pose, t: number): Pose {
  const k = t * t * t * (t * (t * 6 - 15) + 10), mix = (x: number, y: number) => x + (y - x) * k;
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)), distance = a.distance * (b.distance / a.distance) ** k;
  // 寄る先が画面からはずれないように、見る点は距離の変わり方に合わせて動かす。
  const near = Math.abs(b.distance - a.distance) < 1e-6 ? k : (distance - a.distance) / (b.distance - a.distance);
  return {
    target: a.target.map((v, i) => v + (b.target[i] - v) * near) as Vec3,
    yaw: a.yaw + turn * k, pitch: mix(a.pitch, b.pitch), distance, shift: mix(a.shift, b.shift),
  };
}
