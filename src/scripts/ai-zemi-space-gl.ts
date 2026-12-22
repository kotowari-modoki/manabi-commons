// ABOUTME: Zero-dependency WebGL2 renderer for the space trip: twinkling star field and Milky Way, a glowing Sun,
// ABOUTME: procedural planet surfaces, Saturn's shadowed rings, atmospheres, glass domes, particles and comet tails.
import { getWebGL2 } from './ai-zemi-gl2';
import type { MeshBuilder } from './ai-zemi-mesh';
import type { Mat4, Vec3 } from './ai-zemi-space-math';
import { createSpacePost } from './ai-zemi-space-post';

const FRAG_HEAD = `
precision highp float;
out vec4 outColor;
`;

const NOISE = `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
`;

// ---------- Planet and Sun surfaces ----------
const BODY_VS = `
in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vObj;
out vec3 vWorld;
out vec3 vNormal;
void main() {
  vObj = aPos;
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = (uModel * vec4(aPos, 0.0)).xyz;
  gl_Position = uViewProj * w;
}
`;

export const BODY_KIND = {
  sun: 0, mercury: 1, venus: 2, earth: 3, moon: 4, mars: 5, jupiter: 6, saturn: 7, uranus: 8, neptune: 9, comet: 10,
} as const;
export type BodyKind = keyof typeof BODY_KIND;

