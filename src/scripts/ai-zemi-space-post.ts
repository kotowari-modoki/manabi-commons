// ABOUTME: Finishes the space picture: draws into a bright-colour image, then adds a glow around lights.
// ABOUTME: Mid tones pass through unchanged, so planet colours stay as designed; only bright spots roll off softly.

import { BLUR_FS, FULLSCREEN_VS, SHRINK_FS, linkProgram } from './ai-zemi-gl2';

const PRESENT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uImage, uGlow;
out vec4 outColor;
void main() {
  vec3 c = texture(uImage, vUv).rgb + 0.55 * texture(uGlow, vUv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.8) c *= (0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) * 2.2))) / peak;
  c += (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) / 255.0;
  outColor = vec4(c, 1.0);
}`;

export interface SpacePost { begin: (width: number, height: number) => void; present: () => void; dispose: () => void }

export function createSpacePost(gl: WebGL2RenderingContext): SpacePost | null {
  const programs = [SHRINK_FS, BLUR_FS, PRESENT_FS].map(fs => linkProgram(gl, FULLSCREEN_VS, fs));
  if (programs.some(p => !p)) return null;
  const [shrink, blur, present] = programs as WebGLProgram[];
  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const format = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  const empty = gl.createVertexArray()!;
  type Image = { frame: WebGLFramebuffer; image: WebGLTexture; w: number; h: number };
  let target: { w: number; h: number; frame: WebGLFramebuffer; buffers: WebGLRenderbuffer[]; images: Image[] } | null = null;

  const image = (w: number, h: number): Image => {
    const frame = gl.createFramebuffer()!, texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { frame, image: texture, w, h };
  };
  function free() {
    if (!target) return;
    gl.deleteFramebuffer(target.frame);
    target.buffers.forEach(b => gl.deleteRenderbuffer(b));
    target.images.forEach(i => { gl.deleteFramebuffer(i.frame); gl.deleteTexture(i.image); });
    target = null;
  }
  function pass(program: WebGLProgram, from: WebGLTexture, to: Image | null, values: Record<string, number | [number, number]>, glow?: WebGLTexture) {
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null);
    gl.viewport(0, 0, to?.w ?? target!.w, to?.h ?? target!.h);
    [from, glow].forEach((texture, unit) => {
      if (!texture) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(gl.getUniformLocation(program, unit ? 'uGlow' : 'uImage'), unit);
    });
    for (const [name, value] of Object.entries(values)) {
      const at = gl.getUniformLocation(program, name);
      if (typeof value === 'number') gl.uniform1f(at, value); else gl.uniform2f(at, ...value);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    begin(w, h) {
      if (!target || target.w !== w || target.h !== h) {
        free();
        const frame = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        const buffers = ([[format, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const).map(([kind, slot]) => {
          const b = gl.createRenderbuffer()!;
          gl.bindRenderbuffer(gl.RENDERBUFFER, b);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b);
          return b;
        });
        const small = [Math.max(1, Math.ceil(w / 4)), Math.max(1, Math.ceil(h / 4))] as const;
        target = { w, h, frame, buffers, images: [image(w, h), image(...small), image(...small)] };
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    },
    present() {
      if (!target) return;
      const [whole, a, b] = target.images;
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.frame);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, whole.frame);
      gl.blitFramebuffer(0, 0, target.w, target.h, 0, 0, target.w, target.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(empty);
      pass(shrink, whole.image, a, { uStep: [1 / target.w, 1 / target.h], uCut: 0.85 });
      for (const wide of [1, 2.2]) {
        pass(blur, a.image, b, { uStep: [wide / a.w, 0] });
        pass(blur, b.image, a, { uStep: [0, wide / a.h] });
      }
      pass(present, whole.image, null, {}, a.image);
      // Leave no texture bound that the next frame writes to.
      for (const unit of [1, 0]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
    },
    dispose() {
      free();
      gl.deleteVertexArray(empty);
      programs.forEach(p => gl.deleteProgram(p));
    },
  };
}
