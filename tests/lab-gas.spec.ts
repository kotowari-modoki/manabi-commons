// ABOUTME: 気体の実験室の操作・記録・軽量版への切りかえ・動きをへらす設定・JavaScript なしの表示を確かめる E2E テストです。
// ABOUTME: 物理の数値は gas-model.test.ts、GPU の答え合わせは lab-gas-webgpu.spec.ts が受け持ちます。
import { expect, test, type Page } from '@playwright/test';

const PAGE = '/lab/gas/?engine=cpu';
const lab = (page: Page) => page.locator('[data-gas-lab]');
const read = (page: Page, name: string) => page.locator(`[data-read="${name}"]`);
const seconds = async (page: Page) => parseFloat((await page.locator('[data-measured]').textContent())!) || 0;

test('大きさだけを変えて A と B を比べられる', async ({ page }) => {
  await page.goto(PAGE);
  await expect(lab(page)).toHaveAttribute('data-backend', 'cpu');
  await expect(page.locator('[data-save="a"]')).toBeDisabled();
  await page.locator('[data-save="a"]').click();
  await page.locator('#gas-volume').fill('50');
  await expect(page.locator('[data-out="volume"]')).toHaveText('50%');
  await expect(page.locator('[data-save="b"]')).toBeDisabled();
  await page.locator('[data-save="b"]').click();
  await expect(page.locator('[data-compare-note]')).toContainText('変えたのは「大きさ」だけ');
  const ratio = await page.locator('[data-compare] tr', { hasText: '圧力' }).locator('td').last().textContent();
  expect(parseFloat(ratio!.replace('約', ''))).toBeGreaterThan(1.6);
  expect(parseFloat(ratio!.replace('約', ''))).toBeLessThan(2.4);
});

test('止める・動かす・最初にもどすが働き、キーボードでも操作できる', async ({ page }) => {
  await page.goto(PAGE);
  await expect.poll(() => seconds(page)).toBeGreaterThan(0.5);
  await page.locator('[data-play]').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('動かす');
  const stopped = await seconds(page);
  await page.waitForTimeout(900);
  expect(await seconds(page)).toBe(stopped);

  await page.locator('#gas-temperature').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-out="temperature"]')).toHaveText('350 K（77℃）');
  await expect(read(page, 'pressure')).toHaveText('–');

  await page.locator('[data-play]').click();
  await expect.poll(() => read(page, 'energy').textContent()).toBe('1.17');
  await page.locator('[data-reset]').click();
  await expect(page.locator('[data-out="temperature"]')).toHaveText('300 K（27℃）');
  await expect.poll(() => read(page, 'energy').textContent()).toBe('1.00');
});

test('レベルで問いと情報量が変わり、案内の手順を進められる', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('[data-level="junior"]')).toBeVisible();
  await expect(page.locator('[data-level="high"]')).toBeHidden();
  await expect(page.locator('[data-chart="volume"]')).toBeHidden();
  await page.getByLabel('どちらも大きくなる').check();
  for (let i = 0; i < 3; i++) await page.locator('[data-next]').click();
  await expect(page.locator('[data-level="junior"] [data-recall]')).toHaveText('どちらも大きくなる');

  await page.locator('input[value="graduate"]').check({ force: true });
  await expect(page.locator('[data-level="graduate"] [data-step="0"]')).toBeVisible();
  await expect(page.locator('#gas-count')).toBeVisible();
  await expect(page.locator('#gas-count option[value="40000"]')).toBeDisabled();
  await expect(page.locator('[data-chart="speed"] svg')).toBeVisible();
  await page.locator('#gas-distribution').selectOption('single');
  await page.locator('input[value="junior"]').check({ force: true });
  await expect(page.locator('#gas-distribution')).toHaveValue('maxwell');

  await page.locator('input[value="free"]').check({ force: true });
  await expect(page.locator('[data-guide]')).toBeHidden();
  await expect(page.locator('#gas-count')).toBeVisible();
});

test('画面の大きさや連続した操作で、条件や測定がこわれない', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(PAGE);
  await expect(lab(page)).toHaveAttribute('data-backend', 'cpu');
  for (const width of [390, 820, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  for (let i = 0; i < 30; i++) {
    await page.locator('#gas-volume').fill(String(50 + (i % 11) * 10));
    await page.locator('#gas-temperature').fill(String(150 + (i % 10) * 50));
  }
  await page.locator('#gas-volume').fill('50');
  await page.locator('#gas-temperature').fill('600');
  await expect.poll(async () => Math.round(parseFloat((await read(page, 'pressure').textContent())!))).toBe(4);
  expect(errors).toEqual([]);
});

test('GPU の準備に失敗したら、理由を示して軽量版で続ける', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => null } });
  });
  await page.goto('/lab/gas/');
  await expect(lab(page)).toHaveAttribute('data-backend', 'cpu');
  await expect(page.locator('[data-engine]')).toContainText('使える GPU が見つかりません');
  await expect.poll(() => seconds(page)).toBeGreaterThan(0);
});

test('動きをへらす設定では、止まった状態で始まり、印も出さない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(PAGE);
  await expect(page.locator('[data-play]')).toHaveText('動かす');
  await expect(page.locator('[data-marks]')).not.toBeChecked();
  await page.waitForTimeout(800);
  await expect(read(page, 'pressure')).toHaveText('–');
  await page.locator('[data-play]').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(0);
});

test('タブが見えないあいだは計算を止める', async ({ page }) => {
  await page.goto(PAGE);
  await expect.poll(() => seconds(page)).toBeGreaterThan(0);
  const setHidden = (hidden: boolean) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  const before = await seconds(page);
  await page.waitForTimeout(900);
  expect(await seconds(page)).toBe(before);
  await setHidden(false);
  await expect.poll(() => seconds(page)).toBeGreaterThan(before);
});

test.describe('JavaScript が使えないとき', () => {
  test.use({ javaScriptEnabled: false });
  test('四つのレベルの問い・図・観察例・教科書へのリンクを読める', async ({ page }) => {
    await page.goto('/lab/gas/');
    for (const level of ['junior', 'high', 'undergraduate', 'graduate']) {
      await expect(page.locator(`[data-level="${level}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-static] svg')).toBeVisible();
    await expect(page.locator('[data-play]')).toBeHidden();
    await expect(page.locator('main').getByRole('link', { name: '中学校理科で学ぶこと' })).toBeVisible();
    await page.getByText('動かせないときの観察例を見る').click();
    await expect(page.locator('main table').last()).toContainText('大きさを半分に');
  });
});
