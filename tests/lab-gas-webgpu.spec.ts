// ABOUTME: 気体の実験室の WebGPU 版を、同じ種・同じ条件の CPU 版と答え合わせする E2E テストです。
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
    const model = await load('gas-model');
    const { createWebGpuBackend } = await load('gas-webgpu');
    const out = [];
    for (const [temperature, volume, count, distribution] of [
      [300, 1, 400, 'maxwell'], [600, 0.5, 4000, 'maxwell'], [150, 1.5, 50, 'single'], [300, 1, 20000, 'maxwell'],
    ]) {
      const conditions = model.gasConditions({ temperature, volume, count, distribution });
      const samples: any[] = [];
      let failure = '';
      const canvas = document.createElement('canvas');
      const gpu = await createWebGpuBackend(canvas, count, {
        onSample: (s: any) => samples.push(s), onFailure: (r: string) => (failure = r),
      });
      gpu.reset(model.createParticles(count, model.SEED, distribution), conditions);
      const cpu = model.createParticles(count, model.SEED, distribution);
      const tally = model.emptyTally();
      // 10 秒ぶん。GPU は画面と同じように、数回ずつに分けて進める。
      for (let i = 0; i < 300; i++) gpu.step(4);
      model.stepParticles(cpu, conditions, 1200, tally);
      gpu.sample();
      const state = await gpu.readState();
      for (let i = 0; i < 100 && !samples.length; i++) await new Promise((r) => setTimeout(r, 20));
      gpu.destroy();
      let far = 0;
      for (let i = 0; i < count * 4; i += 4) {
        far = Math.max(far, Math.abs(state[i] - cpu.state[i]), Math.abs(state[i + 1] - cpu.state[i + 1]));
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
  const lab = page.locator('[data-gas-lab]');
  await expect(lab).toHaveAttribute('data-backend', 'webgpu');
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
