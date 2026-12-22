// ABOUTME: Lab の四つの世界の操作・記録・軽量版への切りかえ・動きをへらす設定・JavaScript なしの表示を確かめる E2E テストです。
// ABOUTME: 物理や生き物の数値は各世界の model.test.ts、GPU の答え合わせは lab-webgpu.spec.ts が受け持ちます。
import { expect, test, type Page } from '@playwright/test';

const PAGE = '/lab/gas/?engine=cpu';
const lab = (page: Page) => page.locator('[data-lab]');
const read = (page: Page, name: string) => page.locator(`.lab-readings [data-read="${name}"]`);
const seconds = async (page: Page) => parseFloat((await page.locator('[data-span]').textContent())!) || 0;

/** ページを開き、始まりの画面から実験に進んで、すべての操作を出す */
async function start(page: Page, url = PAGE): Promise<void> {
  await page.goto(url);
  await expect(lab(page)).toHaveAttribute('data-backend', /cpu|webgpu/);
  await page.locator('[data-start]').click();
  const more = page.locator('[data-more]');
  if (await more.getAttribute('aria-expanded') === 'false') await more.click();
}

test('始まりの画面では主役と問いだけを見せ、押すと実験が始まる', async ({ page }) => {
  await page.goto('/lab/orbit/?engine=cpu');
  await expect(lab(page)).toHaveAttribute('data-backend', 'cpu');
  await expect(page.locator('[data-opening-question]')).toBeVisible();
  await expect(page.locator('[data-play]')).toBeHidden();
  await expect(page.locator('.lab-controls')).toBeHidden();
  const before = await page.locator('[data-span]').textContent();
  await page.waitForTimeout(700);
  expect(await page.locator('[data-span]').textContent(), '始まりの画面では時間を進めない').toBe(before);
  await page.locator('[data-start]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-opening-question]')).toBeHidden();
  await expect(page.locator('[data-play]')).toBeFocused();
  // はじめは大事な操作を一つだけ出し、ほかは押すと開く。
  await expect(page.locator('#lab-speed')).toBeVisible();
  await expect(page.locator('#lab-sun')).toBeHidden();
  await page.locator('[data-more]').click();
  await expect(page.locator('#lab-sun')).toBeVisible();
});

for (const [id, place, name] of [['orbit', 'mars', '火星'], ['gas', 'marked', 'しるしの粒'], ['wave', 'probe', '観測点'], ['life', 'fox', 'キツネ']]) {
  test(`${id}：名前の札を押すと寄って説明が出て、全体にもどれる`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page, `/lab/${id}/?engine=cpu`);
    const label = page.locator(`[data-place="${place}"]`);
    await expect(label).toBeVisible();
    await label.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-place-name]')).toHaveText(name);
    await expect(page.locator('[data-leave]')).toBeFocused();
    await expect(label).toBeHidden();
    await page.locator('[data-leave]').click();
    await expect(page.locator('[data-place-card]')).toBeHidden();
    await expect(label).toBeVisible();
  });
}

test('大きさだけを変えて A と B を比べられる', async ({ page }) => {
  await start(page);
  await expect(page.locator('[data-save="a"]')).toBeDisabled();
  await page.locator('[data-save="a"]').click();
  await page.locator('#lab-volume').fill('50');
  await expect(page.locator('[data-out="volume"]')).toHaveText('50%');
  await expect(page.locator('[data-save="b"]')).toBeDisabled();
  await page.locator('[data-save="b"]').click();
  await expect(page.locator('[data-compare-note]')).toContainText('変えたのは「入れ物の大きさ」だけ');
  const ratio = await page.locator('[data-compare] tr', { hasText: '圧力' }).locator('td').last().textContent();
  expect(parseFloat(ratio!.replace('約', ''))).toBeGreaterThan(1.6);
  expect(parseFloat(ratio!.replace('約', ''))).toBeLessThan(2.4);
});

