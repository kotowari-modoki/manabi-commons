// ABOUTME: 太陽と惑星の表面を計算で描く WGSL です。画像は使わず、しま・クレーター・雲・海岸線を式と小さな地図から作ります。
// ABOUTME: 視線と球の交わる点を画素ごとに求めるので、すぐ近くまで寄っても丸く見え、輪とも正しく前後します。

export const PLANETS_WGSL = /* wgsl */ `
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

struct Globe { @builtin(position) position: vec4f, @location(0) way: vec3f, @location(1) @interpolate(flat) n: u32 }
struct Shown { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }

/** 中心 center・半径 size の球を、まわりの大気ごとおおう四角形 */
fn cover(c: vec2f, center: vec3f, size: f32, n: u32) -> Globe {
  let to = center - frame.eye; let far = length(to); let f = to / far;
  let side = normalize(cross(f, vec3f(0.0, 1.0, 0.001))); let up = cross(side, f);
  let half = size * far / sqrt(max(far * far - size * size, 1e-6));
  let at = center + (side * c.x + up * c.y) * half;
  return Globe(frame.viewProjection * vec4f(at, 1.0), at - frame.eye, n);
}
struct Hit { ray: vec3f, near: f32, normal: vec3f, along: f32 }
/** near は、視線が中心からどれだけ離れて通るか（半径を1とする） */
fn meet(way: vec3f, center: vec3f, radius: f32) -> Hit {
  let ray = normalize(way); let start = frame.eye - center;
  let b = dot(start, ray); let off = start - ray * b;
  let near = length(off) / radius;
  let inner = sqrt(max(0.0, 1.0 - near * near)) * radius;
  return Hit(ray, near, normalize(off / radius * min(1.0, 1.0 / max(near, 1e-5)) - ray * inner / radius), -b - inner);
}
fn depthOf(at: vec3f) -> f32 { let p = frame.viewProjection * vec4f(at, 1.0); return clamp(p.z / p.w, 0.0, 1.0); }

struct Ground { color: vec3f, height: f32, shine: f32, night: vec3f }

fn earthAt(lon: f32, lat: f32) -> vec4f {
  let at = vec2f(fract(lon / 6.2831853 + 0.5) * 1024.0 - 0.5, clamp(0.5 - lat / 3.1415927, 0.0, 1.0) * 512.0 - 0.5);
  let i = vec2i(floor(at)); let f = at - floor(at);
  var v: array<vec4f, 4>;
  for (var k = 0; k < 4; k++) {
    let x = (i.x + (k & 1) + 1024) % 1024; let y = clamp(i.y + (k >> 1), 0, 511);
    v[k] = unpack4x8unorm(earth[y * 1024 + x]);
  }
  return mix(mix(v[0], v[1], f.x), mix(v[2], v[3], f.x), f.y);
}
fn earthGround(p: vec3f, fine: i32) -> Ground {
  let rough = vec3f(noise3(p * 34.0), noise3(p * 34.0 + 50.0), noise3(p * 34.0 + 90.0)) - 0.5 + (vec3f(noise3(p * 90.0), noise3(p * 90.0 + 50.0), noise3(p * 90.0 + 90.0)) - 0.5) * 0.5;
  let q = normalize(p + rough * 0.022);
  let lat = asin(clamp(q.y, -1.0, 1.0)); let map = earthAt(atan2(q.x, q.z), lat);
  let land = smoothstep(0.42, 0.58, map.x);
  let hills = fbm3(p * 9.0, fine); let grain = fbm3(p * 30.0, max(2, fine - 1));
  let cold = smoothstep(0.86, 1.13, abs(lat) + (hills - 0.5) * 0.35);
  let dry = clamp(map.z * 1.35 + (grain - 0.5) * 0.7, 0.0, 1.0);
  let tropic = smoothstep(0.42, 0.05, abs(lat));
  var ground = mix(mix(vec3f(0.15, 0.2, 0.055), vec3f(0.035, 0.125, 0.03), tropic), vec3f(0.24, 0.21, 0.1), smoothstep(0.45, 0.75, grain) * 0.7);
  ground = mix(ground, mix(vec3f(0.62, 0.42, 0.2), vec3f(0.42, 0.25, 0.12), grain), smoothstep(0.25, 0.7, dry));
  ground = mix(ground, vec3f(0.13, 0.15, 0.09), smoothstep(0.72, 0.95, abs(lat)) * 0.7);
  ground = mix(ground, vec3f(0.86, 0.91, 0.97), max(cold, smoothstep(0.66, 0.78, hills) * 0.7));
  let sea = mix(vec3f(0.006, 0.032, 0.115), vec3f(0.02, 0.19, 0.26), smoothstep(0.02, 0.5, map.y)) * (0.85 + 0.3 * hills);
  let frozen = smoothstep(1.25, 1.34, abs(lat) + (grain - 0.5) * 0.16);
  let color = mix(mix(sea, ground, land), vec3f(0.8, 0.88, 0.95), frozen * (1.0 - land));
  let towns = pow(map.w, 1.5) * smoothstep(0.42, 0.72, noise3(p * 150.0)) * 1.7 + pow(map.w, 4.0) * 0.8;
  return Ground(color, land * (hills * 0.75 + grain * 0.35 - 0.5), (1.0 - land) * (1.0 - frozen), vec3f(1.0, 0.6, 0.24) * towns * smoothstep(0.2, 0.5, map.x));
}
fn earthCloud(p: vec3f, fine: i32) -> f32 {
  let t = frame.time * 0.006; let lat = p.y;
  let q = vec3f(p.x, p.y * 1.7, p.z) * 2.1 + vec3f(t, 0.0, -t);
  let swirl = vec3f(fbm3(q + 4.0, 3), fbm3(q + 9.0, 3), fbm3(q + 15.0, 3)) - 0.5;
  let body = fbm3(q * 1.5 + swirl * 2.6, fine + 1);
  let belt = 0.05 * cos(lat * 15.0) + 0.035 * smoothstep(0.5, 0.85, abs(lat));
  return smoothstep(0.535, 0.72, body + belt);
}

fn craters(p: vec3f, scale: f32) -> f32 {
  let q = p * scale; let cell = floor(q); var h = 0.0;
  for (var k = 0; k < 27; k++) {
    let c = cell + vec3f(f32(k % 3) - 1.0, f32((k / 3) % 3) - 1.0, f32(k / 9) - 1.0);
    let size = 0.18 + 0.5 * pow(hash3(c + 7.0), 3.0);
    let d = length(q - c - vec3f(hash3(c), hash3(c + 19.0), hash3(c + 41.0))) / size;
    if (hash3(c + 77.0) < 0.55) { h += (smoothstep(0.75, 1.0, d) * smoothstep(1.5, 1.0, d) * 0.55 - smoothstep(0.95, 0.35, d) * 0.8) * size; }
  }
  return h;
}

/** 模様。0: 水星、1: 木星、2: 地球、3: 火星、4: 金星、5: 土星、6: 重い惑星 */
fn groundOf(kind: f32, p: vec3f, a: vec3f, b: vec3f, fine: i32) -> Ground {
  if (kind == 2.0) { return earthGround(p, fine); }
  if (kind == 0.0) {
    let h = craters(p, 4.0) + craters(p, 9.0) * 0.5 + craters(p, 21.0) * 0.25;
    let tone = fbm3(p * 3.0, fine);
    return Ground(mix(b, a, smoothstep(0.3, 0.7, tone)) * (1.0 + h * 0.5), h * 0.6 + tone * 0.15, 0.0, vec3f(0.0));
  }
  if (kind == 3.0) {
    let tone = fbm3(p * 2.2 + fbm3(p * 4.0, 3) * 0.9, fine + 1); let grain = fbm3(p * 14.0, fine);
    var c = mix(b, a, smoothstep(0.36, 0.58, tone)) * (0.75 + grain * 0.5);
    let pole = smoothstep(0.93, 0.965, abs(p.y) + (grain - 0.5) * 0.06);
    // マリネリス峡谷のような、赤道ぞいの長いさけ目
    let rift = exp(-pow((p.y + 0.09 + (noise3(p * 7.0) - 0.5) * 0.09) * 34.0, 2.0)) * smoothstep(0.35, 0.75, p.z);
    c = mix(c * (1.0 - rift * 0.6), vec3f(0.88, 0.86, 0.84), pole);
    return Ground(c, tone * 0.5 + grain * 0.35 + craters(p, 7.0) * 0.5 - rift * 0.6, 0.0, vec3f(0.0));
  }
  if (kind == 4.0) {
    let bend = vec3f(p.x, (p.y + 0.35 * abs(p.x * p.z)) * 3.4, p.z);
    let k = fbm3(bend * 1.7 + fbm3(bend * 2.0 + frame.time * 0.01, 3) * 1.5, fine);
    return Ground(mix(b, a, smoothstep(0.28, 0.68, k)), 0.0, 0.0, vec3f(0.0));
  }
  // しまのある、ガスの惑星
  let calm = select(1.0, 0.25, kind == 5.0);
  let shear = vec3f(p.x, p.y * 5.5, p.z);
  let curl = fbm3(shear * 2.3 + vec3f(frame.time * 0.012, 0.0, 0.0), fine) - 0.5;
  let small = fbm3(shear * vec3f(7.0, 4.0, 7.0) + curl * 5.0, fine) - 0.5;
  let y = p.y + (curl * 0.075 + small * 0.03) * calm;
  let wide = 0.5 + 0.5 * sin(y * 15.0 + 0.6 + 1.2 * sin(y * 6.0)); let thin = 0.5 + 0.5 * sin(y * 43.0 + 2.0);
  var c = mix(b * 0.85, a, smoothstep(0.15, 0.85, wide * 0.78 + thin * 0.22 + small * 0.5 * calm));
  c = mix(c, a * vec3f(1.12, 1.12, 1.14), smoothstep(0.62, 0.95, wide) * 0.6) * (0.92 + small * 0.35 * calm);
  c = mix(c, c * vec3f(0.62, 0.66, 0.74), smoothstep(0.62, 0.95, abs(p.y)));
  if (kind == 1.0) {
    // 大赤斑
    let o = vec2f(atan2(p.x, p.z) * 0.92, asin(p.y) + 0.38) / vec2f(0.29, 0.135); let r = length(o);
    let spin = 0.5 + 0.5 * sin(r * 13.0 - atan2(o.y, o.x) * 2.0 + small * 6.0);
    c = mix(c, vec3f(0.86, 0.72, 0.58), smoothstep(1.45, 1.05, r) * 0.75);
    c = mix(c, mix(vec3f(0.5, 0.12, 0.05), vec3f(0.72, 0.27, 0.13), spin), smoothstep(1.02, 0.82, r));
  }
  return Ground(c, 0.0, 0.0, vec3f(0.0));
}

/** 輪の濃さ。r は惑星の半径を1とする。土星は B 環・カッシーニの間・A 環の本物に近い割合 */
fn ringAt(r: f32) -> f32 {
  let grain = 0.7 + 0.3 * noise(vec2f(r * 90.0, 1.0)) * (0.5 + noise(vec2f(r * 26.0, 5.0)));
  let c = smoothstep(1.23, 1.3, r) * smoothstep(1.54, 1.5, r) * 0.22;
  let b = smoothstep(1.5, 1.56, r) * smoothstep(1.955, 1.94, r) * 0.95;
  let a = smoothstep(2.02, 2.04, r) * smoothstep(2.275, 2.26, r) * 0.68 * (1.0 - 0.8 * smoothstep(0.012, 0.004, abs(r - 2.214)));
  return (a + b + c) * grain;
}

fn axisOf(b: Body) -> vec3f { return normalize(vec3f(sin(b.air.w) * 0.35, cos(b.air.w), sin(b.air.w) * 0.94)); }

@vertex fn planetVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Globe {
  let b = scene.bodies[n];
  return cover(corner(i) * 1.02, b.place.xyz, b.place.w * 1.12, n);
}
@fragment fn planetFragment(v: Globe) -> Shown {
  let b = scene.bodies[v.n]; let R = b.place.w;
  let hit = meet(v.way, b.place.xyz, R);
  let blur = fwidth(hit.near); let sun = normalize(-b.place.xyz);
  if (R <= 0.0 || hit.near > 1.12) { discard; }
  let n = hit.normal; let lit = dot(n, sun);
  // 大気。球の外では、ふちから離れるほどうすくなる
  let air = b.air.xyz; let day = smoothstep(-0.28, 0.35, lit);
  let inside = 1.0 - smoothstep(1.0 - blur, 1.0 + blur, hit.near);
  let halo = air * exp(-max(0.0, hit.near - 1.0) * 42.0) * day * smoothstep(1.12, 1.04, hit.near) * 0.5;
  if (inside <= 0.0) { return Shown(vec4f(halo, 0.0), depthOf(b.place.xyz)); }

  let axis = axisOf(b); let turn = frame.time * b.b.w + b.spin.x;
  let e = normalize(cross(axis, vec3f(0.0, 0.0, 1.0))); let g = cross(e, axis);
  let x = e * cos(turn) + g * sin(turn); let z = g * cos(turn) - e * sin(turn);
  let p = vec3f(dot(n, x), dot(n, axis), dot(n, z));
  let kind = b.a.w;
  // 画面で小さいときは、細かい模様を省く
  let pixel = blur; let fine = i32(clamp(2.0 - log2(pixel * 14.0), 2.0, 6.0));
  let ground = groundOf(kind, p, b.a.xyz, b.b.xyz, fine);
  var bumped = n;
  if (ground.height != 0.0 && pixel < 0.03) {
    let s = max(0.004, pixel * 1.2);
    let t1 = normalize(cross(p, vec3f(0.0, 1.0, 0.01))); let t2 = cross(p, t1);
    let d1 = groundOf(kind, normalize(p + t1 * s), b.a.xyz, b.b.xyz, fine).height - ground.height;
    let d2 = groundOf(kind, normalize(p + t2 * s), b.a.xyz, b.b.xyz, fine).height - ground.height;
    let slope = (t1 * d1 + t2 * d2) / s * 0.055;
    bumped = normalize(n - (x * slope.x + axis * slope.y + z * slope.z));
  }
  var light = max(0.0, dot(bumped, sun)) * smoothstep(-0.05, 0.12, lit);
  var color = ground.color;
  if (kind == 2.0) {
    let cloud = earthCloud(p, fine);
    let shade = earthCloud(normalize(p + vec3f(dot(sun, x), dot(sun, axis), dot(sun, z)) * 0.012), max(2, fine - 1));
    let face = max(0.0, dot(n, normalize(sun - hit.ray)));
    let gleam = (pow(face, 45.0) * 0.22 + pow(face, 420.0) * 0.8) * ground.shine * (1.0 - cloud) * 1.1;
    color = color * (1.0 - shade * 0.5) * light * 1.5 + vec3f(1.0, 0.86, 0.66) * gleam * 0.55 * step(0.0, lit);
    let warm = mix(vec3f(1.0, 0.5, 0.28), vec3f(1.0), smoothstep(0.0, 0.32, lit));
    color = mix(color, vec3f(0.92, 0.95, 1.0) * warm * (max(0.0, lit) * 0.95 + 0.004) * (0.72 + cloud * 0.35), cloud * 0.94);
    color += ground.night * smoothstep(0.06, -0.16, lit) * (1.0 - cloud * 0.75) * 1.15;
  } else {
    if (kind == 5.0 || kind == 6.0) {
      // 輪の影
      let high = dot(sun, axis); let r = length(n - sun * dot(n, axis) / (high + select(-1e-4, 1e-4, high > 0.0)));
      if (dot(n, axis) * high < 0.0) { light *= 1.0 - ringAt(r) * 0.8; }
    }
    color = color * light * 1.15;
  }
  // 手前の空気。ふちほど厚く見える
  let rim = pow(1.0 - max(0.0, dot(n, -hit.ray)), 3.0);
  color = color * (1.0 - rim * day * min(1.0, length(air)) * 0.5) + air * (rim * 0.75 + 0.012) * day;
  color += b.a.xyz * 0.004;
  return Shown(vec4f(mix(halo, color, inside), inside), depthOf(frame.eye + hit.ray * hit.along));
}

struct Ring { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) at: vec3f, @location(2) @interpolate(flat) n: u32 }
@vertex fn ringVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Ring {
  let b = scene.bodies[n]; let c = corner(i) * 2.3; let axis = axisOf(b);
  let x = normalize(cross(axis, vec3f(0.0, 0.0, 1.0))); let y = cross(axis, x);
  let at = (x * c.x + y * c.y) * b.place.w * b.spin.y;
  return Ring(frame.viewProjection * vec4f(b.place.xyz + at, 1.0), c, at, n);
}
@fragment fn ringFragment(v: Ring) -> @location(0) vec4f {
  let b = scene.bodies[v.n]; let r = length(v.uv); let dense = ringAt(r);
  let sun = normalize(-b.place.xyz); let along = dot(v.at, sun);
  // 惑星の影
  let off = length(v.at - sun * along) / b.place.w;
  let light = select(1.0, smoothstep(0.96, 1.03, off), along < 0.0);
  let tone = mix(vec3f(0.5, 0.4, 0.29), vec3f(0.86, 0.75, 0.58), noise(vec2f(r * 34.0, 9.0)));
  return vec4f(tone * dense * (light * 0.72 + 0.02), dense * 0.92);
}

@vertex fn sunVertex(@builtin(vertex_index) i: u32) -> Globe { return cover(corner(i) * 1.01, vec3f(0.0), scene.sun.x, 0u); }
@fragment fn sunFragment(v: Globe) -> Shown {
  let hit = meet(v.way, vec3f(0.0), scene.sun.x); let blur = fwidth(hit.near);
  let inside = 1.0 - smoothstep(1.0 - blur * 2.0, 1.0, hit.near);
  if (inside <= 0.0) { discard; }
  let n = hit.normal; let facing = max(0.0, dot(n, -hit.ray)); let t = frame.time;
  let flow = fbm3(n * 4.0 + vec3f(0.0, t * 0.03, 0.0), 4);
  let grain = fbm3(n * 17.0 + flow * 4.0 + vec3f(t * 0.05), 4);
  let fire = smoothstep(0.3, 0.72, grain * 0.62 + flow * 0.42);
  let spot = smoothstep(0.34, 0.24, fbm3(n * vec3f(3.0, 6.0, 3.0) + 40.0, 3)) * smoothstep(0.65, 0.2, abs(n.y));
  let color = mix(vec3f(2.0, 0.42, 0.04), vec3f(4.6, 2.9, 1.15), fire) * mix(0.42, 1.12, pow(facing, 0.55)) * (1.0 - spot * 0.75);
  return Shown(vec4f(color * inside, inside), depthOf(frame.eye + hit.ray * hit.along));
}`;
