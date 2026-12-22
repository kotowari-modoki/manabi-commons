// ABOUTME: Connects the Day 3 lab models to their controls, results and timeline.
// ABOUTME: Only an explicit experiment run records progress on the active local profile.

import {
  ECOSYSTEM_TURNS, MEADOW_RULES, POWER_PERIODS, TOWN_BUDGET, simulateEcoPowerTown, simulateEcosystemCycles,
  simulateLever,
  type TownPlan, type MeadowPopulation, type MeadowTurn,
} from './ai-zemi-core';
import { mountLabScene } from './ai-zemi-lab-scenes';
import { comparison, gardenGuess, initGuess, showMap, signed, townGuess } from './ai-zemi-lab-guide';
import {
  PATTERN_SCENES, checkPatternRule, patternValue,
  type PatternRuleId, type PatternScene,
  TOWN_GOAL_YEARS, TOWN_LANDFILL_CAPACITY, TOWN_LANDFILL_LONGEST_YEARS, simulateTownSystems, type TownSeason,
} from './ai-zemi-lab-models';
import {
  ECOSYSTEM_LONG_RUN_TURNS, GARDEN_FENCES, checkEcoPowerAllWeather, checkEcosystemDryDays, checkLeverTwoHooks, gardenHeightRange, gardenWithFence, labMissionId,
  type LabChallenge,
} from './ai-zemi-lab-challenges';

const WEATHER_NAMES = { sunny: '晴れ', windy: '風の強い日', cloudy: 'くもり' } as const;

// Chart geometry shared with the SVG in AiZemiLab.astro: grass on its own 0–40 panel,
// rabbits and foxes together on a second panel whose scale follows the run.
const CHART = { left: 40, width: 266, grassTop: 22, grassBottom: 82, animalTop: 114, animalBottom: 204 };
const chartX = (turn: number) => CHART.left + turn * CHART.width / ECOSYSTEM_TURNS;

function drawChart(root: HTMLElement, history: MeadowPopulation[]) {
  const animalMax = Math.ceil(Math.max(10, ...history.flatMap(s => [s.rabbits, s.foxes])) / 5) * 5;
  root.querySelector('[data-chart-max="animals"]')!.textContent = String(animalMax);
  const scales = {
    grass: { max: MEADOW_RULES.maxGrass, top: CHART.grassTop, bottom: CHART.grassBottom },
    rabbits: { max: animalMax, top: CHART.animalTop, bottom: CHART.animalBottom },
    foxes: { max: animalMax, top: CHART.animalTop, bottom: CHART.animalBottom },
  };
  for (const key of ['grass', 'rabbits', 'foxes'] as const) {
    const { max, top, bottom } = scales[key];
    const points = history.map((s, i) => [chartX(i), bottom - (bottom - top) * s[key] / max].join(','));
    root.querySelector(`[data-series="${key}"]`)!.setAttribute('points', points.join(' '));
  }
}

const MEADOW_NAMES = { grass: '草', rabbits: 'ウサギ', foxes: 'キツネ' } as const;

function describeMeadowTurn(turn: MeadowTurn) {
  return [
    `草 +${turn.grown} 区画`,
    `ウサギが食べた草 ${turn.eatenGrass} 区画`,
    ...(turn.hungryRabbits ? [`草を食べられずいなくなったウサギ ${turn.hungryRabbits} 匹`] : []),
    `つかまったウサギ ${turn.caught} 匹`,
    `生まれたウサギ ${turn.rabbitBabies} 匹`,
    ...(turn.hungryFoxes ? [`ウサギを食べられずいなくなったキツネ ${turn.hungryFoxes} 匹`] : []),
    `生まれたキツネ ${turn.foxBabies} 匹`,
  ].join(' ／ ');
}