test('止める・動かす・最初にもどすが働き、キーボードでも操作できる', async ({ page }) => {
  await start(page);
  await expect.poll(() => seconds(page)).toBeGreaterThan(0.5);
  await page.locator('[data-play]').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('動かす');
  const stopped = await seconds(page);
  await page.waitForTimeout(900);
  expect(await seconds(page)).toBe(stopped);

  await page.locator('#lab-temperature').focus();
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
  await start(page);
  await expect(page.locator('[data-level="junior"]')).toBeVisible();
  await expect(page.locator('[data-level="high"]')).toBeHidden();
  await expect(page.locator('[data-chart="volume"]')).toBeHidden();
  await page.getByLabel('どちらも大きくなる').check();
  for (let i = 0; i < 3; i++) await page.locator('[data-next]').click();
  await expect(page.locator('[data-level="junior"] [data-recall]')).toHaveText('どちらも大きくなる');

  await page.locator('input[value="graduate"]').check({ force: true });
  await expect(page.locator('[data-level="graduate"] [data-step="0"]')).toBeVisible();
  await expect(page.locator('#lab-count')).toBeVisible();
  await expect(page.locator('#lab-count option[value="40000"]')).toBeDisabled();
  await expect(page.locator('[data-chart="speed"] svg')).toBeVisible();
  await page.locator('#lab-distribution').selectOption('single');
  await page.locator('input[value="junior"]').check({ force: true });
  await expect(page.locator('#lab-distribution')).toHaveValue('maxwell');

  await page.locator('input[value="free"]').check({ force: true });
  await expect(page.locator('[data-guide]')).toBeHidden();
  await expect(page.locator('#lab-count')).toBeVisible();
});

test('画面の大きさや連続した操作で、条件や測定がこわれない', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await start(page);
  for (const width of [390, 820, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  for (let i = 0; i < 30; i++) {
    await page.locator('#lab-volume').fill(String(50 + (i % 11) * 10));
    await page.locator('#lab-temperature').fill(String(150 + (i % 10) * 50));
  }
  await page.locator('#lab-volume').fill('50');
  await page.locator('#lab-temperature').fill('600');
  await expect.poll(async () => Math.round(parseFloat((await read(page, 'pressure').textContent())!))).toBe(4);
  expect(errors).toEqual([]);
});

const worlds: { id: string; control: string; value: string; shown: string; wait?: (page: Page) => Promise<unknown>; reading: string; low: number; high: number }[] = [
  { id: 'wave', control: 'x', value: '9', shown: '9 cm', reading: '観測点の振幅', low: 0.05, high: 0.4 },
  { id: 'orbit', control: 'speed', value: '80', shown: '80%（23.8 km/s）', reading: '公転周期', low: 0.6, high: 0.68 },
  { id: 'life', control: 'foxes', value: '0', shown: '0匹', reading: 'ウサギの平均', low: 1.2, high: 5, wait: (page) => page.locator('#lab-pace').selectOption('6') },
];
for (const w of worlds) {
  test(`${w.id}：一つの条件を変えて A と B を比べ、予想どおりの向きに変わる`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await start(page, `/lab/${w.id}/?engine=cpu`);
    await w.wait?.(page);
    await page.locator('[data-save="a"]').click({ timeout: 20_000 });
    await page.locator(`#lab-${w.control}`).fill(w.value);
    await expect(page.locator(`[data-out="${w.control}"]`)).toHaveText(w.shown);
    // 波の観測点は、水面をそのままにして動かすので、待たずに記録できる。
    if (w.id !== 'wave') await expect(page.locator('[data-save="b"]')).toBeDisabled();
    await page.locator('[data-save="b"]').click({ timeout: 25_000 });
    await expect(page.locator('[data-compare-note]')).toContainText('だけです');
    const ratio = parseFloat((await page.locator('[data-compare] tr', { hasText: w.reading }).locator('td').last().textContent())!.replace('約', ''));
    expect(ratio).toBeGreaterThan(w.low);
    expect(ratio).toBeLessThan(w.high);
    await page.locator('input[value="graduate"]').check({ force: true });
    for (const chart of await page.locator('[data-chart]').all()) await expect(chart.locator('svg')).toBeVisible();
    for (const width of [390, 820, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.locator('.lab-controls').evaluate((e) => e.scrollHeight - e.clientHeight), '操作の中だけのスクロールを作らない').toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}

test('波の観測点を画面の上でつかんで動かせる', async ({ page }) => {
  // カメラが飛ばず、水面も止まった状態で、つかむ場所を決める
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, '/lab/wave/?engine=cpu');
  await page.locator('.lab-player').scrollIntoViewIfNeeded();
  const from = await page.evaluate(async () => {
    const { OrbitCamera } = await import(/* @vite-ignore */ '/src/scripts/lab/core/camera.ts' as string);
    const { info } = await import(/* @vite-ignore */ '/src/scripts/lab/wave/info.ts' as string);
    const box = document.querySelector('[data-stage]')!.getBoundingClientRect(), camera = new OrbitCamera(info.camera);
    camera.aspect = box.width / box.height;
    if (!matchMedia('(min-width: 64rem)').matches) camera.shift = 0;
    const p = camera.projector(box.width, box.height)([0, 0, 30 / 50]);
    return { x: box.x + p.x, y: box.y + p.y };
  });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y, { steps: 5 });
  await page.mouse.up();
  expect(Number(await page.locator('#lab-x').inputValue())).toBeLessThan(-3);
});

test('森の地面をおすと動物を放せて、条件を変えると放した記録が消える', async ({ page }) => {
  await start(page, '/lab/life/?engine=cpu');
  await page.locator('#lab-tool').selectOption('fox');
  const box = (await page.locator('[data-stage]').boundingBox())!;
  await page.locator('[data-stage] canvas').click({ position: { x: box.width * 0.35, y: box.height * 0.6 } });
  await expect(page.locator('[data-out="released"]')).toHaveText('キツネ＋1');
  await page.locator('#lab-foxes').fill('20');
  await expect(page.locator('[data-control="released"]')).toBeHidden();
});

test('大きく表示にすると画面いっぱいになり、Escape でもどる', async ({ page }) => {
  await start(page, '/lab/orbit/?engine=cpu');
  await page.locator('[data-large]').click();
  const box = (await page.locator('[data-bench]').boundingBox())!, size = page.viewportSize()!;
  expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, size.width, size.height]);
  await expect(page.locator('header.header')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('header.header')).toBeVisible();
});

