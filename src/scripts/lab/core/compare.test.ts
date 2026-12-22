// ABOUTME: A と B の比べ方（変えた条件の数え方・倍率・伝える文）を確かめるユニットテストです。
// ABOUTME: どの世界にも共通の部分だけを、決まった値で確認します。
import { describe, expect, it } from 'vitest';
import { changedControls, describeChange, ratioText } from './compare';

const controls = [{ key: 'size', label: '大きさ', base: 100 }, { key: 'heat', label: '温度', base: 300 }];

describe('A と B の比べ方', () => {
  it('変えた条件が一つなら、その名前を伝える', () => {
    const changed = changedControls(controls, { size: 100, heat: 300 }, { size: 50, heat: 300 });
    expect(describeChange(changed)).toContain('変えたのは「大きさ」だけ');
  });
  it('二つ変えたときと、同じ条件のときは、そのことを伝える', () => {
    expect(describeChange(changedControls(controls, { size: 100, heat: 300 }, { size: 50, heat: 600 }))).toContain('2つが変わっています');
    expect(describeChange([])).toContain('同じ条件');
  });
  it('倍率は、くらべられるときだけ出す', () => {
    expect(ratioText(1, 1.98)).toBe('約1.98倍');
    expect(ratioText(2, 40)).toBe('約20倍');
    expect(ratioText(0, 5)).toBe('');
    expect(ratioText(null, 5)).toBe('');
  });
});
