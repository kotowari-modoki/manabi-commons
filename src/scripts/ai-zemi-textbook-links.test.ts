// ABOUTME: Checks that every AI Zemi learning page links back to textbook pages on this site.
// ABOUTME: Each link must point at an existing page under src/content/docs, outside ai-zemi.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DOCS = join(process.cwd(), 'src/content/docs');
const AI_ZEMI = join(DOCS, 'ai-zemi');
const NOT_UNIT_PAGES = new Set(['index.mdx', 'parent-guide.mdx', 'records.mdx']);

function pageExists(path: string): boolean {
  const clean = path.replace(/#.*$/, '').replace(/^\/|\/$/g, '');
  return ['.md', '.mdx', '/index.md', '/index.mdx'].some((ext) => existsSync(join(DOCS, clean + ext)));
}

function textbookLinks(source: string): string[] {
  const block = source.match(/<AiZemiTextbookLinks[\s\S]*?\/>/);
  if (!block) return [];
  return [...block[0].matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1]);
}

const unitPages = readdirSync(AI_ZEMI).filter((f) => f.endsWith('.mdx') && !NOT_UNIT_PAGES.has(f));

describe('AIゼミから教科書ページへのリンク', () => {
  it.each(unitPages)('%s に教科書へ戻るリンクがあり、どれも存在するページを指す', (file) => {
    const links = textbookLinks(readFileSync(join(AI_ZEMI, file), 'utf8'));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) {
      expect(href.startsWith('/ai-zemi/'), href).toBe(false);
      expect(pageExists(href), href).toBe(true);
    }
  });
});
