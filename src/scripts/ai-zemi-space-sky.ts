// ABOUTME: Runs the 今日の空 pane of the space trip: a day, a city and an hour give the sun, the moon and their times.
// ABOUTME: Everything is worked out on the device; the scene asks this file where the sun and the moon stand.
import {
  CITIES, SEASONS, addDays, bodyDirection, clockText, hourInJapan, isValidDay, moonAngle, moonAt, moonDay, seasonDay, sunAt, sunDay,
  sunDeclination, todayInJapan, type City, type Day, type MoonDay, type SeasonId, type SkySpot, type SunDay,
} from './ai-zemi-sky-almanac';
import { moonPhase } from './ai-zemi-space-model';
import { drawPhaseDisc } from './ai-zemi-space-still';
import type { Vec3 } from './ai-zemi-space-math';

export interface SkyHelpers {
  rich: (el: HTMLElement, text: string) => void;
  say: (text: string) => void;
  /** Called after every change, so that the scene is drawn again. */
  changed: () => void;
  now?: () => Date;
}

export interface SkyMoment {
  day: Day; city: City; hour: number;
  sun: SkySpot & { dir: Vec3 }; moon: SkySpot & { dir: Vec3 };
  moonAngle: number; declination: number;
}

export interface SkyPane {
  playing: () => boolean;
  /** Moves the clock on while playing. */
  step: (seconds: number) => void;
  stop: () => void;
  moment: () => SkyMoment;
  describe: () => string;
  /** A short name for the moon at an angle, with ruby markup. */
  moonName: (angle: number) => string;
  sync: () => void;
}

