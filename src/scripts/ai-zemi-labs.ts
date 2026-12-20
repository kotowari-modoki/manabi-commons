// ABOUTME: Connects the Day 3 lab models to their controls, results and timeline.
// ABOUTME: Only an explicit experiment run records progress on the active local profile.

import {
  POWER_PERIODS, TOWN_BUDGET, simulateEcoPowerTown, simulateEcosystemCycles,
  simulateGarden, simulateLever,
  type TownPlan, type MeadowPopulation,
} from './ai-zemi-core';
import { mountLabScene } from './ai-zemi-lab-scenes';
import {
  TOWN_FAMILIES, TOWN_GOAL_YEARS, TOWN_LANDFILL_CAPACITY, simulateTownSystems, type TownSeason,
} from './ai-zemi-lab-models';

function drawChart(root: HTMLElement, history: MeadowPopulation[]) {
  const max = Math.max(10, ...history.flatMap(s => [s.grass, s.rabbits, s.foxes]));
  root.querySelector('[data-chart-max]')!.textContent = String(max);
  for (const key of ['grass', 'rabbits', 'foxes'] as const) {
    const points = history.map((s, i) => [32 + i * 31, 102 - 90 * s[key] / max].join(','));
    root.querySelector(`[data-series="${key}"]`)!.setAttribute('points', points.join(' '));
  }
}

