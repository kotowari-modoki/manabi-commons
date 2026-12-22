// ABOUTME: Draws shallow water, foam, light and small moving objects around the AI-Zemi islands.
// ABOUTME: Uses world coordinates and shader uniforms so animation never rebuilds the landscape.

import { SEA_VISITOR_CLUES, SEA_VISITORS, type SeaVisitor } from './ai-zemi-core';
import { LIGHT_GLSL } from './ai-zemi-gl2';
import { band, createBuilder, oval, pushBox, rgb, ring, triangle, type Vec3 } from './ai-zemi-mesh';
import { ball } from './ai-zemi-shapes';

export const mapVertex = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec3 aColor;
  uniform mat4 uMvp;
  uniform highp float uTime;
  uniform vec3 uBoat;
  uniform vec4 uRotor;
  uniform highp vec4 uVisitor;
  uniform vec3 uStroke;
  uniform highp int uPart;
  out vec3 vColor;
  out vec3 vNormal;
  out vec3 vPos;
  void main() {
    vec3 p = aPos;
    if (uPart == 2) {
      p += uBoat;
    } else if (uPart == 3) {
      p.x += 0.28 * sin(0.55 * uTime + sign(p.x));
    } else if (uPart == 4) {
      p.x += 0.47 * sin(uTime * 0.58);
      p.z += 0.27 * cos(uTime * 0.58);
      p.y += 0.08 * sin(1.6 * uTime) + aColor.r * 0.09 * sin(6.0 * uTime);
    } else if (uPart == 5) {
      mat2 turn = mat2(uRotor.z, uRotor.w, -uRotor.w, uRotor.z);
      p.xy = uRotor.xy + turn * (p.xy - uRotor.xy);
    } else if (uPart == 6) {
      float tail = smoothstep(0.22, 0.91, -p.x);
      float limb = smoothstep(0.24, 0.66, length(p.xz)) * (1.0 - smoothstep(0.0, 0.18, p.y));
      p.yz += uStroke.xy * tail * sin(3.5 * uTime + 2.0 * p.x);
      p.y += uStroke.z * limb * sin(3.1 * uTime + 3.0 * p.x);
      p += uVisitor.xyz;
    }
    vNormal = aNormal;
    vColor = uPart == 4 ? vec3(1.0) : aColor;
    vPos = p;
    gl_Position = uMvp * vec4(p, 1.0);
  }
`;

export const mapFragment = `#version 300 es
  precision highp float;
  precision highp int;
  precision highp sampler2DShadow;
  ${LIGHT_GLSL}
  uniform highp float uTime;
  uniform highp int uPart;
  uniform vec3 uWater;
  uniform highp vec4 uVisitor;
  uniform vec3 uCoast[5];
  uniform vec3 uView;
  in vec3 vColor;
  in vec3 vNormal;
  in vec3 vPos;
  out vec4 outColor;

  vec3 water(vec2 p) {
    float t = uTime;
    float swell = sin(p.x * 3.3 + p.y * 4.2 + t);
    float ripple = sin(p.y * 13.0 + t * 1.8 + 0.7 * swell + sin(p.x * 6.0 - t));
    float d = 30.0;
    // uVisitor.w: 0 = ordinary sea, 1 = swimming past, 2 = close-up without the islands.
    if (uVisitor.w < 1.5) {
      for (int i = 0; i < 5; ++i) {
        vec2 delta = (p - uCoast[i].xy) * vec2(1.0, 1.07);
        d = min(d, length(delta) - uCoast[i].z);
      }
    }
    d += 0.045 * swell + 0.022 * ripple;
    float shallows = 1.0 - smoothstep(0.0, 0.85, d);
    vec3 deep = uWater * (0.86 + 0.09 * swell + 0.045 * ripple);
    vec3 sea = mix(deep, uWater * 1.19 + vec3(0.14, 0.18, 0.06), shallows);
    float foam = 1.0 - smoothstep(0.012, 0.056, abs(d - 0.06 - 0.04 * sin(t * 1.5 + swell)));
    float crest = ripple + 0.44 * sin(7.2 * p.x + t) + 0.23 * swell;
    float glint = smoothstep(1.34, 1.57, crest);
    if (uVisitor.w > 0.0) {
      vec2 delta = (p - uVisitor.xz) * vec2(0.76, 1.19);
      float r = length(delta) + 0.024 * ripple;
      float wake = 1.0 - smoothstep(0.005, 0.04, abs(r - 0.59 - 0.055 * sin(3.0 * t)));
      sea *= 1.0 - 0.34 * (1.0 - smoothstep(0.24, 0.55, r));
      foam = max(foam, wake * smoothstep(0.08, 0.32, abs(delta.y)) * (0.8 + 0.2 * swell));
    }
    return mix(sea, vec3(0.93, 1.0, 1.0), max(0.78 * foam, 0.84 * glint));
  }
  void main() {
    vec3 sun = normalize(uSun), n = normalize(vNormal), color = vColor;
    float shine = 0.0;
    if (uPart == 0) {
      vec2 q = vPos.xz * 2.6;
      float e = 0.2, t = uTime * 0.45;
      #define WAVE(at) (noise((at) + vec2(t, 0.6 * t)) + 0.5 * noise((at) * 2.3 - vec2(0.9 * t, t)))
      n = normalize(vec3(WAVE(q - vec2(e, 0)) - WAVE(q + vec2(e, 0)), 2.6, WAVE(q - vec2(0, e)) - WAVE(q + vec2(0, e))));
      color = water(vPos.xz);
      shine = 1.0;
    } else {
      if (dot(n, uView) < 0.0) n = -n;
      if (uPart == 1 && n.y > 0.8) color *= 0.93 + 0.14 * noise(vPos.xz * 17.0);
    }
    float facing = max(dot(n, sun), 0.0), lit = sunlight(vPos, n);
    vec3 base = toLinear(color);
    vec3 light = uSunColor * facing * lit + skyLight(n) * uAmbient;
    vec3 result = base * light;
    if (shine > 0.0) {
      float fresnel = 0.03 + 0.5 * pow(1.0 - max(dot(n, uView), 0.0), 4.0);
      result = mix(result, skyLight(reflect(-uView, n)), fresnel);
      result += uSunColor * lit * 1.6 * pow(max(dot(n, normalize(sun + uView)), 0.0), 420.0);
    } else {
      result += uSunColor * 0.1 * pow(1.0 - max(dot(n, uView), 0.0), 3.0) * lit;
    }
    outColor = vec4(finish(result), 1.0);
  }