function meadowOutcome(run: ReturnType<typeof simulateEcosystemCycles>, challenge: LabChallenge, lastsLongRun: boolean) {
  if (run.firstZero) {
    const name = MEADOW_NAMES[run.firstZero.kind];
    return run.firstZero.turn === 0
      ? `はじめから${name}が0だよ。`
      : `${run.firstZero.turn} ターン目に${name}が0になったよ。その前のターンで、ほかの生き物の数はどうなっていたかな？ つまみとグラフでたどろう。`;
  }
  if (!run.changed) return '3種類とも残ったけれど、ウサギかキツネの数がふえたりへったりしなかったよ。はじめの数を変えてみよう。';
  if (challenge === 2 && !lastsLongRun) {
    return `20ターンは残ったけれど、そのまま ${ECOSYSTEM_LONG_RUN_TURNS} ターンまで計算すると、どれかが0になったよ。もっと長く続く組み合わせをさがそう。`;
  }
  return challenge === 2
    ? `クリア！ 雨が少ない20ターンのあいだ、3種類とも0にならず、ウサギもキツネもふえたりへったりしたよ。${ECOSYSTEM_LONG_RUN_TURNS} ターンまで計算しても、3種類とも残っていたよ。`
    : 'クリア！ 20ターンのあいだ、3種類とも0にならず、ウサギもキツネもふえたりへったりしたよ。ウサギの山のあとに、キツネの山が来ているかな？';
}

