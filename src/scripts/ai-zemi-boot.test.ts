// ABOUTME: Exercises shared AI-Zemi controls on a small DOM without loading individual articles.
// ABOUTME: Checks visible feedback, keyboard-compatible buttons and local settings across boots.

import { afterEach, describe, expect, it, vi } from 'vitest';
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
