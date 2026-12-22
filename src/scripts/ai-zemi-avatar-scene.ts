// ABOUTME: Shows the explorer and the companion in 3D on the home page card, and as a still 3D picture elsewhere.
// ABOUTME: They breathe, blink and wave; a tap makes them jump. Without WebGL2 the caller keeps the SVG drawing.

import { avatarLabel, type AvatarEquipped } from './ai-zemi-avatar';
import { THEME_PALETTE } from './ai-zemi-base-models';
import { LEG, SHOULDER, buildArm, buildEyes, buildKid, buildPet } from './ai-zemi-characters';
import type { ThemeId } from './ai-zemi-core';
import { flower, grassTuft } from './ai-zemi-lab-props';
import { createBuilder, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { lathe, surface, type Placement, type Prop } from './ai-zemi-shapes';
import { createGLScene, lookFor, type GLScene } from './ai-zemi-webgl';

export interface AvatarState { equipped: AvatarEquipped; petId: string | null; theme: ThemeId }

const KID_SCALE = 1.12;
const JUMP_SECONDS = 0.75;

interface Models { kid: MeshBuilder; arm: MeshBuilder; pet: MeshBuilder | null; eyes: Record<'kid' | 'pet', [MeshBuilder, MeshBuilder]> }

function buildModels({ equipped, petId }: AvatarState): Models {
  const pet = buildPet(petId), eyes = (who: string): [MeshBuilder, MeshBuilder] => [buildEyes(who), buildEyes(who, false)];
  return { kid: buildKid(equipped, { legs: true }), arm: buildArm(equipped.outfit), pet, eyes: { kid: eyes('kid'), pet: eyes(petId ?? '') } };
}

/** Where everything stands at a moment. `jumped` is the time since the last tap. */
export function avatarPose(models: Models, t: number, jumped = Infinity): Prop[] {
  const leap = (at: number) => at >= 0 && at < JUMP_SECONDS ? Math.sin(Math.PI * at / JUMP_SECONDS) : 0;
  const breath = 0.012 * Math.sin(t * 2.2);
  const turn = 0.12 + 0.13 * Math.sin(t * 0.55), x = models.pet ? -0.36 : 0;
  const wave = t % 7 > 1 && t % 7 < 3 || jumped < 1.4;
  const kid: Placement = {
    at: [x, LEG * KID_SCALE + 0.3 * leap(jumped), 0], turn,
    size: [KID_SCALE * (1 - breath), KID_SCALE * (1 + breath), KID_SCALE * (1 - breath)],
  };
  const c = Math.cos(turn), s = Math.sin(turn), [sx, sy, sz] = SHOULDER.map(v => v * KID_SCALE);
  const props: Prop[] = [
    { shape: models.kid, items: [kid] },
    { shape: models.eyes.kid[t % 4.6 > 4.44 ? 1 : 0], items: [kid] },
    { shape: models.arm, items: [{
      at: [x + c * sx + s * sz, kid.at[1] + sy * (1 + breath), -s * sx + c * sz],
      turn, size: KID_SCALE, lean: wave ? 2.45 + 0.28 * Math.sin(t * 9) : 0.42,
    }] },
  ];
  if (models.pet) {
    const hop = Math.max(leap((t % 3.2) - 2) * 0.1, leap(jumped - 0.15) * 0.3);
    const pet: Placement = { at: [0.44, hop, 0.16], turn: -0.22 + 0.15 * Math.sin(t * 0.7 + 1), size: 1.15 };
    props.push({ shape: models.pet, items: [pet] }, { shape: models.eyes.pet[(t + 1.7) % 5.2 > 5.04 ? 1 : 0], items: [pet] });
  }
  return props;
}

function ground(theme: ThemeId): MeshBuilder {
  const b = createBuilder(), pal = THEME_PALETTE[theme] ?? THEME_PALETTE.lab;
  surface(b, 'soil');
  lathe(b, [0, 0, 0], [[0, -0.34], [0.7, -0.3], [1.25, -0.16], [1.42, -0.05]], [0.62, 0.45, 0.31], 40);
  surface(b, 'grass');
  lathe(b, [0, 0, 0], [[1.42, -0.05], [1.44, -0.02], [1.39, 0], [0, 0]], pal.ground, 48);
  return b;
}

function decorate(): Prop[] {
  const at = (a: number, r: number): Vec3 => [r * Math.cos(a), 0, r * Math.sin(a)];
  return [
    { shape: grassTuft(), items: [0.4, 1.1, 2.1, 2.9, 3.7, 4.6, 5.6].map((a, i) => ({ at: at(a, 1.12 + 0.05 * (i % 3)), size: 0.8, turn: a })) },
    { shape: flower(), items: [0.75, 2.5, 3.3, 5.9].map((a, i) => ({ at: at(a, 1.2), size: 1.1, tint: [[0.95, 0.35, 0.4], [1, 0.78, 0.2], [0.62, 0.45, 0.95], [1, 0.55, 0.7]][i] as Vec3 })) },
  ];
}

/** The sun stands beside the viewer, so that faces are never in the shade. */
const portraitLook = (theme: ThemeId) => ({ ...lookFor((THEME_PALETTE[theme] ?? THEME_PALETTE.lab).bg), sun: [0.38, 0.72, 0.95] as Vec3 });

interface Card { update: (state: AvatarState) => void }
const cards = new WeakMap<HTMLElement, Card>();
const failed = new WeakSet<HTMLElement>();
const signature = (s: AvatarState) => JSON.stringify([s.equipped, s.petId, s.theme]);

function describe(canvas: HTMLCanvasElement, state: AvatarState) {
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${avatarLabel(state.equipped, state.petId)}（ドラッグまたは矢印キーで回転、スペースキーで一時停止できます）`);
}

/** Returns false when the 2D drawing should be used instead. */
export function renderAvatarScene(el: HTMLElement, state: AvatarState, fallback: () => void): boolean {
  if (failed.has(el)) return false;
  const known = cards.get(el);
  if (known) {
    known.update(state);
    return true;
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'az-avatar-canvas';
  el.replaceChildren(canvas);
  let seconds = 0, jumpedAt = -Infinity;
  const giveUp = () => {
    failed.add(el);
    cards.delete(el);
    el.classList.remove('az-avatar-stage--3d');
    fallback();
  };
  const scene: GLScene | null = createGLScene(canvas, 0, 0.14, 2.95, giveUp, {
    target: [0, 0.68, 0], pitchRange: [0.04, 0.9],
    onTap: () => { jumpedAt = seconds; },
  });
  if (!scene) {
    failed.add(el);
    return false;
  }
  el.classList.add('az-avatar-stage--3d');
  let shown = '', models: Models;
  const scenery = decorate();
  const pose = () => scene.setProps([...scenery, ...avatarPose(models, seconds, seconds - jumpedAt)]);
  const update = (next: AvatarState) => {
    if (signature(next) === shown) return;
    // Changing clothes is worth a little jump, but not the first time.
    if (shown) jumpedAt = seconds;
    shown = signature(next);
    models = buildModels(next);
    describe(canvas, next);
    pose();
    scene.setBase(ground(next.theme), portraitLook(next.theme));
    scene.renderOnce();
  };
  update(state);
  scene.startLoop(t => { seconds = t; pose(); }, false);
  cards.set(el, { update });
  return true;
}

/** Draws the pair once and leaves an ordinary picture behind, so a page with its own 3D view pays nothing for it. */
export function renderAvatarPicture(el: HTMLElement, state: AvatarState): boolean {
  const canvas = document.createElement('canvas');
  el.replaceChildren(canvas);
  const scene = createGLScene(canvas, 0, 0.1, state.petId ? 2.35 : 2.1, undefined, { target: [0, 0.68, 0] });
  if (!scene) return false;
  scene.setProps(avatarPose(buildModels(state), 0));
  scene.setBase(ground(state.theme), portraitLook(state.theme));
  scene.renderOnce();
  const picture = new Image();
  picture.alt = '';
  picture.src = canvas.toDataURL('image/png');
  scene.dispose();
  el.replaceChildren(picture);
  return true;
}