const BODY_FS = FRAG_HEAD + NOISE + `
in vec3 vObj;
in vec3 vWorld;
in vec3 vNormal;
uniform float uKind;
uniform vec3 uSunDir;
uniform vec3 uEye;
uniform float uTime;
uniform vec3 uCenter;
uniform float uRadius;
uniform vec3 uRingN;
uniform vec2 uRing;

float craters(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float s = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      for (int z = -1; z <= 1; z++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = vec3(hash3(i + g), hash3(i + g + 13.1), hash3(i + g + 27.7));
        float r = 0.15 + 0.3 * hash3(i + g + 5.3);
        float d = length(g + o - f) / r;
        s += d < 1.0 ? -0.22 * (1.0 - d * d) : 0.0;
        s += 0.2 * exp(-(d - 1.0) * (d - 1.0) * 30.0);
      }
    }
  }
  return s;
}

// Tilts the surface by a height pattern, so that crater walls catch the light and cast a dark side.
vec3 relief(vec3 N, float height, float amount) {
  vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
  vec3 a = cross(dy, N), b = cross(N, dx);
  float det = dot(dx, a);
  vec3 slope = sign(det) * (dFdx(height) * a + dFdy(height) * b);
  float calm = 1.0 - smoothstep(0.15, 0.5, fwidth(height));
  return normalize(max(abs(det), 1e-9) * N - amount * uRadius * calm * slope);
}

void main() {
  vec3 n = normalize(vObj);
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uEye - vWorld);
  float ndl = dot(N, L);
  float mu = max(dot(N, V), 0.0);
  float k = uKind;

  if (k < 0.5) {
    float gran = fbm(n * 22.0 + vec3(uTime * 0.25, uTime * 0.1, 0.0));
    float spots = smoothstep(0.69, 0.74, fbm(n * 3.2 + vec3(5.0, uTime * 0.01, 0.0)));
    vec3 base = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.95, 0.75), pow(mu, 0.55));
    float limb = 0.3 + 0.7 * pow(mu, 0.45);
    outColor = vec4(base * limb * (0.82 + 0.36 * gran) * (1.0 - 0.55 * spots) * 1.25, 1.0);
    return;
  }

  vec3 col = vec3(0.5);
  vec3 emit = vec3(0.0);
  float shine = 0.0;
  float rimAmt = 0.0;
  vec3 rimCol = vec3(0.0);
  float soft = 0.06;
  float shadow = 1.0;

  if (k < 1.5) {
    float c = craters(n * 6.0) + 0.6 * craters(n * 13.0 + 4.0);
    col = mix(vec3(0.55, 0.52, 0.48), vec3(0.36, 0.33, 0.31), fbm(n * 3.0)) * (1.0 + 0.6 * c);
    N = relief(N, c, 0.05);
  } else if (k < 2.5) {
    float sw = fbm(n * 2.5 + vec3(fbm(n * 3.0 + uTime * 0.01)) * 1.5);
    col = mix(vec3(0.86, 0.72, 0.45), vec3(0.98, 0.92, 0.74), sw);
    rimAmt = 0.6; rimCol = vec3(1.0, 0.9, 0.6); soft = 0.2;
  } else if (k < 3.5) {
    float h = fbm(n * 1.7 + vec3(4.0, 1.0, 2.0));
    float land = smoothstep(0.5, 0.53, h);
    float lat = abs(n.y);
    float ice = smoothstep(0.8, 0.86, lat + (h - 0.5) * 0.4);
    vec3 ocean = mix(vec3(0.01, 0.06, 0.2), vec3(0.04, 0.22, 0.42), smoothstep(0.3, 0.5, h));
    float dry = fbm(n * 5.0 + 7.0) + (1.0 - lat) * 0.25 - 0.12;
    vec3 ground = mix(vec3(0.13, 0.34, 0.1), vec3(0.6, 0.48, 0.27), smoothstep(0.45, 0.68, dry));
    col = mix(ocean, ground, land);
    col = mix(col, vec3(0.92, 0.95, 1.0), ice);
    float clouds = smoothstep(0.52, 0.78, fbm(n * 3.0 + vec3(uTime * 0.012, 0.0, uTime * 0.006)));
    vec3 H = normalize(L + V);
    shine = pow(max(dot(N, H), 0.0), 70.0) * (1.0 - land) * (1.0 - ice) * (1.0 - clouds) * 0.9;
    float night = 1.0 - smoothstep(-0.12, 0.06, ndl);
    float city = smoothstep(0.66, 0.82, vnoise(n * 46.0)) * smoothstep(0.45, 0.7, fbm(n * 7.0 + 11.0));
    emit = vec3(1.0, 0.72, 0.32) * city * land * (1.0 - ice) * night * (1.0 - clouds) * 1.6;
    col = mix(col, vec3(0.95), clouds * 0.85);
    rimAmt = 1.0; rimCol = vec3(0.3, 0.6, 1.0);
  } else if (k < 4.5) {
    float maria = smoothstep(0.47, 0.6, fbm(n * 1.6 + 20.0));
    float c = craters(n * 5.0) + 0.5 * craters(n * 12.0 + 9.0);
    col = mix(vec3(0.8, 0.79, 0.76), vec3(0.42, 0.42, 0.44), maria * 0.85) * (1.0 + 0.6 * c);
    N = relief(N, c, 0.05);
    soft = 0.02;
  } else if (k < 5.5) {
    float h = fbm(n * 2.4 + 2.0);
    col = mix(vec3(0.78, 0.36, 0.16), vec3(0.45, 0.2, 0.1), smoothstep(0.45, 0.65, h));
    col *= 1.0 + 0.5 * craters(n * 7.0);
    col = mix(col, vec3(0.95, 0.93, 0.9), smoothstep(0.86, 0.9, abs(n.y) + (h - 0.5) * 0.2));
    rimAmt = 0.25; rimCol = vec3(0.9, 0.55, 0.4);
  } else if (k < 6.5) {
    float lat = n.y;
    float warp = fbm(n * vec3(2.0, 6.0, 2.0) + vec3(uTime * 0.02, 0.0, 0.0));
    float bands = sin(lat * 19.0 + warp * 3.2);
    float fine = sin(lat * 47.0 + warp * 6.0);
    col = mix(vec3(0.93, 0.87, 0.75), vec3(0.66, 0.46, 0.3), smoothstep(-0.2, 0.7, bands));
    col *= 0.92 + 0.08 * fine;
    float lon = atan(n.z, n.x);
    float la = asin(clamp(lat, -1.0, 1.0));
    vec2 q = vec2((lon - 0.6) / 0.32, (la + 0.38) / 0.12);
    float spot = 1.0 - smoothstep(0.7, 1.0, length(q));
    float swirl = 0.5 + 0.5 * sin(length(q) * 9.0 - atan(q.y, q.x) * 2.0);
    col = mix(col, mix(vec3(0.78, 0.33, 0.2), vec3(0.88, 0.52, 0.36), swirl), spot);
    soft = 0.15;
  } else if (k < 7.5) {
    float warp = fbm(n * vec3(2.0, 5.0, 2.0));
    float bands = sin(n.y * 16.0 + warp * 2.0);
    col = mix(vec3(0.93, 0.85, 0.63), vec3(0.78, 0.66, 0.45), smoothstep(-0.4, 0.8, bands));
    float denom = dot(L, uRingN);
    if (abs(denom) > 0.001) {
      float t = dot(uCenter - vWorld, uRingN) / denom;
      if (t > 0.0) {
        float r = length(vWorld + L * t - uCenter);
        float band = smoothstep(uRing.x, uRing.x + 0.05 * uRadius, r) * (1.0 - smoothstep(uRing.y - 0.05 * uRadius, uRing.y, r));
        shadow = 1.0 - band * 0.7;
      }
    }
    soft = 0.15;
  } else if (k < 8.5) {
    col = mix(vec3(0.55, 0.82, 0.85), vec3(0.65, 0.9, 0.92), smoothstep(-0.5, 0.5, sin(n.y * 9.0 + fbm(n * 3.0))));
    rimAmt = 0.4; rimCol = vec3(0.6, 0.9, 1.0); soft = 0.2;
  } else if (k < 9.5) {
    float warp = fbm(n * vec3(2.0, 6.0, 2.0) + vec3(uTime * 0.03, 0.0, 0.0));
    col = mix(vec3(0.16, 0.3, 0.78), vec3(0.3, 0.5, 0.95), smoothstep(-0.5, 0.6, sin(n.y * 12.0 + warp * 3.0)));
    col = mix(col, vec3(0.9, 0.95, 1.0), smoothstep(0.82, 0.9, fbm(n * vec3(6.0, 20.0, 6.0) + 3.0)) * 0.6);
    rimAmt = 0.45; rimCol = vec3(0.4, 0.6, 1.0); soft = 0.2;
  } else {
    col = vec3(0.3, 0.28, 0.27) * (0.8 + 0.4 * fbm(n * 6.0));
  }

  // Relief must not light the night side: that edge is what the Moon lesson is about.
  ndl = mix(ndl, dot(N, L), smoothstep(0.0, 0.12, ndl));
  float light = smoothstep(-soft, soft, ndl) * max(ndl + soft, 0.0) / (1.0 + soft);
  vec3 lit = col * (light * shadow * 1.05 + 0.012) + vec3(shine) * shadow + emit;
  float rim = pow(1.0 - mu, 3.0) * rimAmt;
  lit += rimCol * rim * smoothstep(-0.3, 0.45, ndl) * 0.9;
  outColor = vec4(lit, 1.0);
}
`;

