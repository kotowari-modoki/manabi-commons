// ABOUTME: Lab の WebGPU 版を、同じ種・同じ条件の CPU 版と答え合わせする E2E テストです。
// ABOUTME: GPU を使えない環境（CI など）では、理由を示して飛ばします。
import { expect, test, type Page } from '@playwright/test';

test.use({ launchOptions: { args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] } });

async function hasGpu(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return Boolean(adapter && !adapter.info?.isFallbackAdapter);
  });
}

test('GPU と CPU で、粒の位置・力積・回数・分布が合う', async ({ page }) => {
  await page.goto('/lab/gas/');
  test.skip(!(await hasGpu(page)), 'この環境では WebGPU の実機を使えません');

  const results = await page.evaluate(async () => {
    const load = (name: string) => import(/* @vite-ignore */ `/src/scripts/lab/${name}.ts`);
    const model = await load('gas/model');
    const { createGasGpu } = await load('gas/webgpu');
    const { openGpu } = await load('core/gpu');
    const out = [];
    const cases: [number, number, number, string][] = [
      [300, 1, 400, 'maxwell'], [600, 0.5, 4000, 'maxwell'], [150, 1.5, 50, 'single'], [300, 1, 20000, 'maxwell'],
    ];
    for (const [temperature, volume, count, distribution] of cases) {
      const conditions = model.gasConditions({ temperature, volume, count, distribution });
      const samples: any[] = [];
      let failure = '';
      const base = await openGpu(document.createElement('canvas'), count * 16, (r: string) => (failure = r));
      const gpu = await createGasGpu(base, count, (x: any) => samples.push(x));
      gpu.reset(model.createParticles(count, model.SEED, distribution), conditions);
      const cpu = model.createParticles(count, model.SEED, distribution);
      const tally = model.emptyTally();
      // 10 秒ぶん。GPU は画面と同じように、数回ずつに分けて進める。
      for (let i = 0; i < 300; i++) gpu.step(4);
      model.stepParticles(cpu, conditions, 1200, tally);
      gpu.sample();
      const state = await gpu.readPlace();
      for (let i = 0; i < 100 && !samples.length; i++) await new Promise((r) => setTimeout(r, 20));
      base.destroy();
      let far = 0;
      for (let i = 0; i < count * 4; i += 4) {
        for (let k = 0; k < 3; k++) far = Math.max(far, Math.abs(state[i + k] - cpu.place[i + k]));
      }
      const expected = model.sampleFromTally(tally, conditions, model.meanSquareSpeed(cpu), model.speedHistogram(cpu));
      out.push({ count, failure, far, gpu: { ...samples[0], histogram: [...samples[0].histogram] }, cpu: { ...expected, histogram: [...expected.histogram] } });
    }
    return out;
  });

  for (const { count, failure, far, gpu, cpu } of results) {
    expect(failure).toBe('');
    expect(far, `粒 ${count} 個の位置の差`).toBeLessThan(1e-3);
    expect(Math.abs(gpu.hits - cpu.hits)).toBeLessThanOrEqual(Math.max(1, cpu.hits * 1e-4));
    expect(gpu.pressure / cpu.pressure).toBeCloseTo(1, 3);
    expect(gpu.energy).toBeCloseTo(cpu.energy, 4);
    expect(gpu.seconds).toBeCloseTo(cpu.seconds, 6);
    gpu.histogram.forEach((n: number, i: number) => expect(Math.abs(n - cpu.histogram[i])).toBeLessThanOrEqual(2));
  }
});