export function initDayThreeLabs(record: (lab: string, cleared: boolean) => boolean) {
  const found = document.querySelector<HTMLElement>('[data-az-lab]');
  if (!found || found.dataset.azBound) return;
  const root: HTMLElement = found;
  root.dataset.azBound = 'true';
  const lab = root.dataset.azLab!;
  const field = (name: string) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
  const count = (name: string) => Number(field(name).value);
  const result = root.querySelector<HTMLElement>('[data-lab-result]')!;
  const runButton = root.querySelector<HTMLButtonElement>('[data-lab-run]')!;
  const challengeSelect = root.querySelector<HTMLSelectElement>('[name="challenge"]');
  const challenge = (): LabChallenge => (challengeSelect?.value === '2' ? 2 : 1);
  const rain = root.querySelector<HTMLSelectElement>('[name="rain"]');
  let rainBeforeSecond = rain?.value ?? 'regular';
  const applyChallenge = () => {
    root.querySelectorAll<HTMLElement>('[data-challenge-only]').forEach(el => {
      el.hidden = el.dataset.challengeOnly !== String(challenge());
    });
    // The second ecosystem challenge is always a run of days with little rain;
    // going back to the first challenge restores the rain the learner had chosen.
    if (rain) {
      if (challenge() === 2 && !rain.disabled) {
        rainBeforeSecond = rain.value;
        rain.value = 'dry';
      } else if (challenge() === 1 && rain.disabled) {
        rain.value = rainBeforeSecond;
      }
      rain.disabled = challenge() === 2;
    }
    root.querySelector('[data-trials] ol')?.replaceChildren();
  };
  challengeSelect?.addEventListener('input', applyChallenge);
  applyChallenge();
  const scene = mountLabScene(root);
  const guess = lab === 'pattern' ? null : initGuess(root, lab as Parameters<typeof initGuess>[1]);
  const recordRun = (cleared: boolean) => record(labMissionId(lab, challenge()), cleared);
  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === 'time') return;
    const reading = root.querySelector(`[data-reading="${input.name}"]`);
    if (reading) reading.textContent = input.value;
    result.textContent = '';
    guess?.clear();
    showMap(root, null);
  });

  if (lab === 'pattern') {
    initPatternLab(root, result, runButton, record, scene);
    return;
  }

  if (lab === 'garden' || lab === 'lever' || lab === 'town-systems') {
    const history = root.querySelector<HTMLElement>('[data-trials]')!;
    const list = history.querySelector('ol')!;
    let tried: { height: number; width: number; challenge: LabChallenge } | null = null;
    let rival = 0;
    const showLever = (down: 'left' | 'right' | 'level' | null) => scene({
      kind: 'lever', weights: count('weights'), arm: count('arm'), down,
      second: challenge() === 2 ? { weights: count('weights2'), arm: count('arm2') } : null,
    });
    const preview = () => {
      if (lab === 'town-systems') {
        previewTown(root, count('savers'), count('sorters'));
        scene({ kind: 'flow', savers: count('savers'), sorters: count('sorters'), dry: field('season').value === 'dry', outcome: null });
      } else if (lab === 'garden') {
        // The fence length is fixed, so the height slider alone decides the shape.
        const slider = field('height') as HTMLInputElement;
        const { min, max } = gardenHeightRange(challenge());
        slider.min = String(min);
        slider.max = String(max);
        const { height, width } = gardenWithFence(challenge(), count('height'));
        slider.value = String(height);
        root.querySelector('[data-reading="height"]')!.textContent = String(height);
        root.querySelector('[data-garden-width]')!.textContent = String(width);
        root.querySelector('[data-garden-fence]')!.textContent = String(GARDEN_FENCES[challenge()]);
        root.querySelector('[data-garden-half]')!.textContent = String(GARDEN_FENCES[challenge()] / 2);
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
        // The first run is compared with the thinnest bed, later ones with the run before.
        const other = tried && tried.challenge === challenge() ? tried : { height: min, width: max, challenge: challenge() };
        root.querySelector('[data-garden-other]')!.textContent = `くらべる形：たて${other.height} m・横${other.width} m（${other.height * other.width} m²）`;
        rival = other.height * other.width;
        scene({ kind: 'garden', height, width });
      } else {
        root.style.setProperty('--az-angle', '0deg');
        root.querySelector('[data-hook="left"]')!.setAttribute('transform', 'translate(122 0)');
        const right = root.querySelector('[data-hook="right"]')!;
        right.setAttribute('transform', `translate(${170 + count('arm') * 24} 0)`);
        right.querySelectorAll('rect').forEach((weight, index) => {
          weight.style.display = index < count('weights') ? '' : 'none';
        });
        const second = root.querySelector<SVGGElement>('[data-hook="right2"]')!;
        second.style.display = challenge() === 2 ? '' : 'none';
        second.setAttribute('transform', `translate(${170 + count('arm2') * 24} 0)`);
        // Weights on the same mark hang from one hook, so the purple ones go under the blue ones.
        const below = count('arm2') === count('arm') ? count('weights') * 13 : 0;
        second.querySelector('[data-stack]')!.setAttribute('transform', `translate(0 ${below})`);
        second.querySelectorAll('rect').forEach((weight, index) => {
          weight.style.display = index < count('weights2') ? '' : 'none';
        });
        showLever(null);
      }
    };
    preview();
    root.addEventListener('input', preview);
    runButton.addEventListener('click', () => {
      const trial = lab === 'town-systems'
        ? townTrial(root, count('savers'), count('sorters'), field('season').value as TownSeason, scene)
        : lab === 'garden'
        ? gardenTrial(count('height'), challenge(), rival)
        : challenge() === 2
        ? leverTwoHookTrial(root, count('weights'), count('arm'), count('weights2'), count('arm2'))
        : leverTrial(root, count('weights'), count('arm'));
      if (lab === 'garden') tried = { ...gardenWithFence(challenge(), count('height')), challenge: challenge() };
      if (lab === 'lever') showLever(trial.actual as 'left' | 'right' | 'level');
      guess?.compare(trial.actual);
      showMap(root, trial.map);
      const saved = recordRun(trial.cleared);
      result.textContent = trial.message + (saved ? '' : ' この端末に記録を保存できませんでした。');
      const row = document.createElement('li');
      row.textContent = trial.summary;
      list.prepend(row);
      if (list.children.length > 3) list.lastElementChild?.remove();
      history.hidden = false;
    });
    return;
  }

  const time = root.querySelector<HTMLInputElement>('[name="time"]')!;
  const label = root.querySelector<HTMLElement>('[data-lab-time]')!;
  const readout = root.querySelector<HTMLElement>('[data-lab-readout]')!;

  const prepareTown = () => {
    const plan: TownPlan = {
      panels: count('panels'), turbines: count('turbines'), capacity: count('capacity'),
      weather: field('weather').value as TownPlan['weather'],
    };
    const run = simulateEcoPowerTown(plan);
    const allWeather = challenge() === 2 ? checkEcoPowerAllWeather(plan) : null;
    let outcome = 'クリア！ 予算内で、夜まで停電ゼロ！';
    if (run.unmet > 0) {
      outcome = `電気が ${run.unmet} 目もり足りなかったよ。足りなくなった時間を探そう。`;
    } else if (run.cost > TOWN_BUDGET) {
      outcome = `停電ゼロ！ あと ${run.cost - TOWN_BUDGET} コイン節約できるかな？`;
    }
    const allWeatherMessage = allWeather && (allWeather.days
      .map(day => `${WEATHER_NAMES[day.weather]}：${day.unmet === 0 ? '停電ゼロ' : `${day.unmet}目もり足りない`}`).join('、')
      + `。費用は ${allWeather.cost} / ${TOWN_BUDGET} コイン。`
      + (allWeather.cleared ? 'クリア！ 同じ組み合わせで、3つの天気とも停電ゼロ！'
        : allWeather.cost > TOWN_BUDGET ? '予算をこえているよ。どれかを1つ小さくできるかな？'
        : '足りない天気がある。「この日の天気」をその天気にして、足りなくなる時間を見よう。'));
    const firstShort = run.periods.findIndex(period => period.unmet > 0);
    return {
      actual: firstShort < 0 ? 'none' : String(firstShort),
      map(index: number) {
        const period = run.periods[index];
        return { generated: `${period.generated}`, stored: `${period.stored}`, used: `${period.used}`, unmet: `${period.unmet}` };
      },
      cleared: allWeather ? allWeather.cleared : run.cleared,
      message: allWeatherMessage ?? `1日の発電 ${run.generated}、必要 ${run.demand}、家で使えた電気 ${run.demand - run.unmet}、ためきれず余った電気 ${run.wasted}（目もり）。`
        + `減らせたCO₂は ${run.co2Saved} ポイント。費用は ${run.cost} / ${TOWN_BUDGET} コイン。${outcome}`,
      show(index: number) {
        const period = run.periods[index];
        label.textContent = POWER_PERIODS[index];
        readout.textContent = [
          `入ってきた電気：パネルと風車 ${period.generated} ＋ 電池から ${period.fromBattery} ＝ ${period.generated + period.fromBattery}`,
          `行き先：家で使った ${period.used} ＋ 電池にためた ${period.toBattery} ＋ ためきれず余った ${period.wasted}`,
          `家に必要 ${period.demand} → 足りない ${period.unmet} ／ この時間のあとの電池の残り ${period.stored}（目もり）`,
        ].join("\n");
        scene({
          kind: 'town', ...plan, stored: period.stored, unmet: period.unmet, period: index,
          generated: period.generated, toBattery: period.toBattery, fromBattery: period.fromBattery,
        });
      },
    };
  };

  const prepareMeadow = () => {
    const start = { grass: count('grass'), rabbits: count('rabbits'), foxes: count('foxes') };
    const dryCheck = challenge() === 2 ? checkEcosystemDryDays(start) : null;
    const run = dryCheck ?? simulateEcosystemCycles({ ...start, rain: field('rain').value === 'dry' ? 'dry' : 'regular' });
    const last = run.history[run.history.length - 1];
    drawChart(root, run.history);
    const marker = root.querySelector('[data-chart-time]')!;
    const events = root.querySelector<HTMLElement>('[data-lab-events]');
    const dry = Boolean(dryCheck) || field('rain').value === 'dry';
    return {
      actual: run.firstZero ? run.firstZero.kind : 'none',
      map(index: number) {
        const now = run.history[index], before = run.history[Math.max(0, index - 1)];
        const text = (key: keyof MeadowPopulation, unit: string) => `${now[key]} ${unit}` + (index ? `（${signed(now[key] - before[key])}）` : '');
        return { grass: text('grass', '区画'), rabbits: text('rabbits', '匹'), foxes: text('foxes', '匹') };
      },
      cleared: run.cleared,
      message: `${ECOSYSTEM_TURNS}ターン後は草 ${last.grass} 区画、ウサギ ${last.rabbits} 匹、キツネ ${last.foxes} 匹。`
        + meadowOutcome(run, challenge(), dryCheck?.lastsLongRun ?? true),
      show(index: number) {
        const s = run.history[index];
        label.textContent = `${index} ターン`;
        readout.textContent = `草 ${s.grass} 区画 ／ ウサギ ${s.rabbits} 匹 ／ キツネ ${s.foxes} 匹`;
        if (events) events.textContent = index === 0 ? 'はじめの様子' : `このターン：${describeMeadowTurn(run.steps[index - 1])}`;
        marker.setAttribute('x1', String(chartX(index)));
        marker.setAttribute('x2', String(chartX(index)));
        scene({ kind: 'meadow', ...s, dry });
      },
    };
  };

  const prepare = lab === 'eco-power' ? prepareTown : prepareMeadow;
  let experiment = prepare();
  let timer: number | undefined;
  let tried = false;
  function show(index: number) {
    time.value = String(index);
    experiment.show(index);
    if (tried) showMap(root, experiment.map(index));
    time.setAttribute('aria-valuetext', label.textContent ?? '');
  }
  root.addEventListener('input', (event) => {
    window.clearInterval(timer);
    if (event.target === time) {
      show(time.valueAsNumber);
      return;
    }
    experiment = prepare();
    tried = false;
    show(0);
  });
  const stage = time.closest<HTMLElement>('.az-sim-stage');
  runButton.addEventListener('click', () => {
    window.clearInterval(timer);
    const saved = recordRun(experiment.cleared);
    result.textContent = experiment.message + (saved ? '' : ' この端末に記録を保存できませんでした。');
    guess?.compare(experiment.actual);
    tried = true;
    const end = Number(time.max);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // On narrow screens the picture sits above the controls; bring it back into view to watch the run.
    if (stage && stage.getBoundingClientRect().top < 0) stage.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    if (reduced) {
      show(end);
      return;
    }
    show(0);
    timer = window.setInterval(() => {
      if (!root.isConnected) return window.clearInterval(timer);
      show(time.valueAsNumber + 1);
      if (time.valueAsNumber === end) window.clearInterval(timer);
    }, lab === 'ecosystem' ? 450 : 700);
  });
  show(0);
}

