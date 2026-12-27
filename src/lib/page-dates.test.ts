// ABOUTME: 公開日と更新日の表示内容を決める関数のテストです。
// ABOUTME: 更新日を出す条件と、日付の書きまちがいをビルドで止めることを確かめます。
import { describe, expect, it } from 'vitest';
import { getPageDates } from './page-dates';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('getPageDates', () => {
  it('公開日がないページでは何も出さない', () => {
    expect(getPageDates({})).toEqual([]);
  });

  it('公開日だけのページでは公開日を出す', () => {
    expect(getPageDates({ published: day('2026-04-05') })).toEqual([
      { label: '公開日', iso: '2026-04-05', text: '2026年4月5日' },
    ]);
  });

  it('更新日があれば、公開日のあとに並べる', () => {
    expect(getPageDates({ published: day('2026-12-10'), updated: day('2026-12-21') })).toEqual([
      { label: '公開日', iso: '2026-12-10', text: '2026年12月10日' },
      { label: '更新日', iso: '2026-12-21', text: '2026年12月21日' },
    ]);
  });

  it('公開した日のうちに直したときは、更新日を出さない', () => {
    expect(getPageDates({ published: day('2026-12-10'), updated: day('2026-12-10') })).toHaveLength(1);
  });

  it('公開日より前の更新日は、まちがいとして止める', () => {
    expect(() => getPageDates({ published: day('2026-12-10'), updated: day('2026-12-09') })).toThrow(/updated/);
  });

  it('公開日のない更新日は、まちがいとして止める', () => {
    expect(() => getPageDates({ updated: day('2026-12-10') })).toThrow(/published/);
  });
});
