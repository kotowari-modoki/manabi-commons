// ABOUTME: Checks the 今日の空 pane on a small page: changing the day, the city and the hour changes what is shown.
// ABOUTME: The clock is fixed, so "today" is always 23 December 2026 in Japan.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createSkyPane } from './ai-zemi-space-sky';

const PAGE = `<div><button data-az-sky-step="-1"></button><input type="date" data-az-sky-date><button data-az-sky-step="1"></button>
<button data-az-sky-today></button><select data-az-sky-city><option value="sapporo">札幌</option><option value="tokyo" selected>東京</option><option value="naha">那覇</option></select>
<output data-az-sky-clock></output><input type="range" min="0" max="24" step="0.25" data-az-sky-time><button data-az-sky-play></button>
<div data-az-sky-sun></div><canvas data-az-sky-disc></canvas><p data-az-sky-moon></p><div data-az-sky-moon-times></div>
<span data-az-sky-length></span><div data-az-sky-graph></div><button data-az-sky-guess="higher"></button><button data-az-sky-guess="lower"></button>
<p data-az-sky-guess-result></p><div data-az-sky-seasons></div></div>`;

const plain = (t: string) => t.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1');
let root: HTMLElement, pane: ReturnType<typeof createSkyPane>, changed: Mock<() => void>, say: Mock<(text: string) => void>;
const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-az-sky-${name}]`)!;
const sunTimes = () => [...$('sun').querySelectorAll('strong')].map(e => e.textContent);
const change = (name: string, value: string, type = 'change') => {
  const el = $<HTMLInputElement>(name);
  el.value = value;
  el.dispatchEvent(new Event(type));
};

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  document.body.innerHTML = PAGE;
  root = document.body.firstElementChild as HTMLElement;
  changed = vi.fn();
  say = vi.fn();
  pane = createSkyPane(root, {
    rich: (el, text) => { el.textContent = plain(text); }, say, changed, now: () => new Date('2026-12-23T03:10:00Z'),
  });
});

describe('今日の空', () => {
  it('starts with today, now, in Tokyo', () => {
    expect($<HTMLInputElement>('date').value).toBe('2026-12-23');
    expect($('clock').textContent).toBe('12:00');
    // 国立天文台: 6:47, 11:40, 16:32, and a moon 14.1 days old.
    expect(sunTimes()).toEqual(['6:47', '11:40', '16:32']);
    expect($('moon').textContent).toContain('14.1');
  });

  it('moves a day at a time and comes back to today', () => {
    root.querySelector<HTMLElement>('[data-az-sky-step="1"]')!.click();
    expect($<HTMLInputElement>('date').value).toBe('2026-12-24');
    expect($('moon').textContent).toContain('満月');
    expect(changed).toHaveBeenCalled();
    $('today').click();
    expect($<HTMLInputElement>('date').value).toBe('2026-12-23');
  });

  it('ignores a half-typed date', () => {
    change('date', '');
    expect(pane.moment().day).toEqual({ year: 2026, month: 12, day: 23 });
    $('date').dispatchEvent(new Event('blur'));
    expect($<HTMLInputElement>('date').value).toBe('2026-12-23');
  });

  it('says なし, and cannot be pressed, on a day without a moonset', () => {
    change('date', '2026-12-18');
    const none = [...$('moon-times').querySelectorAll('button')].find(b => b.textContent!.includes('なし'))!;
    expect(none.textContent).toContain('月の入り');
    expect(none.disabled).toBe(true);
  });

  it('gives each city its own times', () => {
    const tokyo = sunTimes();
    change('city', 'naha');
    expect(pane.moment().city.id).toBe('naha');
    expect(sunTimes()).not.toEqual(tokyo);
  });

  it('puts the sun on the horizon at sunrise and in the south at its highest', () => {
    const [rise, noon] = $('sun').querySelectorAll('button');
    rise.click();
    expect(Math.abs(pane.moment().sun.alt)).toBeLessThan(0.6);
    noon.click();
    expect(pane.moment().sun.az).toBeCloseTo(180, 0);
    expect(pane.moment().sun.dir[2]).toBeGreaterThan(0.8);
    expect(pane.describe()).toContain('南の空');
  });

  it('takes the scene to the start of a season and lists the longest day as the longest', () => {
    root.querySelector<HTMLElement>('[data-az-sky-season="summer"]')!.click();
    expect(pane.moment().day).toEqual({ year: 2026, month: 6, day: 21 });
    const pressed = root.querySelector('[data-az-sky-season][aria-pressed="true"]')!;
    expect(pressed.getAttribute('data-az-sky-season')).toBe('summer');
    expect(pressed.textContent).toContain('14時間35分');
  });

  it('runs the clock to the end of the day and stops there', () => {
    $('play').click();
    expect(pane.playing()).toBe(true);
    for (let i = 0; i < 400; i += 1) pane.step(0.05);
    expect(pane.playing()).toBe(false);
    expect($('clock').textContent).toBe('24:00');
  });

  it('answers the guess about the winter sun', () => {
    root.querySelector<HTMLElement>('[data-az-sky-guess="higher"]')!.click();
    expect($('guess-result').textContent).toContain('△');
    root.querySelector<HTMLElement>('[data-az-sky-guess="lower"]')!.click();
    expect($('guess-result').textContent).toMatch(/夏至の日が約78度、冬至の日が約31度/);
  });
});