function gardenTrial(requestedHeight: number, challenge: LabChallenge, rival: number) {
  const fence = GARDEN_FENCES[challenge];
  const { height, width, perimeter, area, cleared } = gardenWithFence(challenge, requestedHeight);
  const summary = `さく${fence} m・たて${height} m、横${width} m。面積${area} m²。`;
  const tip = cleared ? 'クリア！ 正方形でいちばん広くなったよ。'
    : `さくは${fence} mのまま。たてを1 mずつ変えて、面積がふえるほうをさがそう。`;
  return {
    actual: gardenGuess(area, rival), map: { height: `${height} m`, width: `${width} m`, area: `${area} m²` },
    cleared, summary, message: `周りは（${height}＋${width}）×2＝${perimeter} m。面積は${height}×${width}＝${area} m²。${tip}`,
  };
}

const DOWN_NAMES = { left: '左が下がる', right: '右が下がる', level: '水平' };

function leverTrial(root: HTMLElement, weights: number, arm: number) {
  const { left, right, down, cleared } = simulateLever(weights, arm);
  root.style.setProperty('--az-angle', down === 'level' ? '0deg' : down === 'left' ? '-12deg' : '12deg');
  const outcome = down === 'level' ? 'つり合ったよ。' : down === 'left' ? '左が下がったよ。' : '右が下がったよ。';
  const summary = `左 3×2＝${left}、右 ${weights}×${arm}＝${right}。${outcome}`;
  const tip = cleared ? 'クリア！ 右のおもりのほうが少ないね。'
    : down === 'level' ? '次は右を1こか2こにしてみよう。'
    : '右のかけ算の答えを、左と同じにできるかな？';
  return { actual: down, map: { plan: `${weights}×${arm}`, right: `${right}`, down: DOWN_NAMES[down] }, cleared, summary, message: summary + tip };
}