// Back faces of a slightly bigger shell glow just outside the limb, brighter on the day side.
const ATMO_FS = FRAG_HEAD + `
in vec3 vObj;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uSunDir;
uniform vec3 uEye;
uniform vec3 uColor;
uniform float uLimb;
uniform float uStrength;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  float edge = -dot(N, V);
  float k = smoothstep(0.0, uLimb, edge);
  float lit = smoothstep(-0.35, 0.4, dot(N, normalize(uSunDir)));
  outColor = vec4(uColor * k * k * lit * uStrength, 1.0);
}
`;

// Front faces of a glass dome: clear in the middle, bright at the edges, with one highlight.
const GLASS_FS = FRAG_HEAD + `
in vec3 vObj;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uSunDir;
uniform vec3 uEye;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  float f = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  float spec = pow(max(dot(reflect(-normalize(uSunDir), N), V), 0.0), 40.0);
  outColor = vec4(vec3(0.55, 0.8, 1.0) * (0.05 + f * 0.55) + vec3(spec * 0.8), 1.0);
}
`;

// ---------- Saturn's rings ----------
const RING_VS = `
in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vWorld;
out float vR;
void main() {
  vR = length(aPos.xz);
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  gl_Position = uViewProj * w;
}
`;

const RING_FS = FRAG_HEAD + NOISE + `
in vec3 vWorld;
in float vR;
uniform vec3 uSunDir;
uniform vec3 uCenter;
uniform float uRadius;
uniform vec3 uRingN;
uniform vec2 uLocal;
void main() {
  float t = (vR - uLocal.x) / (uLocal.y - uLocal.x);
  float dens = 0.45 + 0.55 * vnoise(vec3(t * 38.0, 0.5, 0.5));
  dens *= 1.0 - 0.92 * (smoothstep(0.66, 0.68, t) - smoothstep(0.72, 0.74, t));
  dens *= smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.94, 1.0, t));
  dens *= mix(0.55, 1.0, smoothstep(0.1, 0.35, t));
  vec3 col = mix(vec3(0.86, 0.79, 0.64), vec3(0.62, 0.55, 0.43), vnoise(vec3(t * 90.0, 2.0, 2.0)));
  vec3 L = normalize(uSunDir);
  vec3 oc = vWorld - uCenter;
  float b = dot(oc, L);
  float c = dot(oc, oc) - uRadius * uRadius;
  float shadow = (b < 0.0 && b * b - c > 0.0) ? 0.12 : 1.0;
  float light = 0.45 + 0.55 * abs(dot(uRingN, L));
  outColor = vec4(col * shadow * light, dens * 0.9);
}
`;

// ---------- Stars, sky and lines (directions at infinity use w = 0) ----------
const STAR_VS = `
in vec3 aPos;
in vec3 aColor;
in vec2 aSize;
uniform mat4 uMvp;
uniform float uTime;
uniform float uPx;
uniform float uBright;
uniform float uTwinkle;
out vec3 vColor;
void main() {
  vec4 p = uMvp * vec4(aPos, 0.0);
  p.z = p.w * 0.99999;
  gl_Position = p;
  float tw = 1.0 + uTwinkle * sin(uTime * (1.7 + aSize.y * 3.0) + aSize.y * 40.0);
  gl_PointSize = max(1.0, aSize.x * uPx * (0.88 + 0.12 * tw));
  vColor = aColor * uBright * tw;
}
`;

const STAR_FS = FRAG_HEAD + `
in vec3 vColor;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 4.5) + 0.25 * exp(-r2 * 1.2);
  outColor = vec4(vColor * a, 1.0);
}
`;

const SKY_VS = `
in vec3 aPos;
uniform mat4 uMvp;
out float vUp;
void main() {
  vUp = aPos.y;
  vec4 p = uMvp * vec4(aPos, 0.0);
  p.z = p.w * 0.999995;
  gl_Position = p;
}
`;

const SKY_FS = FRAG_HEAD + `
in float vUp;
uniform vec3 uHorizon;
uniform vec3 uZenith;
void main() {
  outColor = vec4(mix(uHorizon, uZenith, smoothstep(-0.02, 0.45, vUp)), 1.0);
}
`;

const LINE_VS = `
in vec3 aPos;
in float aDash;
uniform mat4 uMvp;
uniform float uW;
out float vDash;
void main() {
  vDash = aDash;
  vec4 p = uMvp * vec4(aPos, uW);
  if (uW < 0.5) p.z = p.w * 0.99998;
  gl_Position = p;
}
`;