`;

export function ocean() {
  const mesh = createBuilder();
  const white = rgb(0xffffff);
  triangle(mesh, [-36, 0, -36], [-36, 0, 36], [36, 0, 36], white);
  triangle(mesh, [-36, 0, -36], [36, 0, 36], [36, 0, -36], white);
  return mesh;
}

export function sailboat(unlocked: boolean) {
  const mesh = createBuilder();
  const hull = ring(0, 0.1, 0, 0.39, 0.17);
  band(mesh, ring(0, -0.1, 0, 0.24, 0.13), hull, rgb(0x9d4325));
  band(mesh, hull, ring(0, 0.11, 0, 0, 0), rgb(0xffc465));
  pushBox(mesh, 0, 0.44, 0, 0.036, 0.73, 0.04, rgb(0x4d3240));
  triangle(mesh, [-0.31, 0.2, 0], [-0.02, 0.2, 0], [-0.02, 0.73, 0], rgb(0xfff7df));
  triangle(mesh, [0.03, 0.2, 0], [0.33, 0.2, 0], [0.03, 0.64, 0], rgb(unlocked ? 0xffc522 : 0xf8feff));
  if (unlocked) triangle(mesh, [0, 0.81, 0], [0.22, 0.76, 0], [0, 0.66, 0], rgb(0xff3b33));
  return mesh;
}

export function clouds() {
  const mesh = createBuilder();
  for (const [x, y, z] of [[-3.78, 1.54, -2.15], [3.77, 1.9, -1.68]]) {
    ball(mesh, x, y, z, 0.7, 0.14, 0.31, rgb(0xe3f5ff));
    ball(mesh, x - 0.14, y + 0.12, z, 0.32, 0.26, 0.26, rgb(0xffffff));
    ball(mesh, x + 0.24, y + 0.1, z, 0.24, 0.2, 0.24, rgb(0xffffff));
  }
  return mesh;
}

export function gulls() {
  const mesh = createBuilder();
  for (const [x, y, z] of [[-0.39, 1.16, -0.7], [0.05, 1.02, -0.48], [0.45, 1.29, -0.8]]) {
    for (const d of [-1, 1]) {
      // Red is the wingtip's travel, read by the vertex shader.
      triangle(mesh, [x, y, z - 0.045], [x + 0.22 * d, y + 0.08, z], [x, y, z + 0.06], [0, 0, 0]);
      mesh.colors[mesh.colors.length - 6] = 1;
    }
  }
  return mesh;
}

export const visitorClues = SEA_VISITOR_CLUES;

// A visit comes on 5% of map loads. Creatures not met yet come first, so the 図鑑 can be completed.
export function chooseSeaVisitor(roll: number, met: readonly string[] = []): SeaVisitor | null {
  const chance = 0.05;
  if (!(roll >= 0 && roll < chance)) return null;
  const unmet = SEA_VISITORS.filter(name => !met.includes(name));
  const pool = unmet.length > 0 ? unmet : SEA_VISITORS;
  return pool[Math.floor(roll / chance * pool.length)];
}

// Use visible map time so a visit never elapses while the learner is elsewhere.
export function visitorPosition(seconds: number, observing = false): Vec3 | null {
  if (seconds < 1) return null;
  if (observing) return [0, 0.12, 0];
  if (seconds >= 17) return null;
  const progress = (seconds - 1) / 16;
  const dive = Math.max(0, 1 - Math.min(seconds - 1, 17 - seconds) / 2);
  return [
    1.25 + 2.4 * progress,
    0.12 + 0.04 * Math.sin(seconds * 2.6) - 1.28 * dive * dive,
    4.24 - 0.1 * Math.sin(Math.PI * progress),
  ];
}

// Up-and-down fluke beats, side-to-side tail beats and paddling limbs, respectively.
export function visitorStroke(name: SeaVisitor): Vec3 {
  if (name === 'イルカ' || name === 'クジラ') return [0.14, 0, 0];
  if (name === 'ジンベイザメ') return [0, 0.16, 0];
  return [0, 0, name === 'ウミガメ' ? 0.14 : 0.075];
}

export function seaVisitorMesh(name: SeaVisitor) {
  const mesh = createBuilder();
  const sides = [-1, 1];
  const ink = 0x16233b, cream = 0xfff2d6;
  function blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number) {
    oval(mesh, x, y, z, rx, ry, rz, rgb(color));
  }
  function eye(x: number, y: number, z: number, r = 0.055) {
    blob(x, y, z, r, r * 1.12, r, ink);
    blob(x - 0.23 * r, y + 0.72 * r, z + 0.61 * r, r * 0.34, r * 0.34, r * 0.34, 0xffffff);
  }
  function fin(base: Vec3, tip: Vec3, end: Vec3, color: number) {
    const ridge: Vec3 = [(base[0] + tip[0] + end[0]) / 3, base[1] + 0.065, (base[2] + tip[2] + end[2]) / 3];
    // Keep the lit face up when mirroring a fin across the body.
    const up = (tip[2] - base[2]) * (end[0] - base[0]) - (tip[0] - base[0]) * (end[2] - base[2]);
    const rim = up > 0 ? [base, tip, end] : [end, tip, base];
    rim.forEach((p, i) => triangle(mesh, p, rim[(i + 1) % 3], ridge, rgb(color)));
  }

  if (name === 'ラッコ' || name === 'アザラシ') {
    const otter = name === 'ラッコ';
    const fur = otter ? 0x87452d : 0xe1edf6;
    const paws = otter ? 0x552e29 : 0x9db6cf;
    blob(-0.12, 0, 0, 0.54, 0.25, 0.30, fur);
    blob(0.25, 0.23, 0, 0.35, 0.33, 0.32, otter ? 0xca8050 : 0xfffcf2);
    for (const d of sides) {
      blob(-0.64, 0.06, d * 0.10, 0.16, 0.08, 0.095, paws);
      if (otter) {
        blob(0.25 + d * 0.28, 0.37, -0.09, 0.105, 0.105, 0.085, paws);
        blob(-0.17, 0.22, d * 0.15, 0.13, 0.095, 0.10, paws);
      } else {
        blob(-0.05, 0.01, d * 0.33, 0.19, 0.08, 0.15, paws);
        for (let i = 0; i < 3; i++) blob(-0.45 + i * 0.11, 0.18, d * 0.07, 0.045, 0.055, 0.04, 0x849bb5);
      }
      eye(0.25 + d * 0.157, 0.44, 0.18);
      blob(0.25 + d * 0.067, 0.32, 0.295, 0.108, 0.093, 0.08, cream);
    }
    blob(0.25, 0.395, 0.335, 0.062, 0.045, 0.043, ink);
    if (otter) {
      // The otter holds a scallop on its belly.
      for (let i = -2; i <= 2; i++) {
        blob(-0.245 + i * 0.05, 0.31, 0, 0.043, 0.068, 0.14 - Math.abs(i) * 0.026, 0xffd383);
      }
    }
  } else if (name === 'ウミガメ') {
    const green = 0x9fe65f;
    for (const d of sides) {
      fin([0.05, 0, d * 0.17], [-0.12, 0.04, d * 0.68], [0.42, 0, d * 0.21], green);
      fin([-0.43, 0, d * 0.13], [-0.64, 0, d * 0.44], [-0.12, 0, d * 0.2], green);
    }
    blob(0.49, 0.09, 0, 0.23, 0.185, 0.195, green);
    for (const d of sides) eye(0.57, 0.175, d * 0.135, 0.044);
    blob(-0.06, 0.05, 0, 0.54, 0.115, 0.445, 0xffdb73);
    blob(-0.06, 0.09, 0, 0.49, 0.25, 0.41, 0x31704a);
    for (const [x, , z] of ring(-0.06, 0, 0, 0.295, 0.235, 6)) {
      blob(x, 0.245, z, 0.138, 0.066, 0.112, 0x70be47);
    }
    blob(-0.06, 0.323, 0, 0.188, 0.065, 0.155, 0x99d947);
  } else if (name === 'タコ' || name === 'イカ') {
    const squid = name === 'イカ';
    const skin = squid ? 0xfff1e0 : 0xff634a;
    const arms = squid ? 10 : 8;
    for (let i = 0; i < arms; i++) {
      const angle = 2 * Math.PI * i / arms;
      const reach = squid && (i === 1 || i === 4) ? 0.73 : 0.53;
      const joint = (r: number, y: number, width: number) =>
        ring(r * Math.cos(angle + r * 0.5), y, r * Math.sin(angle + r * 0.5), width, width, 6);
      const bend = joint(0.36, -0.025, 0.091);
      band(mesh, joint(0.15, 0.12, 0.113), bend, rgb(skin));
      band(mesh, bend, joint(reach, 0.09, 0), rgb(squid ? 0xffb4a6 : 0xff8c72));
    }
    if (squid) {
      band(mesh, ring(0, 0.08, 0, 0.29, 0.24), ring(0, 0.77, -0.13, 0, 0), rgb(skin));
      for (const d of sides) {
        triangle(mesh, [0, 0.77, -0.13], [d * 0.41, 0.34, -0.13], [0, 0.35, 0], rgb(0xff928c));
      }
    } else {
      blob(0, 0.31, 0, 0.39, 0.39, 0.37, skin);
      blob(0, 0.3, 0.36, 0.114, 0.103, 0.099, 0xffb497);
      blob(0, 0.335, 0.434, 0.065, 0.057, 0.045, 0x912951);
    }
    blob(0, 0.115, 0, 0.30, 0.16, 0.27, skin);
    for (const d of sides) {
      const y = squid ? 0.23 : 0.467, z = squid ? 0.16 : 0.25;
      blob(d * 0.15, y, z, 0.101, 0.12, 0.103, 0xffffff);
      eye(d * 0.15, y + 0.04, z + 0.075, 0.061);
    }
  } else {
    const shark = name === 'ジンベイザメ', whale = name === 'クジラ';
    const skin = shark ? 0x37678c : whale ? 0x384ca4 : 0x629ee3;
    const size = whale ? 0.43 : shark ? 0.29 : 0.255;
    const width = shark ? 0.40 : size;
    blob(0.18, 0.085, 0, 0.62, size, width, skin);
    blob(0.29, -0.022, 0, 0.53, size * 0.68, width, 0xdcf4ff);
    blob(-0.38, 0.06, 0, 0.445, size * 0.62, width * 0.59, skin);
    for (const d of sides) {
      eye(0.52, 0.17, d * width * 0.79, 0.055);
      fin([0.31, 0.07, d * 0.16], [-0.14, 0, d * (width + 0.29)], [-0.05, 0.03, d * 0.19], skin);
      if (shark) {
        triangle(mesh, [-0.6, 0.06, 0], [-0.99, 0.11 + d * 0.37, 0], [-0.83, 0.06, 0], rgb(skin));
      } else {
        fin([-0.56, 0.09, 0], [-1.01, 0.23, d * 0.39], [-0.88, 0.12, 0], skin);
      }
    }
    if (whale) {
      const spray = rgb(0xc4ffff);
      const jet = ring(0.22, 0.49, 0, 0.048, 0.048, 6);
      for (const d of sides) {
        const arc = ring(0.22 + d * 0.09, 0.74, 0, 0.066, 0.057, 6);
        band(mesh, jet, arc, spray);
        band(mesh, arc, ring(0.22 + d * 0.26, 0.81, 0, 0, 0, 6), spray);
        blob(0.22 + d * 0.3, 0.69, 0, 0.044, 0.067, 0.05, 0xe0ffff);
      }
    } else {
      triangle(mesh, [-0.28, 0.2, 0], [0.13, 0.24, 0], [-0.20, 0.56, 0], rgb(skin));
      if (shark) {
        blob(0.665, 0.073, 0, 0.157, 0.095, 0.317, skin);
        blob(0.71, 0.03, 0, 0.124, 0.042, 0.289, cream);
        for (const d of sides) {
          for (let i = -2; i <= 2; i++) {
            const x = 0.16 + i * 0.182;
            blob(x, 0.343 - i * i * 0.013, d * 0.13, 0.04, 0.028, 0.034, cream);
            blob(x, 0.242 - i * i * 0.012, d * (0.31 - i * i * 0.018), 0.041, 0.032, 0.035, cream);
          }
        }
      } else {
        blob(0.81, 0.095, 0, 0.25, 0.075, 0.098, skin);
      }
    }
  }
  return mesh;
}
