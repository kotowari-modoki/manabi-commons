// ABOUTME: Draws shallow water, foam, light and small moving objects around the AI-Zemi islands.
// ABOUTME: Uses world coordinates and shader uniforms so animation never rebuilds the landscape.

import { band, createBuilder, oval, pushBox, rgb, ring, triangle } from './ai-zemi-mesh';

export const mapVertex = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  uniform mat4 uMvp;
  uniform mediump float uTime;
  uniform vec3 uBoat;
  uniform vec4 uRotor;
  uniform mediump int uPart;
  varying vec3 vColor;
  varying vec2 vSea;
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
    }
    float sun = max(0.0, dot(aNormal, normalize(vec3(-0.56, 0.86, 0.48))));
    vec3 sky = vec3(0.58, 0.61, 0.70) + 0.055 * aNormal.y;
    vColor = uPart == 4 ? vec3(1.0) : aColor * (sky + vec3(0.51, 0.49, 0.41) * sun);
    vSea = p.xz;
    gl_Position = uMvp * vec4(p, 1.0);
  }
`;

export const mapFragment = `
  precision mediump float;
  uniform mediump float uTime;
  uniform mediump int uPart;
  uniform vec3 uWater;
  uniform vec3 uCoast[5];
  varying vec3 vColor;
  varying vec2 vSea;

  vec3 water(vec2 p) {
    float t = uTime;
    float swell = sin(p.x * 3.3 + p.y * 4.2 + t);
    float ripple = sin(p.y * 13.0 + t * 1.8 + 0.7 * swell + sin(p.x * 6.0 - t));
    float d = 30.0;
    for (int i = 0; i < 5; ++i) {
      vec2 delta = (p - uCoast[i].xy) * vec2(1.0, 1.07);
      d = min(d, length(delta) - uCoast[i].z);
    }
    d += 0.045 * swell + 0.022 * ripple;
    float shallows = 1.0 - smoothstep(0.0, 0.85, d);
    vec3 deep = uWater * (0.86 + 0.09 * swell + 0.045 * ripple);
    vec3 sea = mix(deep, uWater * 1.19 + vec3(0.14, 0.18, 0.06), shallows);
    float foam = 1.0 - smoothstep(0.012, 0.056, abs(d - 0.06 - 0.04 * sin(t * 1.5 + swell)));
    float crest = ripple + 0.44 * sin(7.2 * p.x + t) + 0.23 * swell;
    float glint = smoothstep(1.34, 1.57, crest);
    return mix(sea, vec3(0.93, 1.0, 1.0), max(0.78 * foam, 0.84 * glint));
  }
  void main() {
    gl_FragColor = vec4(uPart == 0 ? water(vSea) : vColor, 1.0);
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
    oval(mesh, x, y, z, 0.7, 0.14, 0.31, rgb(0xe3f5ff));
    oval(mesh, x - 0.14, y + 0.12, z, 0.32, 0.26, 0.26, rgb(0xffffff));
    oval(mesh, x + 0.24, y + 0.1, z, 0.24, 0.2, 0.24, rgb(0xffffff));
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