function leverTwoHookTrial(root: HTMLElement, weights: number, arm: number, weights2: number, arm2: number) {
  const { left, right, down, samePlace, cleared } = checkLeverTwoHooks({ weights, arm, weights2, arm2 });
  root.style.setProperty('--az-angle', down === 'level' ? '0deg' : down === 'left' ? '-12deg' : '12deg');
  const outcome = down === 'level' ? 'つり合ったよ。' : down === 'left' ? '左が下がったよ。' : '右が下がったよ。';
  const summary = `左 3×2＝${left}、右 ${weights}×${arm}＋${weights2}×${arm2}＝${right}。${outcome}`;
  const tip = samePlace ? '2つが同じ目もりにつるしてあるよ。ちがう目もりに分けてみよう。'
    : cleared ? 'クリア！ 2か所に分けても、右の「おもり×目もり」をたした数が左と同じならつり合うね。'
    : '右の2つのかけ算をたした答えを、左と同じにできるかな？';
  return { actual: down, map: { plan: `${weights}×${arm}＋${weights2}×${arm2}`, right: `${right}`, down: DOWN_NAMES[down] }, cleared, summary, message: summary + tip };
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

function townTrial(root: HTMLElement, savers: number, sorters: number, season: TownSeason, scene: ReturnType<typeof mountLabScene>) {
  const run = simulateTownSystems({ savers, sorters, season });
  const { water, waste, cleared } = run;
  scene({
    kind: 'flow', savers, sorters, dry: season === 'dry',
    outcome: { short: water.short, burned: waste.burned, recycled: waste.recycled, landfillAfterGoal: waste.landfillPerYear * TOWN_GOAL_YEARS / TOWN_LANDFILL_CAPACITY },
  });
  const text = (key: string, value: string) => {
    root.querySelector(`[data-flow="${key}"]`)!.textContent = value;
  };
  text('supply', `送れる ${water.supply}`);
  text('used', `使いたい ${water.used}`);
  text('river', `川へ ${water.cleanedToRiver}`);
  text('burned', `燃やす ${waste.burned}ふくろ`);
  text('recycled', `資源 ${waste.recycled}ふくろ`);
  text('years', `あと約${waste.landfillYears}年`);
  const bar = root.querySelector('[data-landfill]')!;
  const left = Math.min(1, waste.landfillYears / TOWN_LANDFILL_LONGEST_YEARS);
  bar.setAttribute('width', String(Math.round(Number(bar.getAttribute('data-landfill-full')) * left)));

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
  return {
    actual: townGuess(run, TOWN_GOAL_YEARS),
    map: {
      savers: `${savers}けん`, used: `${water.used}目もり`, short: `${water.short}目もり`,
      sorters: `${sorters}けん`, burned: `${waste.burned}ふくろ`, years: `約${waste.landfillYears}年`,
    },
    cleared, summary, message,
  };
}

const PATTERN_WORDS = {
  matches: { x: '正方形の数', xUnit: 'こ', y: 'マッチぼうの本数', yUnit: '本', name: 'マッチぼう' },
  water: { x: '水を入れた時間', xUnit: '分', y: '水の深さ', yUnit: 'cm', name: '水そう' },
} as const;
const SVG_NS = 'http://www.w3.org/2000/svg';

function drawMatches(group: Element, squares: number) {
  const side = 36;
  const left = (340 - squares * side) / 2;
  const top = 50;
  const stick = (x: number, y: number, vertical: boolean) => {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('transform', `translate(${x} ${y}) rotate(${vertical ? 90 : 0})`);
    g.innerHTML = '<rect x="3" y="-2.5" width="31" height="5" rx="2" fill="#d9a55b" stroke="#8a5a1c" stroke-width="0.8" />'
      + '<circle cx="31" cy="0" r="3.6" fill="#c2362b" />';
    group.append(g);
  };
  group.replaceChildren();
  for (let i = 0; i < squares; i++) {
    stick(left + i * side, top, false);
    stick(left + i * side, top + side, false);
  }
  for (let i = 0; i <= squares; i++) stick(left + i * side, top, true);
}

function initPatternLab(
  root: HTMLElement, result: HTMLElement, runButton: HTMLButtonElement,
  record: (lab: string, cleared: boolean) => boolean, show: ReturnType<typeof mountLabScene>,
) {
  const guess = root.querySelector<HTMLInputElement>('[name="guess"]')!;
  const guessResult = root.querySelector<HTMLElement>('[data-guess-result]')!;
  const sceneChoices = root.querySelectorAll<HTMLInputElement>('[name="scene"]');
  const amount = root.querySelector<HTMLInputElement>('[name="n"]')!;
  const ruleSelect = root.querySelector<HTMLSelectElement>('[name="rule"]')!;
  const proportional = root.querySelector<HTMLSelectElement>('[name="proportional"]')!;
  const answer = root.querySelector<HTMLElement>('[data-pattern-result]')!;
  const progress = root.querySelector<HTMLElement>('[data-pattern-progress]')!;
  const picture = root.querySelector<SVGElement>('[data-pattern-picture]')!;
  const [top, bottom] = Array.from(root.querySelectorAll<HTMLTableRowElement>('[data-pattern-table] tr'));
  const measured: Record<PatternScene, Set<number>> = { matches: new Set(), water: new Set() };
  const solved = new Set<PatternScene>();
  const scene = () => (root.querySelector<HTMLInputElement>('[name="scene"]:checked')?.value ?? 'matches') as PatternScene;

  const showProgress = () => {
    progress.textContent = '2つのきまりを見つけたらクリア：'
      + (Object.keys(PATTERN_WORDS) as PatternScene[])
        .map(key => `${PATTERN_WORDS[key].name} ${solved.has(key) ? '✓' : '…'}`).join('　');
  };

  const showTable = () => {
    const words = PATTERN_WORDS[scene()];
    const rows = [...measured[scene()]].sort((a, b) => a - b);
    top.replaceChildren(top.cells[0]);
    bottom.replaceChildren(bottom.cells[0]);
    top.cells[0].textContent = `${words.x}\n□（${words.xUnit}）`;
    bottom.cells[0].textContent = `${words.y}\n○（${words.yUnit}）`;
    for (const n of rows) {
      top.insertCell().textContent = String(n);
      bottom.insertCell().textContent = String(patternValue(scene(), n));
    }
    if (!rows.length) {
      top.insertCell().textContent = '？';
      bottom.insertCell().textContent = '？';
    }
  };

  const preview = () => {
    const key = scene();
    const n = amount.valueAsNumber;
    const words = PATTERN_WORDS[key];
    root.querySelector('[data-pattern-x]')!.textContent = words.x;
    root.querySelector('[data-pattern-guess-name]')!.textContent = words.y;
    show(key === 'matches' ? { kind: 'matches', squares: n } : { kind: 'water', depth: patternValue('water', n) });
    guess.value = '';
    guessResult.hidden = true;
    root.querySelector('[data-pattern-unit]')!.textContent = words.xUnit;
    root.querySelector('[data-reading="n"]')!.textContent = String(n);
    root.querySelectorAll<SVGGElement>('[data-scene]').forEach(g => {
      g.style.display = g.dataset.scene === key ? '' : 'none';
    });
    if (key === 'matches') {
      drawMatches(root.querySelector('[data-scene="matches"]')!, n);
      picture.setAttribute('aria-label', `正方形を${n}こ、横にならべたマッチぼう`);
    } else {
      const depth = patternValue('water', n);
      const water = root.querySelector('[data-water]')!;
      water.setAttribute('height', String(depth * 6));
      water.setAttribute('y', String(126 - depth * 6));
      root.querySelector('[data-stream]')!.setAttribute('height', String(104 - depth * 6));
      picture.setAttribute('aria-label', `水を${n}分入れた水そう`);
    }
    root.querySelector('[data-pattern-caption]')!.textContent = key === 'matches'
      ? 'となりの正方形とは、間の1本を同じマッチぼうで使うよ。'
      : 'じゃ口からは、いつも同じいきおいで水が出るよ。目もりで深さを読もう。';
  };

  const setScene = () => {
    ruleSelect.replaceChildren(new Option('えらんでね', ''),
      ...PATTERN_SCENES[scene()].rules.map(rule => new Option(`○＝${rule.label}`, rule.id)));
    proportional.value = '';
    answer.textContent = '';
    preview();
    showTable();
  };

  sceneChoices.forEach(choice => choice.addEventListener('change', setScene));
  amount.addEventListener('input', preview);
  runButton.addEventListener('click', () => {
    const key = scene();
    const n = amount.valueAsNumber;
    const words = PATTERN_WORDS[key];
    measured[key].add(n);
    showTable();
    const actual = patternValue(key, n);
    guessResult.hidden = guess.value === '';
    if (guess.value !== '') guessResult.replaceChildren(...comparison(`${guess.valueAsNumber}${words.yUnit}`, `${actual}${words.yUnit}`, guess.valueAsNumber === actual, '表'));
    const left = Math.max(0, 3 - measured[key].size);
    result.textContent = `${words.x}が${n}${words.xUnit}のとき、${words.y}は${patternValue(key, n)}${words.yUnit}。`
      + (left ? `ちがう数で、あと${left}回しらべよう。` : '表からきまりを見つけて、下でえらぼう。');
  });

  root.querySelector('[data-pattern-check]')!.addEventListener('click', () => {
    const key = scene();
    const words = PATTERN_WORDS[key];
    if (!ruleSelect.value || !proportional.value) {
      answer.textContent = '式と、2倍・3倍になるかどうかの両方をえらんでね。';
      return;
    }
    const check = checkPatternRule(key, [...measured[key]], ruleSelect.value as PatternRuleId, proportional.value === 'yes');
    if (check.status === 'correct') solved.add(key);
    const saved = record('pattern', solved.size === 2);
    const other = key === 'matches' ? 'water' : 'matches';
    answer.textContent = check.status === 'need-more'
      ? '表の数が少ないと、きまりを決められないよ。ちがう数で3回以上しらべよう。'
      : check.status === 'rule-wrong'
      ? `表の□が${check.row.n}のところを見て。式だと${check.row.predicted}${words.yUnit}だけど、本当は${check.row.actual}${words.yUnit}だよ。`
      : check.status === 'proportion-wrong'
      ? '式は合っているよ。□が2倍になる2つの数（たとえば2と4）をしらべて、○も2倍になっているかくらべよう。'
      : solved.size === 2
      ? 'クリア！ 2つのきまりを見つけたね。この2つのうち、比例しているのは水そうだよ。'
      : `正解！ 次は「${PATTERN_WORDS[other].name}」もしらべよう。`;
    if (!saved) answer.textContent += ' この端末に記録を保存できませんでした。';
    showProgress();
  });

  setScene();
  showProgress();
}