const LINE_FS = FRAG_HEAD + `
in float vDash;
uniform vec4 uColor;
uniform float uDash;
void main() {
  if (uDash > 0.0 && fract(vDash / uDash) > 0.55) discard;
  outColor = uColor;
}
`;

// ---------- Glow sprites ----------
const GLOW_VS = `
in vec2 aCorner;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uSize;
uniform float uW;
out vec2 vUv;
void main() {
  vUv = aCorner;
  vec3 p = uCenter + (uRight * aCorner.x + uUp * aCorner.y) * uSize;
  vec4 c = uViewProj * vec4(p, uW);
  if (uW < 0.5) c.z = c.w * 0.99997;
  gl_Position = c;
}
`;

const GLOW_FS = FRAG_HEAD + `
in vec2 vUv;
uniform vec3 uColor;
uniform float uRays;
uniform float uTime;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float g = pow(1.0 - r, 2.6) * 0.9 + exp(-r * 9.0) * 0.6;
  if (uRays > 0.0) {
    float a = atan(vUv.y, vUv.x);
    float rays = pow(abs(sin(a * 6.0 + sin(a * 3.0 + uTime * 0.15) * 1.4)), 12.0);
    rays += pow(abs(sin(a * 11.0 - uTime * 0.07)), 30.0) * 0.6;
    g += rays * pow(1.0 - r, 3.0) * uRays;
  }
  outColor = vec4(uColor * g, 1.0);
}
`;

// ---------- Particles (exhaust, asteroid belt, comet dust) ----------
const POINT_VS = `
in vec3 aPos;
in vec4 aColor;
in float aSize;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uPx;
out vec4 vColor;
void main() {
  vec4 c = uViewProj * (uModel * vec4(aPos, 1.0));
  gl_Position = c;
  gl_PointSize = clamp(aSize * uPx / max(c.w, 0.05), 1.0, 96.0);
  vColor = aColor;
}
`;

const POINT_FS = FRAG_HEAD + `
in vec4 vColor;
uniform float uSoft;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  float a = mix(1.0, exp(-r2 * 3.5), uSoft);
  outColor = vec4(vColor.rgb * vColor.a * a, vColor.a * a);
}
`;

// ---------- Comet tails ----------
const RIBBON_VS = `
in vec3 aPos;
in vec2 aUv;
uniform mat4 uViewProj;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const RIBBON_FS = FRAG_HEAD + NOISE + `
in vec2 vUv;
uniform vec3 uColor;
uniform float uTime;
void main() {
  float along = pow(1.0 - vUv.x, 1.6);
  float across = 1.0 - vUv.y * vUv.y;
  float streak = 0.75 + 0.25 * vnoise(vec3(vUv.x * 6.0 - uTime * 0.6, vUv.y * 5.0, 0.0));
  outColor = vec4(uColor * along * across * streak, 1.0);
}
`;

// ---------- Meshes (rocket crew, ground, houses) ----------
const MESH_VS = `
in vec3 aPos;
in vec3 aNormal;
in vec3 aColor;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vN;
out vec3 vC;
out vec3 vW;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz;
  vN = (uModel * vec4(aNormal, 0.0)).xyz;
  vC = aColor;
  gl_Position = uViewProj * w;
}
`;

const MESH_FS = FRAG_HEAD + `
in vec3 vN;
in vec3 vC;
in vec3 vW;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbient;
uniform vec3 uEye;
uniform vec3 uRim;
void main() {
  vec3 N = normalize(vN);
  float d = max(dot(N, normalize(uLightDir)), 0.0);
  float rim = pow(1.0 - max(dot(N, normalize(uEye - vW)), 0.0), 3.0);
  vec3 H = normalize(normalize(uLightDir) + normalize(uEye - vW));
  float shine = 0.35 * pow(max(dot(N, H), 0.0), 60.0) * step(0.001, d);
  vec3 ambient = uAmbient * (0.8 + 0.35 * N.y);
  outColor = vec4(vC * (ambient + uLightColor * d) + uRim * rim + uLightColor * shine, 1.0);
}
`;

// ---------- Geometry ----------

function sphereGeometry(segs: number, rings: number): { pos: Float32Array; index: Uint16Array } {
  const pos: number[] = [];
  for (let j = 0; j <= rings; j += 1) {
    const th = (j / rings) * Math.PI;
    for (let i = 0; i <= segs; i += 1) {
      const ph = (i / segs) * Math.PI * 2;
      pos.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    }
  }
  const index: number[] = [];
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a = j * (segs + 1) + i;
      const b = a + segs + 1;
      // Counter-clockwise seen from outside.
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { pos: new Float32Array(pos), index: new Uint16Array(index) };
}

function ringGeometry(inner: number, outer: number, segs: number): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p = (r: number, a: number) => [r * Math.cos(a), 0, r * Math.sin(a)];
    out.push(...p(inner, a0), ...p(outer, a0), ...p(outer, a1), ...p(inner, a0), ...p(outer, a1), ...p(inner, a1));
  }
  return new Float32Array(out);
}

export const RING_LOCAL = { inner: 1.25, outer: 2.3 };

// ---------- Program helpers ----------

type Program = {
  prog: WebGLProgram;
  attr: Record<string, number>;
  uni: Record<string, WebGLUniformLocation | null>;
};

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('shader');
  gl.shaderSource(sh, `#version 300 es\n${src}`);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader compile failed: ${log}`);
  }
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string, attrs: string[], uniforms: string[]): Program {
  const prog = gl.createProgram();
  if (!prog) throw new Error('program');
  const v = compile(gl, gl.VERTEX_SHADER, vs);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(v);
  gl.deleteShader(f);
  const attr: Record<string, number> = {};
  for (const a of attrs) attr[a] = gl.getAttribLocation(prog, a);
  const uni: Record<string, WebGLUniformLocation | null> = {};
  for (const u of uniforms) uni[u] = gl.getUniformLocation(prog, u);
  return { prog, attr, uni };
}

