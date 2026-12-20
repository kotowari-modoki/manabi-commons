// ABOUTME: Maps touch, pen, mouse and keyboard input to the AI-Zemi island camera.
// ABOUTME: Treats a whole multi-pointer gesture as one interaction so lifting a finger cannot select an island.

import { homeView, moveView } from './ai-zemi-islands';

interface Point { x: number; y: number }

export function bindMapControls(
  canvas: HTMLCanvasElement,
  onView: (view: typeof homeView) => void,
  onTap: (u: number, v: number) => void,
  onPause: () => void,
  signal: AbortSignal,
) {
  let view = homeView;
  function change(next: typeof homeView) {
    view = next;
    onView(next);
  }
  function coords(x: number, y: number): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height];
  }
  const pointers = new Map<number, Point>();
  let start: Point | undefined;
  let tap: [number, number] | undefined;
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });

  canvas.addEventListener('pointerdown', e => {
    tap = undefined;
    if (e.button !== 0) return;
    const p = point(e);
    start = pointers.size ? undefined : p;
    pointers.set(e.pointerId, p);
    canvas.setPointerCapture?.(e.pointerId);
  }, { signal });

  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = point(e);
    if (start && distance(start, p) < 7) return;
    start = undefined;
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      change(moveView(view, (prev.x - p.x) * 0.01, (p.y - prev.y) * 0.008, 1));
    } else if (pointers.size === 2) {
      const [a, b] = pointers.values();
      const other = a === p ? b : a;
      const scale = Math.max(8, distance(p, other)) / Math.max(8, distance(prev, other));
      change(moveView(view, 0, 0, scale, ...coords((p.x + other.x) / 2, (p.y + other.y) / 2)));
    }
  }, { signal });

  function end(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && start && distance(start, point(e)) < 7) {
      tap = coords(e.clientX, e.clientY);
    }
    start = undefined;
  }
  canvas.addEventListener('pointerup', end, { signal });
  canvas.addEventListener('pointercancel', end, { signal });
  canvas.addEventListener('lostpointercapture', end, { signal });
  // Scrolling on pointerup can deliver the subsequent touch click to a newly exposed unit link.
  canvas.addEventListener('click', () => {
    if (!tap) return;
    const position = tap;
    tap = undefined;
    onTap(...position);
  }, { signal });
  canvas.addEventListener('wheel', e => {
    const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16);
    const next = moveView(view, 0, 0, Math.exp(-delta * 0.002), ...coords(e.clientX, e.clientY));
    if (next.zoom === view.zoom) return;
    e.preventDefault();
    change(next);
  }, { passive: false, signal });

  const actions: Record<string, () => void> = {
    ArrowLeft: () => change(moveView(view, -0.2, 0, 1)),
    ArrowRight: () => change(moveView(view, 0.2, 0, 1)),
    ArrowDown: () => change(moveView(view, 0, -0.1, 1)),
    ArrowUp: () => change(moveView(view, 0, 0.1, 1)),
    '+': () => change(moveView(view, 0, 0, 1.25)),
    '-': () => change(moveView(view, 0, 0, 0.8)),
    Home: () => change(homeView),
    ' ': onPause,
    Enter: onPause,
  };
  canvas.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !Object.hasOwn(actions, e.key)) return;
    e.preventDefault();
    actions[e.key]();
  }, { signal });
  const container = canvas.closest('[data-az-map-webgl]') ?? canvas.parentElement;
  container?.querySelectorAll<HTMLElement>('[data-map-action]').forEach(button => {
    button.addEventListener('click', actions[button.dataset.mapAction!], { signal });
  });

  // A gesture begun in one view must not select an island in another.
  return (next: typeof homeView) => {
    pointers.clear();
    start = tap = undefined;
    change(next);
  };
}
