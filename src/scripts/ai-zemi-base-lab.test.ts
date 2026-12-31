// ABOUTME: Checks that the open base lab page follows the saved base level.
// ABOUTME: Covers level changes from another tab, XP earned inside the lab, and playing the Lv.4 and Lv.5 stations to the end.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initBaseLab, type BaseLabDeps } from './ai-zemi-base-lab';
import { bootAiZemi } from './ai-zemi-boot';
import { createEmptyStore, STORAGE_KEYS } from './ai-zemi-core';

const markup = readFileSync('src/components/AiZemiBaseLab.astro', 'utf8').split('---').slice(2).join('---');

function saveXp(xp: number) {
  const store = createEmptyStore();
  store.profiles.default.points.totalEarned = xp;
  localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
}

const text = (selector: string) => document.querySelector(selector)!.textContent!;
const station = (id: string) => text(`[data-az-blab-enter="${id}"]`);
const controls = (id: string) =>
  [...document.querySelectorAll<HTMLInputElement>(`[data-az-blab-pane="${id}"] input`)];

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  document.body.innerHTML = markup;
});

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('base lab level', () => {
  it('opens and closes stations when the saved XP changes in another tab', () => {
    saveXp(240);
    bootAiZemi();
    expect(station('light')).toContain('🔒 Lv.3');
    expect(controls('light').every((el) => el.disabled)).toBe(true);

    saveXp(250);
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.storeV2 }));
    expect(text('[data-az-blab-level]')).toContain('Lv.3');
    for (const id of ['light', 'pendulum']) {
      expect(station(id)).not.toContain('🔒');
      expect(controls(id).some((el) => el.disabled)).toBe(false);
      expect(document.querySelector(`[data-az-blab-pane="${id}"] .az-blab-lock`)).toBeNull();
    }

    // Switching to a sibling's profile can lower the level again.
    saveXp(0);
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.storeV2 }));
    expect(station('light')).toContain('🔒 Lv.3');
    expect(controls('light').every((el) => el.disabled)).toBe(true);
  });

  it('opens stations when an experiment in the lab raises the level', () => {
    let level = 2;
    const deps: BaseLabDeps = {
      getLevel: () => ({ level, name: '', icon: '', totalXp: 245, theme: 'lab', placedItems: [] }),
      record: () => { level = 3; return true; },
    };
    initBaseLab(deps);
    for (const [left, right] of [['N', 'N'], ['N', 'S'], ['S', 'S']]) {
      const facing = () => text('[data-az-magnet-facing]');
      if (!facing().includes(`左のじしゃくの${left}極`)) document.querySelector<HTMLElement>('[data-az-magnet-flip="left"]')!.click();
      if (!facing().includes(`右のじしゃくの${right}極`)) document.querySelector<HTMLElement>('[data-az-magnet-flip="right"]')!.click();
      document.querySelector<HTMLInputElement>('input[name="az-magnet-predict"]')!.checked = true;
      document.querySelector<HTMLElement>('[data-az-blab-try="magnet"]')!.click();
    }
    for (let i = 0; i < 40 && level === 2; i += 1) {
      document.querySelector<HTMLElement>('[data-az-mystery-probe="N"]')!.click();
      document.querySelector<HTMLElement>('[data-az-mystery-guess="N"]')!.click();
    }
    expect(level).toBe(3);
    expect(station('pendulum')).not.toContain('🔒');
  });

  it('names what opens next and how much XP is left', () => {
    saveXp(400);
    bootAiZemi();
    expect(text('[data-az-blab-unlock-note]')).toContain('あと 50 XP');
    expect(text('[data-az-blab-unlock-note]')).toContain('「月の見え方」');
    expect(text('[data-az-blab-pane="moon"] .az-blab-lock')).toContain('天体ドームつき基地');
    expect(controls('moon').every((el) => el.disabled)).toBe(true);
  });
});

describe('Lv.4 and Lv.5 stations', () => {
  const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();
  const recorded = () => Object.keys(JSON.parse(localStorage.getItem(STORAGE_KEYS.storeV2)!).profiles.default.missions);

  it('finishes the moon model after thin, half and full shapes and the right reason', () => {
    saveXp(450);
    bootAiZemi();
    click('[data-az-blab-enter="moon"]');
    click('[data-az-blab-try="moon"]');
    expect(text('[data-az-blab-result="moon"]')).toContain('まず①の予想');
    const look = (guess: string) => {
      click(`input[name="az-moon-predict"][value="${guess}"]`);
      click('[data-az-blab-try="moon"]');
    };
    look('thin');
    expect(text('[data-az-blab-result="moon"]')).toContain('予想どおり');
    click('[data-az-moon-move="1"]');
    look('full');
    expect(text('[data-az-blab-result="moon"]')).toContain('半分くらい見える');
    click('[data-az-moon-move="1"]');
    click('[data-az-moon-move="1"]');
    expect(document.querySelector<HTMLElement>('[data-az-moon-why]')!.hidden).toBe(true);
    look('full');
    expect(document.querySelector<HTMLElement>('[data-az-moon-why]')!.hidden).toBe(false);

    click('[data-az-moon-why-answer="shadow"]');
    click('[data-az-moon-why-answer="unlit"]');
    expect(recorded()).not.toContain('sim:base-lab-moon');
    look('full');
    click('[data-az-moon-why-answer="unlit"]');
    expect(recorded()).toContain('sim:base-lab-moon');
    expect(document.querySelectorAll('[data-az-moon-table] tbody tr')).toHaveLength(3);
  });

  it('finishes the electromagnet once each condition was changed on its own', () => {
    saveXp(700);
    bootAiZemi();
    click('[data-az-blab-enter="electro"]');
    click('input[name="az-electro-predict"][value="both"]');
    const lift = () => click('[data-az-blab-try="electro"]');
    lift();
    click('input[name="az-electro-turns"][value="100"]');
    lift();
    expect(text('[data-az-blab-result="electro"]')).toContain('ふえた');
    click('input[name="az-electro-amps"][value="0.4"]');
    lift();
    expect(recorded()).not.toContain('sim:base-lab-electro');
    click('input[name="az-electro-battery"][value="reversed"]');
    lift();
    expect(text('[data-az-blab-result="electro"]')).toContain('変わらなかった');
    expect(recorded()).toContain('sim:base-lab-electro');
    expect(text('[data-az-blab-takeaway="electro"]')).toContain('極が入れかわる');
  });
});