export function initDayThreeLabs(record: (lab: string, cleared: boolean) => boolean) {
  const root = document.querySelector<HTMLElement>('[data-az-lab]');
  if (!root || root.dataset.azBound) return;
  root.dataset.azBound = 'true';
  const lab = root.dataset.azLab!;
  const field = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
  const count = (name: string) => Number(field(name).value);
  const result = root.querySelector<HTMLElement>('[data-lab-result]')!;
  const runButton = root.querySelector<HTMLButtonElement>('[data-lab-run]')!;
  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === 'time') return;
    const reading = root.querySelector(`[data-reading="${input.name}"]`);
    if (reading) reading.textContent = input.value;
    result.textContent = '';
  });

  if (lab === 'garden' || lab === 'lever' || lab === 'town-systems') {
    const history = root.querySelector<HTMLElement>('[data-trials]')!;
    const list = history.querySelector('ol')!;
    const preview = () => {
      if (lab === 'town-systems') {
        previewTown(root, count('savers'), count('sorters'));
      } else if (lab === 'garden') {
        const height = count('height'), width = count('width');
        root.querySelector('[data-garden]')!.setAttribute('transform', `translate(${159 - width * 11} ${114 - height * 11})`);
        const plot = root.querySelector('[data-plot]')!;
        plot.setAttribute('height', String(height * 22));
        plot.setAttribute('width', String(width * 22));
        const vertical = root.querySelector('[data-height]')!;
        vertical.setAttribute('y', String(height * 11 + 5));
        vertical.textContent = `${height} m`;
        const horizontal = root.querySelector('[data-width]')!;
        horizontal.setAttribute('x', String(width * 11));
        horizontal.setAttribute('y', String(height * 22 + 22));
        horizontal.textContent = `${width} m`;
      } else {
        root.style.setProperty('--az-angle', '0deg');
        root.querySelector('[data-hook="left"]')!.setAttribute('transform', 'translate(122 0)');
        const right = root.querySelector('[data-hook="right"]')!;
        right.setAttribute('transform', `translate(${170 + count('arm') * 24} 0)`);
        right.querySelectorAll('rect').forEach((weight, index) => {
          weight.style.display = index < count('weights') ? '' : 'none';
        });
      }
    };
    preview();
    root.addEventListener('input', preview);
    runButton.addEventListener('click', () => {
      const trial = lab === 'town-systems'
        ? townTrial(root, count('savers'), count('sorters'), field('season').value as TownSeason)
        : lab === 'garden'
        ? gardenTrial(count('height'), count('width'))
        : leverTrial(root, count('weights'), count('arm'));
      const saved = record(lab, trial.cleared);
      result.textContent = trial.message + (saved ? '' : ' この端末に記録を保存できませんでした。');
      const row = document.createElement('li');
      row.textContent = trial.summary;
      list.prepend(row);
      if (list.children.length > 3) list.lastElementChild?.remove();
      history.hidden = false;
    });
    return;
  }

  const scene = mountLabScene(root);
  const time = root.querySelector<HTMLInputElement>('[name="time"]')!;
  const label = root.querySelector<HTMLElement>('[data-lab-time]')!;
  const readout = root.querySelector<HTMLElement>('[data-lab-readout]')!;

  const prepareTown = () => {
    const plan: TownPlan = {
      panels: count('panels'), turbines: count('turbines'), capacity: count('capacity'),
      weather: field('weather').value as TownPlan['weather'],
    };
    const run = simulateEcoPowerTown(plan);
    let outcome = 'クリア！ 予算内で、夜まで停電ゼロ！';
    if (run.unmet > 0) {
      outcome = `電気が ${run.unmet} 目もり足りなかったよ。足りなくなった時間を探そう。`;
    } else if (run.cost > TOWN_BUDGET) {
      outcome = `停電ゼロ！ あと ${run.cost - TOWN_BUDGET} コイン節約できるかな？`;
    }
    return {
      cleared: run.cleared,
      message: `1日の発電 ${run.generated}、必要 ${run.demand}、実際に使えた電気 ${run.demand - run.unmet}（目もり）。`
        + `減らせたCO₂は ${run.co2Saved} ポイント。費用は ${run.cost} / ${TOWN_BUDGET} コイン。${outcome}`,
      show(index: number) {
        const period = run.periods[index];
        label.textContent = POWER_PERIODS[index];
        readout.textContent = `発電 ${period.generated} ／ 必要 ${period.demand} ／ 電池の残り ${period.stored} ／ 足りない電気 ${period.unmet}（目もり）`;
        scene({ kind: 'town', ...plan, stored: period.stored, unmet: period.unmet, period: index });
      },
    };
  };

  const prepareMeadow = () => {
    const run = simulateEcosystemCycles({
      grass: count('grass'), rabbits: count('rabbits'), foxes: count('foxes'),
      rain: field('rain').value === 'dry' ? 'dry' : 'regular',
    });
    const last = run.history[run.history.length - 1];
    const outcome = run.cleared ? 'クリア！ 3種類とも残ったよ。' : 'どれが先に0になったかな？ グラフをたどろう。';
    drawChart(root, run.history);
    const marker = root.querySelector('[data-chart-time]')!;
    return {
      cleared: run.cleared,
      message: `10ターン後は草 ${last.grass} 区画、ウサギ ${last.rabbits} 匹、キツネ ${last.foxes} 匹。${outcome}`,
      show(index: number) {
        const s = run.history[index];
        label.textContent = `${index} ターン`;
        readout.textContent = `草 ${s.grass} 区画 ／ ウサギ ${s.rabbits} 匹 ／ キツネ ${s.foxes} 匹`;
        marker.setAttribute('x1', String(32 + index * 31));
        marker.setAttribute('x2', String(32 + index * 31));
        scene({ kind: 'meadow', ...s });
      },
    };
  };

  const prepare = lab === 'eco-power' ? prepareTown : prepareMeadow;
  let experiment = prepare();
  let timer: number | undefined;
  function show(index: number) {
    time.value = String(index);
    experiment.show(index);
    time.setAttribute('aria-valuetext', label.textContent ?? '');
  }
  root.addEventListener('input', (event) => {
    window.clearInterval(timer);
    if (event.target === time) {
      show(time.valueAsNumber);
      return;
    }
    experiment = prepare();
    show(0);
  });
  runButton.addEventListener('click', () => {
    window.clearInterval(timer);
    const saved = record(lab, experiment.cleared);
    result.textContent = experiment.message + (saved ? '' : ' この端末に記録を保存できませんでした。');
    const end = Number(time.max);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(end);
      return;
    }
    show(0);
    timer = window.setInterval(() => {
      if (!root.isConnected) return window.clearInterval(timer);
      show(time.valueAsNumber + 1);
      if (time.valueAsNumber === end) window.clearInterval(timer);
    }, 700);
  });
  show(0);
}