export interface MeshHandle {
  buffer: WebGLBuffer;
  count: number;
}

export interface LineHandle {
  buffer: WebGLBuffer;
  count: number;
}

export interface PointHandle {
  buffer: WebGLBuffer;
  count: number;
}

export interface StarData {
  /** x, y, z direction, r, g, b, size (px at scale 1), twinkle phase */
  data: Float32Array;
  count: number;
}

export interface SpaceRenderer {
  gl: WebGL2RenderingContext;
  /** Resizes the drawing buffer to the canvas size times the pixel ratio; returns the buffer size. */
  resize: (pixelRatio: number) => { w: number; h: number };
  clear: (rgb: Vec3, rect?: [number, number, number, number]) => void;
  setCamera: (viewProj: Mat4, view: Mat4, eye: Vec3, viewportH: number, fovY: number) => void;
  drawSkyGradient: (horizon: Vec3, zenith: Vec3) => void;
  drawStars: (handle: PointHandle, skyToWorld: Mat4, time: number, bright: number, twinkle: number, px: number) => void;
  drawBody: (kind: BodyKind, model: Mat4, center: Vec3, radius: number, sunDir: Vec3, time: number,
    ring?: { normal: Vec3; inner: number; outer: number }) => void;
  drawAtmosphere: (model: Mat4, sunDir: Vec3, color: Vec3, shellScale: number, strength: number) => void;
  drawGlass: (model: Mat4, sunDir: Vec3) => void;
  drawRing: (model: Mat4, center: Vec3, radius: number, normal: Vec3, sunDir: Vec3) => void;
  drawGlow: (center: Vec3, size: number, color: Vec3, rays: number, time: number, atInfinity?: boolean) => void;
  drawLines: (handle: LineHandle, model: Mat4, color: [number, number, number, number], dash: number, atInfinity?: boolean, mode?: number) => void;
  drawPoints: (handle: PointHandle, model: Mat4, soft: number, additive: boolean) => void;
  drawRibbon: (data: Float32Array, color: Vec3, time: number) => void;
  drawMesh: (handle: MeshHandle, model: Mat4, light: { dir: Vec3; color: Vec3; ambient: Vec3; rim: Vec3 }) => void;
  uploadMesh: (mesh: MeshBuilder) => MeshHandle;
  uploadLines: (positions: number[], dash?: number[]) => LineHandle;
  uploadPoints: (data: Float32Array, dynamic?: boolean, handle?: PointHandle) => PointHandle;
  uploadStars: (stars: StarData) => PointHandle;
  /** Restricts drawing to a pixel rectangle (x, y from the bottom-left) or the whole canvas. */
  viewport: (rect?: [number, number, number, number]) => void;
  /** Puts the finished frame, with its glow, on the canvas. */
  present: () => void;
  dispose: () => void;
}

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function createSpaceRenderer(canvas: HTMLCanvasElement): SpaceRenderer | null {
  const gl = getWebGL2(canvas);
  if (!gl) return null;
  const g = gl;

  let progs: {
    body: Program; atmo: Program; glass: Program; ring: Program; star: Program; sky: Program;
    line: Program; glow: Program; point: Program; ribbon: Program; mesh: Program;
  };
  try {
    const bodyU = ['uModel', 'uViewProj', 'uKind', 'uSunDir', 'uEye', 'uTime', 'uCenter', 'uRadius', 'uRingN', 'uRing'];
    progs = {
      body: program(g, BODY_VS, BODY_FS, ['aPos'], bodyU),
      atmo: program(g, BODY_VS, ATMO_FS, ['aPos'], ['uModel', 'uViewProj', 'uSunDir', 'uEye', 'uColor', 'uLimb', 'uStrength']),
      glass: program(g, BODY_VS, GLASS_FS, ['aPos'], ['uModel', 'uViewProj', 'uSunDir', 'uEye']),
      ring: program(g, RING_VS, RING_FS, ['aPos'], ['uModel', 'uViewProj', 'uSunDir', 'uCenter', 'uRadius', 'uRingN', 'uLocal']),
      star: program(g, STAR_VS, STAR_FS, ['aPos', 'aColor', 'aSize'], ['uMvp', 'uTime', 'uPx', 'uBright', 'uTwinkle']),
      sky: program(g, SKY_VS, SKY_FS, ['aPos'], ['uMvp', 'uHorizon', 'uZenith']),
      line: program(g, LINE_VS, LINE_FS, ['aPos', 'aDash'], ['uMvp', 'uW', 'uColor', 'uDash']),
      glow: program(g, GLOW_VS, GLOW_FS, ['aCorner'], ['uViewProj', 'uCenter', 'uRight', 'uUp', 'uSize', 'uW', 'uColor', 'uRays', 'uTime']),
      point: program(g, POINT_VS, POINT_FS, ['aPos', 'aColor', 'aSize'], ['uViewProj', 'uModel', 'uPx', 'uSoft']),
      ribbon: program(g, RIBBON_VS, RIBBON_FS, ['aPos', 'aUv'], ['uViewProj', 'uColor', 'uTime']),
      mesh: program(g, MESH_VS, MESH_FS, ['aPos', 'aNormal', 'aColor'],
        ['uModel', 'uViewProj', 'uLightDir', 'uLightColor', 'uAmbient', 'uEye', 'uRim']),
    };
  } catch (err) {
    console.warn('[space-trip] WebGL shaders failed; showing the still picture instead.', err);
    return null;
  }

  const post = createSpacePost(g);
  if (!post) return null;

  const buffers: WebGLBuffer[] = [];
  const makeBuffer = (data: ArrayBufferView, target: number = g.ARRAY_BUFFER, usage: number = g.STATIC_DRAW) => {
    const b = g.createBuffer()!;
    g.bindBuffer(target, b);
    g.bufferData(target, data as unknown as ArrayBuffer, usage);
    buffers.push(b);
    return b;
  };

  const sphere = sphereGeometry(96, 64);
  const sphereBuf = makeBuffer(sphere.pos);
  const sphereIdx = makeBuffer(sphere.index, g.ELEMENT_ARRAY_BUFFER);
  const sphereLow = sphereGeometry(48, 24);
  const sphereLowBuf = makeBuffer(sphereLow.pos);
  const sphereLowIdx = makeBuffer(sphereLow.index, g.ELEMENT_ARRAY_BUFFER);
  const ringVerts = ringGeometry(RING_LOCAL.inner, RING_LOCAL.outer, 128);
  const ringBuf = makeBuffer(ringVerts);
  const quadBuf = makeBuffer(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
  const ribbonBuf = g.createBuffer()!;
  buffers.push(ribbonBuf);

  let viewProj: Mat4 = IDENTITY;
  let view: Mat4 = IDENTITY;
  let eye: Vec3 = [0, 0, 0];
  let pxPerUnit = 500;
  let fullW = 1;
  let fullH = 1;

  const enableOnly = (locs: number[]) => {
    // Attribute arrays 0..7: enable just the ones this program uses.
    for (let i = 0; i < 8; i += 1) {
      if (locs.includes(i)) g.enableVertexAttribArray(i);
      else g.disableVertexAttribArray(i);
    }
  };

  const setBlend = (mode: 'none' | 'add' | 'alpha') => {
    if (mode === 'none') {
      g.disable(g.BLEND);
      g.depthMask(true);
      return;
    }
    g.enable(g.BLEND);
    g.depthMask(false);
    if (mode === 'add') g.blendFunc(g.ONE, g.ONE);
    else g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ONE, g.ONE_MINUS_SRC_ALPHA);
  };

  const bindSphere = (p: Program, low = false) => {
    g.bindBuffer(g.ARRAY_BUFFER, low ? sphereLowBuf : sphereBuf);
    enableOnly([p.attr.aPos]);
    g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, low ? sphereLowIdx : sphereIdx);
    return low ? sphereLow.index.length : sphere.index.length;
  };

  const renderer: SpaceRenderer = {
    gl: g,
    resize(pixelRatio) {
      const w = Math.max(2, Math.floor(canvas.clientWidth * pixelRatio));
      const h = Math.max(2, Math.floor(canvas.clientHeight * pixelRatio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      fullW = w;
      fullH = h;
      post.begin(w, h);
      return { w, h };
    },
    present: () => post.present(),
    viewport(rect) {
      if (rect) {
        g.viewport(rect[0], rect[1], rect[2], rect[3]);
        g.enable(g.SCISSOR_TEST);
        g.scissor(rect[0], rect[1], rect[2], rect[3]);
      } else {
        g.viewport(0, 0, fullW, fullH);
        g.disable(g.SCISSOR_TEST);
      }
    },
    clear(rgb) {
      g.depthMask(true);
      g.clearColor(rgb[0], rgb[1], rgb[2], 1);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      g.enable(g.DEPTH_TEST);
      g.depthFunc(g.LEQUAL);
    },
    setCamera(vp, v, e, viewportH, fovY) {
      viewProj = vp;
      view = v;
      eye = e;
      pxPerUnit = viewportH / (2 * Math.tan(fovY / 2));
    },
    drawSkyGradient(horizon, zenith) {
      const p = progs.sky;
      g.useProgram(p.prog);
      setBlend('none');
      g.depthMask(false);
      g.disable(g.CULL_FACE);
      g.uniformMatrix4fv(p.uni.uMvp, false, viewProj);
      g.uniform3fv(p.uni.uHorizon, horizon);
      g.uniform3fv(p.uni.uZenith, zenith);
      const n = bindSphere(p, true);
      g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0);
      g.depthMask(true);
    },
    drawStars(handle, skyToWorld, time, bright, twinkle, px) {
      const p = progs.star;
      g.useProgram(p.prog);
      setBlend('add');
      g.disable(g.CULL_FACE);
      const mvp = mul(viewProj, skyToWorld);
      g.uniformMatrix4fv(p.uni.uMvp, false, mvp);
      g.uniform1f(p.uni.uTime, time);
      g.uniform1f(p.uni.uPx, px);
      g.uniform1f(p.uni.uBright, bright);
      g.uniform1f(p.uni.uTwinkle, twinkle);
      g.bindBuffer(g.ARRAY_BUFFER, handle.buffer);
      enableOnly([p.attr.aPos, p.attr.aColor, p.attr.aSize]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 32, 0);
      g.vertexAttribPointer(p.attr.aColor, 3, g.FLOAT, false, 32, 12);
      g.vertexAttribPointer(p.attr.aSize, 2, g.FLOAT, false, 32, 24);
      g.drawArrays(g.POINTS, 0, handle.count);
    },
    drawBody(kind, model, center, radius, sunDir, time, ring) {
      const p = progs.body;
      g.useProgram(p.prog);
      setBlend('none');
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.uniformMatrix4fv(p.uni.uModel, false, model);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform1f(p.uni.uKind, BODY_KIND[kind]);
      g.uniform3fv(p.uni.uSunDir, sunDir);
      g.uniform3fv(p.uni.uEye, eye);
      g.uniform1f(p.uni.uTime, time);
      g.uniform3fv(p.uni.uCenter, center);
      g.uniform1f(p.uni.uRadius, radius);
      g.uniform3fv(p.uni.uRingN, ring?.normal ?? [0, 1, 0]);
      g.uniform2f(p.uni.uRing, ring?.inner ?? 0, ring?.outer ?? 0);
      const n = bindSphere(p);
      g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0);
    },
    drawAtmosphere(model, sunDir, color, shellScale, strength) {
      const p = progs.atmo;
      g.useProgram(p.prog);
      setBlend('add');
      g.enable(g.CULL_FACE);
      g.cullFace(g.FRONT);
      const m = new Float32Array(model);
      for (let i = 0; i < 12; i += 1) if (i % 4 !== 3) m[i] *= shellScale;
      g.uniformMatrix4fv(p.uni.uModel, false, m);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uSunDir, sunDir);
      g.uniform3fv(p.uni.uEye, eye);
      g.uniform3fv(p.uni.uColor, color);
      g.uniform1f(p.uni.uLimb, Math.sqrt(1 - 1 / (shellScale * shellScale)));
      g.uniform1f(p.uni.uStrength, strength);
      const n = bindSphere(p, true);
      g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0);
      g.cullFace(g.BACK);
    },
    drawGlass(model, sunDir) {
      const p = progs.glass;
      g.useProgram(p.prog);
      setBlend('add');
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.uniformMatrix4fv(p.uni.uModel, false, model);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uSunDir, sunDir);
      g.uniform3fv(p.uni.uEye, eye);
      const n = bindSphere(p, true);
      g.drawElements(g.TRIANGLES, n, g.UNSIGNED_SHORT, 0);
    },
    drawRing(model, center, radius, normal, sunDir) {
      const p = progs.ring;
      g.useProgram(p.prog);
      setBlend('alpha');
      g.disable(g.CULL_FACE);
      g.uniformMatrix4fv(p.uni.uModel, false, model);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uSunDir, sunDir);
      g.uniform3fv(p.uni.uCenter, center);
      g.uniform1f(p.uni.uRadius, radius);
      g.uniform3fv(p.uni.uRingN, normal);
      g.uniform2f(p.uni.uLocal, RING_LOCAL.inner, RING_LOCAL.outer);
      g.bindBuffer(g.ARRAY_BUFFER, ringBuf);
      enableOnly([p.attr.aPos]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 0, 0);
      g.drawArrays(g.TRIANGLES, 0, ringVerts.length / 3);
    },
    drawGlow(center, size, color, rays, time, atInfinity = false) {
      const p = progs.glow;
      g.useProgram(p.prog);
      setBlend('add');
      g.disable(g.CULL_FACE);
      // Camera right and up are the first two rows of the view matrix.
      g.uniform3f(p.uni.uRight, view[0], view[4], view[8]);
      g.uniform3f(p.uni.uUp, view[1], view[5], view[9]);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uCenter, center);
      g.uniform1f(p.uni.uSize, size);
      g.uniform1f(p.uni.uW, atInfinity ? 0 : 1);
      g.uniform3fv(p.uni.uColor, color);
      g.uniform1f(p.uni.uRays, rays);
      g.uniform1f(p.uni.uTime, time);
      g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
      enableOnly([p.attr.aCorner]);
      g.vertexAttribPointer(p.attr.aCorner, 2, g.FLOAT, false, 0, 0);
      g.drawArrays(g.TRIANGLES, 0, 6);
    },
    drawLines(handle, model, color, dash, atInfinity = false, mode) {
      const p = progs.line;
      g.useProgram(p.prog);
      setBlend('alpha');
      g.uniformMatrix4fv(p.uni.uMvp, false, mul(viewProj, model));
      g.uniform1f(p.uni.uW, atInfinity ? 0 : 1);
      g.uniform4fv(p.uni.uColor, color);
      g.uniform1f(p.uni.uDash, dash);
      g.bindBuffer(g.ARRAY_BUFFER, handle.buffer);
      enableOnly([p.attr.aPos, p.attr.aDash]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 16, 0);
      g.vertexAttribPointer(p.attr.aDash, 1, g.FLOAT, false, 16, 12);
      g.drawArrays(mode ?? g.LINES, 0, handle.count);
    },
    drawPoints(handle, model, soft, additive) {
      if (!handle.count) return;
      const p = progs.point;
      g.useProgram(p.prog);
      setBlend(additive ? 'add' : 'alpha');
      if (!additive) g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniformMatrix4fv(p.uni.uModel, false, model);
      g.uniform1f(p.uni.uPx, pxPerUnit);
      g.uniform1f(p.uni.uSoft, soft);
      g.bindBuffer(g.ARRAY_BUFFER, handle.buffer);
      enableOnly([p.attr.aPos, p.attr.aColor, p.attr.aSize]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 32, 0);
      g.vertexAttribPointer(p.attr.aColor, 4, g.FLOAT, false, 32, 12);
      g.vertexAttribPointer(p.attr.aSize, 1, g.FLOAT, false, 32, 28);
      g.drawArrays(g.POINTS, 0, handle.count);
    },
    drawRibbon(data, color, time) {
      if (!data.length) return;
      const p = progs.ribbon;
      g.useProgram(p.prog);
      setBlend('add');
      g.disable(g.CULL_FACE);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uColor, color);
      g.uniform1f(p.uni.uTime, time);
      g.bindBuffer(g.ARRAY_BUFFER, ribbonBuf);
      g.bufferData(g.ARRAY_BUFFER, data, g.DYNAMIC_DRAW);
      enableOnly([p.attr.aPos, p.attr.aUv]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 20, 0);
      g.vertexAttribPointer(p.attr.aUv, 2, g.FLOAT, false, 20, 12);
      g.drawArrays(g.TRIANGLES, 0, data.length / 5);
    },
    drawMesh(handle, model, light) {
      const p = progs.mesh;
      g.useProgram(p.prog);
      setBlend('none');
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.uniformMatrix4fv(p.uni.uModel, false, model);
      g.uniformMatrix4fv(p.uni.uViewProj, false, viewProj);
      g.uniform3fv(p.uni.uLightDir, light.dir);
      g.uniform3fv(p.uni.uLightColor, light.color);
      g.uniform3fv(p.uni.uAmbient, light.ambient);
      g.uniform3fv(p.uni.uRim, light.rim);
      g.uniform3fv(p.uni.uEye, eye);
      g.bindBuffer(g.ARRAY_BUFFER, handle.buffer);
      enableOnly([p.attr.aPos, p.attr.aNormal, p.attr.aColor]);
      g.vertexAttribPointer(p.attr.aPos, 3, g.FLOAT, false, 36, 0);
      g.vertexAttribPointer(p.attr.aNormal, 3, g.FLOAT, false, 36, 12);
      g.vertexAttribPointer(p.attr.aColor, 3, g.FLOAT, false, 36, 24);
      g.drawArrays(g.TRIANGLES, 0, handle.count);
    },
    uploadMesh(mesh) {
      const count = mesh.positions.length / 3;
      const data = new Float32Array(count * 9);
      for (let i = 0; i < count; i += 1) {
        data.set(mesh.positions.slice(i * 3, i * 3 + 3), i * 9);
        data.set(mesh.normals.slice(i * 3, i * 3 + 3), i * 9 + 3);
        data.set(mesh.colors.slice(i * 3, i * 3 + 3), i * 9 + 6);
      }
      return { buffer: makeBuffer(data), count };
    },
    uploadLines(positions, dash) {
      const count = positions.length / 3;
      const data = new Float32Array(count * 4);
      for (let i = 0; i < count; i += 1) {
        data.set(positions.slice(i * 3, i * 3 + 3), i * 4);
        data[i * 4 + 3] = dash ? dash[i] : 0;
      }
      return { buffer: makeBuffer(data), count };
    },
    uploadPoints(data, dynamic = false, handle) {
      if (handle) {
        g.bindBuffer(g.ARRAY_BUFFER, handle.buffer);
        g.bufferData(g.ARRAY_BUFFER, data, g.DYNAMIC_DRAW);
        handle.count = data.length / 8;
        return handle;
      }
      return { buffer: makeBuffer(data, g.ARRAY_BUFFER, dynamic ? g.DYNAMIC_DRAW : g.STATIC_DRAW), count: data.length / 8 };
    },
    uploadStars(stars) {
      return { buffer: makeBuffer(stars.data), count: stars.count };
    },
    dispose() {
      if (g.isContextLost()) return;
      post.dispose();
      for (const b of buffers) g.deleteBuffer(b);
      for (const p of Object.values(progs)) g.deleteProgram(p.prog);
    },
  };
  return renderer;
}

function mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1]
        + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}
