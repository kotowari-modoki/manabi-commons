// ABOUTME: Maps touch, pen, mouse and keyboard input to the AI-Zemi island camera.
// ABOUTME: Treats a whole multi-pointer gesture as one interaction so lifting a finger cannot select an island.

import { homeView, moveView, zoomLimits, zoomView } from './ai-zemi-islands';

interface Point { x: number; y: number }

export function bindMapControls(
  canvas: HTMLCanvasElement,
  onView: (view: typeof homeView) => void,
  onTap: (u: number, v: number) => void,
  onPause: () => void,
  signal: AbortSignal,
) {
  const container = canvas.closest('[data-az-map-webgl], [data-az-imap-webgl]') ?? canvas.parentElement;
  const readout = container?.querySelector<HTMLElement>('[data-az-zoom]');
  const minus = container?.querySelector<HTMLButtonElement>('[data-map-action="-"]');
  const plus = container?.querySelector<HTMLButtonElement>('[data-map-action="+"]');
  let view = homeView;
  function syncZoom() {
    const text = Math.round(view.zoom * 100) + '%';
    if (readout && readout.textContent !== text) readout.textContent = text;
    if (minus) minus.disabled = view.zoom <= zoomLimits.min;
    if (plus) plus.disabled = view.zoom >= zoomLimits.max;
  }
  syncZoom();
  function change(next: typeof homeView) {
    const zoomChanged = next.zoom !== view.zoom;
    view = next;
    if (zoomChanged) syncZoom();
    onView(next);
  }
  function coords(x: number, y: number): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height];
  }
  const pointers = new Map<number, Point>();
  let start: Point | undefined;
  let drag: 'rotate' | 'pan' | undefined;
  let pinch: { view: typeof homeView; center: [number, number]; gap: number } | undefined;
  let tap: [number, number] | undefined;
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  function pair() {
    const [a, b] = pointers.values();
    return { center: coords((a.x + b.x) / 2, (a.y + b.y) / 2), gap: Math.max(8, distance(a, b)) };
  }
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });

  canvas.addEventListener('pointerdown', e => {
    tap = undefined;
    if (e.button !== 0) return;
    const p = point(e);
    start = pointers.size ? undefined : p;
    drag = undefined;
    pointers.set(e.pointerId, p);
    pinch = pointers.size === 2 ? { view, ...pair() } : undefined;
    canvas.setPointerCapture?.(e.pointerId);
  }, { signal });

  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = point(e);
    if (start) {
      if (distance(start, p) < 7) return;
      const vertical = Math.abs(p.y - start.y) > Math.abs(p.x - start.x);
      start = undefined;
      // A browser may send a move before cancelling a touch for native page scrolling.
      if (e.pointerType === 'touch' && vertical) return;
      drag = e.shiftKey ? 'pan' : 'rotate';
    }
    pointers.set(e.pointerId, p);
    if (pinch) {
      const { center, gap } = pair();
      change(zoomView(pinch.view, gap / pinch.gap, pinch.center, center));
    } else if (drag === 'pan') {
      change(zoomView(view, 1, coords(prev.x, prev.y), coords(p.x, p.y)));
    } else if (drag === 'rotate') {
      change(moveView(view, (prev.x - p.x) * 0.01, (p.y - prev.y) * 0.008, 1));
    }
  }, { signal });

  function end(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && start && distance(start, point(e)) < 7) {
      tap = coords(e.clientX, e.clientY);
    }
    start = drag = pinch = undefined;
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
    const next = zoomView(view, Math.exp(-delta * 0.002), coords(e.clientX, e.clientY));
    if (next.zoom === view.zoom) return;
    e.preventDefault();
    change(next);
  }, { passive: false, signal });

  const actions: Record<string, () => void> = {
    ArrowLeft: () => change(moveView(view, -0.2, 0, 1)),
    ArrowRight: () => change(moveView(view, 0.2, 0, 1)),
    ArrowDown: () => change(moveView(view, 0, -0.1, 1)),
    ArrowUp: () => change(moveView(view, 0, 0.1, 1)),
    '+': () => change(zoomView(view, 1.25)),
    '-': () => change(zoomView(view, 0.8)),
    Home: () => change(homeView),
    ' ': onPause,
    Enter: onPause,
  };
  const shifts: Record<string, [number, number]> = {
    ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowDown: [0, -0.2], ArrowUp: [0, 0.2],
  };
  canvas.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !Object.hasOwn(actions, e.key)) return;
    e.preventDefault();
    if (e.shiftKey && shifts[e.key]) change(zoomView(view, 1, [0, 0], shifts[e.key]));
    else actions[e.key]();
  }, { signal });
  container?.querySelectorAll<HTMLElement>('[data-map-action]').forEach(button => {
    button.addEventListener('click', actions[button.dataset.mapAction!], { signal });
  });

  // A gesture begun in one view must not select an island in another.
  return (next: typeof homeView) => {
    pointers.clear();
    start = drag = pinch = tap = undefined;
    change(next);
  };
}
