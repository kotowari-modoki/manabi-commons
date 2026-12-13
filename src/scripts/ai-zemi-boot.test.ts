// ABOUTME: Exercises shared AI-Zemi controls on a small DOM without loading individual articles.
// ABOUTME: Checks visible feedback, keyboard-compatible buttons and local settings across boots.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyStore, recordMission, STORAGE_KEYS } from './ai-zemi-core';
import { bootAiZemi } from './ai-zemi-boot';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('detective choices', () => {
  it('distinguishes a successful find from a retry and clears the previous label', () => {
    document.body.innerHTML = `
      <section data-az-detective-case>
        <button data-az-claim-btn data-az-is-bug="false">文A</button>
        <button data-az-claim-btn data-az-is-bug="true" data-az-reason="理由">文B</button>
        <div data-az-detective-feedback hidden></div>
      </section>`;
    bootAiZemi();
    const [retry, found] = document.querySelectorAll('button');
    const feedback = document.querySelector('[data-az-detective-feedback]')!;
    retry.click();
    expect(retry.textContent).toContain('もう一度');
    expect(feedback.textContent).toContain('ほかの文');
    found.click();
    expect(retry.textContent).toBe('文A');
    expect(retry.getAttribute('aria-pressed')).toBe('false');
    expect(found.getAttribute('aria-pressed')).toBe('true');
    expect(found.textContent).toContain('正解');
    expect(found.textContent).toContain('AIのまちがい');
    expect(feedback.textContent).toMatch(/正解.*理由/);
    found.click();
    expect(found.querySelectorAll('.az-claim-label')).toHaveLength(1);
  });
});

describe('Manapiko sound', () => {
  function mount() {
    document.body.innerHTML = `
      <button data-az-manapiko-btn></button><button data-az-sound></button>
      <span data-az-labot-msg></span>`;
    bootAiZemi();
    return document.querySelectorAll('button');
  }

  it('plays a quiet short tone on tap only, remembers mute and can unmute', () => {
    const stop = vi.fn();
    const ramp = vi.fn();
    const param = { setValueAtTime: vi.fn(), linearRampToValueAtTime: ramp };
    vi.stubGlobal('AudioContext', class {
      currentTime = 0;
      createOscillator() { return { frequency: param, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop }; }
      createGain() { return { gain: param, connect: vi.fn() }; }
    });
    const [talk, toggle] = mount();
    expect(stop).not.toHaveBeenCalled();
    talk.click();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop.mock.calls[0][0]).toBeLessThan(0.4);
    expect(ramp.mock.calls[0][0]).toBeGreaterThan(0);
    expect(ramp.mock.calls[0][0]).toBeLessThanOrEqual(0.05);
    toggle.click();
    const [again, sound] = mount();
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    again.click();
    expect(stop).toHaveBeenCalledTimes(1);
    sound.click();
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    again.click();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('still talks if audio is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined);
    const [talk] = mount();
    const line = document.querySelector('[data-az-labot-msg]')!;
    const previous = line.textContent;
    talk.click();
    expect(line.textContent).not.toBe(previous);
  });
});

describe('island navigation', () => {
  it('targets each group without WebGL and marks islands with mastered units', () => {
    document.body.innerHTML = `
      <a data-az-island="day-1" href="#island-day-1"></a>
      <a data-az-island="day-4" href="#island-day-4"></a>
      <div data-az-curriculum-map></div>`;
    const store = createEmptyStore();
    store.profiles.default = recordMission(store.profiles.default, { missionId: 'day-4-step-1', stamp: 'wakatta' }).profile;
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    bootAiZemi();
    const [first, fourth] = document.querySelectorAll('a[data-az-island]');
    for (const link of [first, fourth]) {
      const target = document.querySelector(link.getAttribute('href')!);
      expect(target?.querySelector('a.az-unit-card')).toBeTruthy();
    }
    expect(first.hasAttribute('data-mastered')).toBe(false);
    expect(fourth.hasAttribute('data-mastered')).toBe(true);
  });
});

it('shows Manapiko growing after an answer and on return, without tapping to farm rewards', () => {
  document.body.innerHTML = '<button data-az-manapiko-btn></button><span data-az-growth></span>';
  bootAiZemi();
  const robot = document.querySelector('button')!;
  expect(robot.dataset.stage).toBe('1');
  document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: false } }));
  expect(robot.dataset.stage).toBe('2');
  const grown = document.querySelector('[data-az-growth]')!.textContent;
  expect(grown).toContain('ふたば');
  robot.click();
  bootAiZemi();
  expect(document.querySelector('[data-az-growth]')!.textContent).toBe(grown);
});
