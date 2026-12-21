// ABOUTME: Tests the remark plugin that turns **…** left as plain text next to Japanese punctuation into bold.
// ABOUTME: Uses hand-built mdast trees, so it needs no Markdown parser of its own.
import { describe, expect, it } from 'vitest';
import remarkCjkStrong from './remark-cjk-strong.mjs';

type Node = { type: string; value?: string; name?: string; children?: Node[] };

const text = (value: string): Node => ({ type: 'text', value });
const ruby = (base: string): Node => ({ type: 'mdxJsxTextElement', name: 'ruby', children: [text(base)] });
const para = (...children: Node[]): Node => ({ type: 'root', children: [{ type: 'paragraph', children }] });

function run(tree: Node): Node[] {
  remarkCjkStrong()(tree);
  return tree.children![0].children!;
}

describe('remarkCjkStrong', () => {
  it('bolds a term whose closing ** follows a full-width bracket and precedes a letter', () => {
    expect(run(para(text('はじめに開く葉を**子葉（しよう）**といいます。')))).toEqual([
      text('はじめに開く葉を'),
      { type: 'strong', children: [text('子葉（しよう）')] },
      text('といいます。'),
    ]);
  });

  it('bolds across ruby elements between the two markers', () => {
    expect(run(para(text('3. **'), ruby('停電'), text('ゼロで28コイン'), ruby('以内'), text('**ならクリア！')))).toEqual([
      text('3. '),
      { type: 'strong', children: [ruby('停電'), text('ゼロで28コイン'), ruby('以内')] },
      text('ならクリア！'),
    ]);
  });

  it('handles several bold parts in one paragraph', () => {
    expect(run(para(text('**関節（かんせつ）**といい、**筋肉（きんにく）**があります。')))).toEqual([
      { type: 'strong', children: [text('関節（かんせつ）')] },
      text('といい、'),
      { type: 'strong', children: [text('筋肉（きんにく）')] },
      text('があります。'),
    ]);
  });

  it('bolds inside links and list items too', () => {
    const tree: Node = { type: 'root', children: [{ type: 'list', children: [{ type: 'listItem', children: [
      { type: 'paragraph', children: [{ type: 'link', children: [text('**台風（たいふう）**の話')] }] },
    ] }] }] };
    remarkCjkStrong()(tree);
    const link = tree.children![0].children![0].children![0].children![0];
    expect(link.children).toEqual([{ type: 'strong', children: [text('台風（たいふう）')] }, text('の話')]);
  });

  it('leaves text alone when there is no closing marker, or the markers hug spaces', () => {
    expect(run(para(text('**だけで閉じない')))).toEqual([text('**だけで閉じない')]);
    expect(run(para(text('2 ** 3 と 4 ** 2')))).toEqual([text('2 ** 3 と 4 ** 2')]);
    expect(run(para(text('空の****はそのまま')))).toEqual([text('空の****はそのまま')]);
  });

  it('never touches code', () => {
    const tree: Node = { type: 'root', children: [
      { type: 'code', value: 'a**b**c' },
      { type: 'paragraph', children: [{ type: 'inlineCode', value: '**x（y）**z' }] },
    ] };
    const before = JSON.stringify(tree);
    remarkCjkStrong()(tree);
    expect(JSON.stringify(tree)).toBe(before);
  });
});