test('波の世界で、GPU と CPU の水面の高さと振幅が合う', async ({ page }) => {
  await page.goto('/lab/wave/');
  test.skip(!(await hasGpu(page)), 'この環境では WebGPU の実機を使えません');
  const { row, trace, failure } = await page.evaluate(async () => {
    const load = (name: string) => import(/* @vite-ignore */ `/src/scripts/lab/${name}.ts`);
    const model = await load('wave/model');
    const { createWaveGpu, HISTORY } = await load('wave/webgpu');
    const { openGpu } = await load('core/gpu');
    let failure = '', read: any;
    const base = await openGpu(document.createElement('canvas'), model.GRID ** 2 * 8, (r: string) => (failure = r));
    const gpu = await createWaveGpu(base, (r: any) => (read = r));
    const setup = { wavelength: 14, sources: [{ x: -10, z: 4, phase: 0 }, { x: 12, z: 0, phase: 1.5 }], probe: { x: 5, z: 18 } };
    const water = new model.Water(model.GRID), clock = new model.Metronome(model.GRID);
    clock.restart(setup.wavelength);
    water.setSources(setup.sources);
    gpu.restart(setup);
    const at = model.cellOf(model.GRID, 18) * model.GRID, expected = new Float32Array(HISTORY);
    while (clock.step < clock.window * 2) {
      const drives = clock.advance(clock.timing.dt * 4, setup.sources, clock.window * 2 - clock.step);
      gpu.step(drives, clock);
      drives.forEach((d: any, i: number) => {
        water.step(d, clock.timing.dt, clock.window);
        expected[clock.step - drives.length + i + 1] = water.height[at + model.cellOf(model.GRID, 5)];
      });
    }
    gpu.read(clock);
    for (let i = 0; i < 100 && !read; i++) await new Promise((r) => setTimeout(r, 20));
    base.destroy();
    const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a).reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
    return { failure, row: far(read.row, water.amplitude.slice(at, at + model.GRID)), trace: far(read.trace, expected) };
  });
  expect(failure).toBe('');
  expect(row).toBeLessThan(0.005);
  expect(trace).toBeLessThan(0.005);
});

test('四つの世界が GPU で動き、始まりの画面でも寄っても、エラーを出さない', async ({ page }) => {
  await page.goto('/lab/');
  test.skip(!(await hasGpu(page)), 'この環境では WebGPU の実機を使えません');
  const messages: string[] = [];
  page.on('console', (m) => { if (['warning', 'error'].includes(m.type()) && !/GPU stall|Astro/.test(m.text())) messages.push(m.text()); });
  for (const [id, place] of [['gas', 'marked'], ['wave', 'probe'], ['life', 'rabbit'], ['orbit', 'jupiter']]) {
    await page.goto(`/lab/${id}/`);
    await expect(page.locator('[data-lab]')).toHaveAttribute('data-backend', 'webgpu');
    await page.waitForTimeout(500);
    await page.locator('[data-start]').click();
    await page.waitForTimeout(800);
    // 札はほかのものに重なると隠れるので、ここでは画面の状態によらず押す
    await page.locator(`[data-place="${place}"]`).dispatchEvent('click');
    await page.waitForTimeout(800);
    await expect(page.locator('[data-lab]')).toHaveAttribute('data-backend', 'webgpu');
  }
  expect(messages).toEqual([]);
});

test('動いている途中で GPU のエラーが起きたら、記録を残して最初からやり直す', async ({ page }) => {
  await page.addInitScript(() => {
    if (!('GPUAdapter' in window)) return;
    const original = GPUAdapter.prototype.requestDevice;
    (window as any).devices = [];
    GPUAdapter.prototype.requestDevice = async function (...args) {
      const device = await original.apply(this, args);
      (window as any).devices.push(device);
      return device;
    };
  });
  await page.goto('/lab/gas/');
  test.skip(!(await hasGpu(page)), 'この環境では WebGPU の実機を使えません');
  const lab = page.locator('[data-lab]');
  await expect(lab).toHaveAttribute('data-backend', 'webgpu');
  await page.locator('[data-start]').click();
  await page.locator('[data-save="a"]').click();
  // 一度目は GPU で作り直し、二度目は GPU の準備も失敗させて軽量版へ移す。
  await page.evaluate(() => (window as any).devices.at(-1).dispatchEvent(new Event('uncapturederror')));
  await expect(page.locator('[data-status]')).toContainText('AとBの記録は残っています');
  await expect(lab).toHaveAttribute('data-backend', 'webgpu');
  await page.evaluate(() => {
    GPUAdapter.prototype.requestDevice = async () => { throw new Error('テスト用の失敗'); };
    (window as any).devices.at(-1).dispatchEvent(new Event('uncapturederror'));
  });
  await expect(lab).toHaveAttribute('data-backend', 'cpu');
  await expect(page.locator('[data-status]')).toContainText('軽量版に切りかえて');
  await expect(page.locator('[data-compare] tr', { hasText: '圧力' }).locator('td').first()).not.toHaveText('–');
});