test('GPU の準備に失敗したら、理由を示して軽量版で続ける', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => null } });
  });
  await start(page, '/lab/gas/');
  await expect(lab(page)).toHaveAttribute('data-backend', 'cpu');
  await expect(page.locator('[data-engine]')).toContainText('使える GPU が見つかりません');
  await expect.poll(() => seconds(page)).toBeGreaterThan(0);
});

test('動きをへらす設定では、止まった状態で始まり、印も出さない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await expect(page.locator('[data-play]')).toHaveText('動かす');
  await expect(page.locator('[data-effect]')).not.toBeChecked();
  await page.waitForTimeout(800);
  await expect(read(page, 'pressure')).toHaveText('–');
  await page.locator('[data-play]').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(0);
});

test('タブが見えないあいだは計算を止める', async ({ page }) => {
  await start(page);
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
  for (const [id, row] of [['gas', '大きさを半分に'], ['wave', '12 cm'], ['orbit', '速さを120%に'], ['life', 'キツネを0匹に']]) {
    test(`${id}：四つのレベルの問い・写真・観察例・教科書へのリンクを読める`, async ({ page }) => {
      await page.goto(`/lab/${id}/`);
      for (const level of ['junior', 'high', 'undergraduate', 'graduate']) await expect(page.locator(`[data-level="${level}"]`)).toBeVisible();
      await expect(page.locator('[data-stage] img')).toBeVisible();
      await expect(page.locator('[data-play]')).toBeHidden();
      await expect(page.locator('main').getByRole('link', { name: '中学校理科で学ぶこと' })).toBeVisible();
      await page.getByText('動かせないときの観察例を見る').click();
      await expect(page.locator('main table').last()).toContainText(row);
    });
  }
});