const spot = (s: SkySpot) => ({ ...s, dir: bodyDirection(s.alt, s.az) as Vec3 });
const lengthText = (hours: number) => {
  const m = Math.round(hours * 60);
  return `${Math.floor(m / 60)}時間${m % 60}分`;
};
const iso = ({ year, month, day }: Day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const plain = (text: string) => text.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1');

/** "太った月" says too little on the days before the full moon. */
const moonName = (angle: number) => angle > 150 && angle < 168 ? 'もうすぐ{満月|まんげつ}' : moonPhase(angle).name.replace(/（.*）/, '');

const W = 320, H = 116, TOP = 8, FLOOR = 92;
const graphX = (hour: number) => (hour / 24) * W;
const graphY = (alt: number) => FLOOR - Math.max(-6, alt) / 90 * (FLOOR - TOP);

/** The sun's height through the day, with the longest and the shortest day of the year behind it. */
export function skyGraph(day: Day, city: City, hour: number): string {
  const hours = Array.from({ length: 49 }, (_, i) => i / 2);
  const path = (d: Day) => hours.map((h, i) => `${i ? 'L' : 'M'}${graphX(h).toFixed(1)} ${graphY(sunAt(d, h, city).alt).toFixed(1)}`).join('');
  const sun = sunAt(day, hour, city), { rise, set } = sunDay(day, city);
  const today = path(day), summer = seasonDay(day.year, 'summer'), winter = seasonDay(day.year, 'winter');
  const text = (x: number, y: number, t: string, cls = '', anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${t}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="太陽の高さのグラフ。日の出${clockText(rise)}、日の入り${clockText(set)}。夏至の日は高く、冬至の日は低い。">`
    + `<clipPath id="az-sky-up"><rect x="0" y="0" width="${W}" height="${FLOOR}"/></clipPath>`
    + `<g clip-path="url(#az-sky-up)"><path d="${today}L${W} ${FLOOR}L0 ${FLOOR}z" class="az-sky-day-area"/>`
    + `<path d="${path(summer)}" class="az-sky-summer"/><path d="${path(winter)}" class="az-sky-winter"/><path d="${today}" class="az-sky-curve"/></g>`
    + `<path d="M0 ${FLOOR}H${W}" class="az-sky-floor"/>`
    + [6, 12, 18].map(h => `<path d="M${graphX(h)} ${FLOOR}v4" class="az-sky-floor"/>${text(graphX(h), H - 6, `${h}時`)}`).join('')
    + text(graphX(12), graphY(sunAt(summer, 12, city).alt) + 13, '夏至', 'az-sky-summer-name')
    + text(graphX(12), graphY(sunAt(winter, 12, city).alt) + 13, '冬至', 'az-sky-winter-name')
    + `<circle cx="${graphX(hour).toFixed(1)}" cy="${graphY(sun.alt).toFixed(1)}" r="6" class="${sun.alt > -0.8 ? 'az-sky-sun' : 'az-sky-sun az-sky-sun--down'}"/></svg>`;
}

export function createSkyPane(root: HTMLElement, { rich, say, changed, now = () => new Date() }: SkyHelpers): SkyPane {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-az-sky-${name}]`)!;
  const dateInput = $<HTMLInputElement>('date'), timeInput = $<HTMLInputElement>('time'), citySelect = $<HTMLSelectElement>('city');
  const playButton = $<HTMLButtonElement>('play');
  let day = todayInJapan(now()), hour = Math.floor(hourInJapan(now()) * 4) / 4, playing = false;
  let city = CITIES.find(c => c.id === citySelect.value) ?? CITIES[0];
  let sun: SunDay, moon: MoonDay;

  const isToday = () => iso(day) === iso(todayInJapan(now()));
  const dayText = () => `${isToday() ? '今日（' : ''}${day.month}月${day.day}日${isToday() ? '）' : ''}`;

  /** A row of buttons that show a time and, when pressed, take the clock there. */
  function times(el: HTMLElement, list: Array<[string, number | null]>) {
    el.replaceChildren(...list.map(([name, at]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'az-sky-time';
      b.disabled = at === null;
      b.innerHTML = `<span></span><strong>${clockText(at)}</strong>`;
      rich(b.firstElementChild as HTMLElement, name);
      b.addEventListener('click', () => {
        playing = false;
        setHour(at!);
        say(`${name === '一番高い' ? '太陽が一番高くなるの' : plain(name)}は${clockText(at)}ごろ。${skyText()}`);
      });
      return b;
    }));
  }

  function skyText(): string {
    const { alt, az } = sunAt(day, hour, city);
    if (alt < -0.9) return '太陽は地平線の下にあるよ。';
    const where = az < 70 ? '北よりの東' : az < 110 ? '東' : az < 160 ? '南東' : az <= 200 ? '南' : az < 250 ? '南西' : az <= 290 ? '西' : '北よりの西';
    return `太陽は${where}の空、高さは約${Math.max(0, Math.round(alt))}度だよ。`;
  }

  /** Everything that depends on the day and the place. */
  function syncDay() {
    sun = sunDay(day, city);
    moon = moonDay(day, city);
    dateInput.value = iso(day);
    citySelect.value = city.id;
    times($('sun'), [['日の出', sun.rise], ['一番高い', sun.noon], ['日の入り', sun.set]]);
    const moonTimes: Array<[string, number | null]> = [['月の出', moon.rise], ['月の入り', moon.set]];
    times($('moon-times'), moonTimes.sort((a, b) => (a[1] ?? 99) - (b[1] ?? 99)));
    rich($('moon'), `${moonName(moon.angle)}。{月齢|げつれい}（{新月|しんげつ}からの日数）は約${moon.age.toFixed(1)}。`);
    const disc = $<HTMLCanvasElement>('disc'), ctx = disc.getContext?.('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      drawPhaseDisc(ctx, 64, 64, 60, moon.angle);
    }
    $('length').textContent = `昼の長さは${lengthText(sun.dayLength)}`;
    const seasons = SEASONS.map(s => ({ ...s, day: seasonDay(day.year, s.id) })).map(s => ({ ...s, length: sunDay(s.day, city).dayLength }));
    $('seasons').replaceChildren(...seasons.map(s => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'az-sky-season';
      b.dataset.azSkySeason = s.id;
      b.setAttribute('aria-pressed', String(iso(s.day) === iso(day)));
      b.innerHTML = `<span></span><i style="--k:${(s.length / 16).toFixed(3)}"></i><strong>${lengthText(s.length)}</strong>`;
      rich(b.firstElementChild as HTMLElement, `${s.name} ${s.day.month}/${s.day.day}`);
      b.addEventListener('click', () => {
        setDay(s.day);
        root.querySelector<HTMLElement>(`[data-az-sky-season="${s.id}"]`)?.focus({ preventScroll: true });
      });
      return b;
    }));
    syncHour();
  }

  function syncHour() {
    timeInput.value = String(hour);
    const text = clockText(hour);
    $('clock').textContent = text;
    timeInput.setAttribute('aria-valuetext', `${text}。${skyText()}`);
    playButton.textContent = playing ? '⏸' : '▶';
    playButton.setAttribute('aria-label', playing ? '時間を止める' : '時間をすすめる');
    $('graph').innerHTML = skyGraph(day, city, hour);
  }

  function setHour(next: number) {
    hour = Math.max(0, Math.min(24, next));
    syncHour();
    changed();
  }
  function setDay(next: Day) {
    if (!isValidDay(next)) { dateInput.value = iso(day); return; }
    day = next;
    syncDay();
    say(`${dayText()}の${city.name}。日の出${clockText(sun.rise)}、日の入り${clockText(sun.set)}ごろだよ。`);
    changed();
  }

  root.querySelectorAll<HTMLButtonElement>('[data-az-sky-step]').forEach(b => {
    b.addEventListener('click', () => setDay(addDays(day, Number(b.dataset.azSkyStep))));
  });
  $('today').addEventListener('click', () => {
    playing = false;
    hour = Math.floor(hourInJapan(now()) * 4) / 4;
    setDay(todayInJapan(now()));
  });
  // Typing a year passes through years like 0002, so nothing is said until the date is a real one.
  dateInput.addEventListener('change', () => {
    const [year, month, date] = dateInput.value.split('-').map(Number), next = { year, month, day: date };
    if (isValidDay(next)) setDay(next);
  });
  dateInput.addEventListener('blur', () => { dateInput.value = iso(day); });
  citySelect.addEventListener('change', () => {
    city = CITIES.find(c => c.id === citySelect.value) ?? city;
    setDay(day);
  });
  timeInput.addEventListener('input', () => { playing = false; setHour(Number(timeInput.value)); });
  timeInput.addEventListener('change', () => say(`${clockText(hour)}。${skyText()}`));
  playButton.addEventListener('click', () => {
    playing = !playing;
    if (playing && hour >= 24) hour = 0;
    setHour(hour);
    if (!playing) say(`${clockText(hour)}。${skyText()}`);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-az-sky-guess]').forEach(b => {
    b.addEventListener('click', () => {
      const high = (id: SeasonId) => Math.round(sunDay(seasonDay(day.year, id), city).noonHeight);
      const facts = `${city.name}では、一番高いときの太陽の高さは{夏至|げし}の日が約${high('summer')}度、{冬至|とうじ}の日が約${high('winter')}度。{冬至|とうじ}のころは太陽の通り道が低く、昼も短いよ。`;
      rich($('guess-result'), b.dataset.azSkyGuess === 'lower' ? `⭕ そのとおり！ ${facts}` : '△ 下の「季節でくらべる」で{夏至|げし}と{冬至|とうじ}をおして、グラフの高さをくらべてみよう。');
    });
  });
  syncDay();

  return {
    playing: () => playing,
    step(seconds) {
      if (!playing) return;
      hour = Math.min(24, hour + seconds * 1.6);
      if (hour >= 24) playing = false;
      syncHour();
    },
    stop() { playing = false; syncHour(); },
    moment: () => ({
      day, city, hour, sun: spot(sunAt(day, hour, city)), moon: spot(moonAt(day, hour, city)),
      moonAngle: moonAngle(day, hour), declination: sunDeclination(day),
    }),
    describe() {
      const m = moonAt(day, hour, city);
      return `${dayText()}の${city.name}の空。時刻は${clockText(hour)}。${skyText()}月は${m.alt > 0 ? `空に出ていて、高さは約${Math.round(m.alt)}度` : 'まだ見えない'}。`;
    },
    moonName,
    sync: syncDay,
  };
}