function gardenTrial(height: number, width: number) {
  const { perimeter, area, cleared } = simulateGarden(height, width);
  const summary = `たて${height} m、横${width} m。周り${perimeter} m、面積${area} m²。`;
  const tip = perimeter > 20 ? `さくが${perimeter - 20} m足りないよ。`
    : perimeter < 20 ? `さくが${20 - perimeter} mあまるよ。`
    : cleared ? 'クリア！ 正方形でいちばん広くなったよ。'
    : 'さくはぴったり！ 長い辺を1 m短く、短い辺を1 m長くしたらどうなる？';
  return { cleared, summary, message: `周りは（${height}＋${width}）×2＝${perimeter} m。面積は${height}×${width}＝${area} m²。${tip}` };
}

function leverTrial(root: HTMLElement, weights: number, arm: number) {
  const { left, right, down, cleared } = simulateLever(weights, arm);
  root.style.setProperty('--az-angle', down === 'level' ? '0deg' : down === 'left' ? '-12deg' : '12deg');
  const outcome = down === 'level' ? 'つり合ったよ。' : down === 'left' ? '左が下がったよ。' : '右が下がったよ。';
  const summary = `左 3×2＝${left}、右 ${weights}×${arm}＝${right}。${outcome}`;
  const tip = cleared ? 'クリア！ 右のおもりのほうが少ないね。'
    : down === 'level' ? '次は右を1こか2こにしてみよう。'
    : '右のかけ算の答えを、左と同じにできるかな？';
  return { cleared, summary, message: summary + tip };
}

function previewTown(root: HTMLElement, savers: number, sorters: number) {
  root.querySelectorAll<SVGGElement>('[data-house]').forEach((house, index) => {
    house.querySelector<SVGElement>('[data-water]')!.style.display = index < savers ? '' : 'none';
    house.querySelector<SVGElement>('[data-sort]')!.style.display = index < sorters ? '' : 'none';
  });
  // Hide the last outcome so children predict before the next run.
  root.querySelectorAll('[data-flow]').forEach(label => { label.textContent = '？'; });
  root.querySelector('[data-landfill]')!.setAttribute('width', '0');
}

function townTrial(root: HTMLElement, savers: number, sorters: number, season: TownSeason) {
  const { water, waste, cleared } = simulateTownSystems({ savers, sorters, season });
  const text = (key: string, value: string) => {
    root.querySelector(`[data-flow="${key}"]`)!.textContent = value;
  };
  text('supply', `送れる ${water.supply}`);
  text('used', `使いたい ${water.used}`);
  text('river', `川へ ${water.cleanedToRiver}`);
  text('burned', `燃やす ${waste.burned}ふくろ`);
  text('recycled', `資源 ${waste.recycled}ふくろ`);
  text('years', `あと約${waste.landfillYears}年`);
  const longest = TOWN_LANDFILL_CAPACITY / TOWN_FAMILIES;
  const left = Math.min(1, waste.landfillYears / longest);
  root.querySelector('[data-landfill]')!.setAttribute('width', String(Math.round(58 * left)));

  const day = season === 'dry' ? '雨が少ない夏' : '雨がふつうの日';
  const waterLine = water.short > 0
    ? `水が${water.short}目もり足りない！`
    : `水は足りたよ（あまり${water.supply - water.used}目もり）。`;
  const summary = `${day}・水を大切に${savers}けん・分別${sorters}けん。${waterLine}うめ立て地はあと約${waste.landfillYears}年。`;
  const tip = cleared ? 'クリア！ 雨が少ない夏でも水が足りて、うめ立て地も15年以上使えるよ。'
    : water.short > 0 ? '水を大切に使う家を何けんふやせば足りるかな？'
    : waste.landfillYears < TOWN_GOAL_YEARS ? 'うめ立て地を15年以上使うには、分別する家を何けんにすればいい？'
    : '次は「雨が少ない夏の日」でもためしてみよう。';
  const message = `浄水場が送れる水は${water.supply}目もり、家で使いたい水は${water.used}目もり。`
    + `燃やすごみ${waste.burned}ふくろ、資源${waste.recycled}ふくろ。うめ立て地はあと約${waste.landfillYears}年。${tip}`;
  return { cleared, summary, message };
}
