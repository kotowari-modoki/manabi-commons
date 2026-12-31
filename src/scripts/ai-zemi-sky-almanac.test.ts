// ABOUTME: Checks the sunrise, sunset, moonrise, moonset and moon age against the tables published by 国立天文台.
// ABOUTME: Also checks the calendar helpers, which always count days in Japan whatever the device is set to.
import { describe, expect, it } from 'vitest';
import {
  CITIES, seasonDay, siderealHours, sunDeclination, addDays, bodyDirection, clockText, daysBetween, isValidDay, moonDay, sunAt, sunDay, todayInJapan, type Day,
} from './ai-zemi-sky-almanac';

// 国立天文台 暦計算室「各地のこよみ」2026年 https://eco.mtk.nao.ac.jp/koyomi/dni/ (read on 2026-12-23).
// Month-day, sunrise, noon, sunset, height of the noon sun, moonrise, moonset, moon age at noon. "-" is a day without one.
const PUBLISHED = [
  {
    name: '根室', lat: 43.3333, lon: 145.5833,
    rows: [
      '03-08 5:43 11:28 17:15 41.8 22:35 7:19 18.6',
      '03-21 5:20 11:25 17:31 46.9 6:01 20:21 2.1',
      '06-21 3:37 11:19 19:02 70.1 10:31 22:58 6.0',
      '06-28 3:39 11:21 19:02 70.0 18:04 1:31 13.0',
      '09-08 4:49 11:15 17:41 52.4 0:48 16:12 26.4',
      '09-22 5:04 11:11 17:16 47.0 15:16 - 11.0',
      '12-08 6:37 11:09 15:42 24.0 6:00 14:34 28.8',
      '12-22 6:47 11:16 15:45 23.3 13:32 4:35 13.1',
    ],
  },
  {
    name: '東京', lat: 35.6581, lon: 139.7414,
    rows: [
      '03-08 6:02 11:52 17:42 49.4 22:36 8:02 18.6',
      '03-21 5:44 11:48 17:53 54.6 6:37 20:29 2.1',
      '06-21 4:25 11:43 19:00 77.8 10:58 23:22 6.0',
      '06-28 4:27 11:44 19:01 77.6 17:56 2:25 13.0',
      '09-08 5:18 11:39 17:59 60.1 1:37 16:16 26.4',
      '09-22 5:29 11:34 17:39 54.7 15:19 0:34 11.0',
      '12-08 6:38 11:33 16:28 31.7 5:56 15:28 28.8',
      '12-22 6:47 11:39 16:32 30.9 14:24 4:33 13.1',
    ],
  },
  {
    name: '京都のあたり', lat: 35.0167, lon: 135.7500,
    rows: [
      '03-08 6:18 12:08 17:58 50.1 22:51 8:20 18.6',
      '03-21 6:00 12:04 18:09 55.2 6:54 20:44 2.1',
      '06-21 4:43 11:59 19:14 78.4 11:15 23:39 6.0',
      '06-28 4:45 12:00 19:15 78.3 18:10 2:44 13.0',
      '09-08 5:34 11:55 18:15 60.7 1:55 16:31 26.4',
      '09-22 5:45 11:50 17:55 55.3 15:34 0:52 11.0',
      '12-08 6:52 11:49 16:45 32.3 6:11 15:46 28.8',
      '12-22 7:01 11:55 16:50 31.6 14:43 4:48 13.1',
    ],
  },
  {
    name: '鹿児島', lat: 31.6000, lon: 130.5500,
    rows: [
      '03-08 6:37 12:29 18:21 53.5 23:04 8:48 18.6',
      '03-21 6:21 12:25 18:30 58.6 7:20 21:00 2.1',
      '06-21 5:13 12:20 19:26 81.8 11:37 - 6.0',
      '06-28 5:15 12:21 19:27 81.7 18:20 3:17 13.0',
      '09-08 5:57 12:16 18:33 64.1 2:26 16:45 26.4',
      '09-22 6:06 12:11 18:15 58.7 15:47 1:23 11.0',
      '12-08 7:05 12:10 17:14 35.7 6:22 16:19 28.8',
      '12-22 7:13 12:16 17:19 35.0 15:15 5:00 13.1',
    ],
  },
];

const minutes = (text: string) => { const [h, m] = text.split(':').map(Number); return h * 60 + m; };
const off = (hours: number | null, text: string) => {
  if (text === '-') return hours === null || hours * 60 < 1 || hours * 60 > 1439 ? 0 : Infinity;
  return hours === null ? Infinity : Math.abs(Math.round(hours * 60) - minutes(text));
};

describe.each(PUBLISHED)('the sky of  in 2026', ({ lat, lon, rows }) => {
  it.each(rows)('%s', (row) => {
    const [date, sunrise, noon, sunset, height, moonrise, moonset, age] = row.split(' ');
    const [month, day] = date.split('-').map(Number), when: Day = { year: 2026, month, day };
    const sun = sunDay(when, { lat, lon }), moon = moonDay(when, { lat, lon });
    expect(off(sun.rise, sunrise)).toBeLessThanOrEqual(1);
    expect(off(sun.noon, noon)).toBeLessThanOrEqual(1);
    expect(off(sun.set, sunset)).toBeLessThanOrEqual(1);
    expect(Math.abs(sun.noonHeight - Number(height))).toBeLessThan(0.1);
    expect(off(moon.rise, moonrise)).toBeLessThanOrEqual(1);
    expect(off(moon.set, moonset)).toBeLessThanOrEqual(1);
    expect(Math.abs(moon.age - Number(age))).toBeLessThan(0.11);
  });
});

describe('the shape of the moon', () => {
  const tokyo = CITIES.find(c => c.id === 'tokyo')!;
  it('is new, half and full on the published days', () => {
    // 朔 6/15 11:54, 上弦 6/22 6:55, 望 12/24 10:28 (JST), 国立天文台.
    const angle = (month: number, day: number) => moonDay({ year: 2026, month, day }, tokyo).angle;
    expect(Math.abs(((angle(6, 15) + 180) % 360) - 180)).toBeLessThan(1);
    expect(Math.abs(angle(6, 22) - 90)).toBeLessThan(4);
    expect(Math.abs(angle(12, 24) - 180)).toBeLessThan(2);
  });
});

describe('the sun through the day and the year', () => {
  const tokyo = CITIES.find(c => c.id === 'tokyo')!;
  const day = (month: number, date: number) => sunDay({ year: 2026, month, day: date }, tokyo);

  it('is up longest in June and shortest in December', () => {
    expect(day(6, 21).dayLength).toBeGreaterThan(14.5);
    expect(day(12, 22).dayLength).toBeLessThan(9.8);
    expect(day(3, 21).dayLength).toBeCloseTo(12.1, 0);
  });

  it('climbs from the east, stands highest in the south at noon, and sinks in the west', () => {
    const when = { year: 2026, month: 3, day: 21 }, { rise, noon, set } = sunDay(when, tokyo);
    const [morning, midday, evening] = [rise, noon, set].map(h => sunAt(when, h!, tokyo));
    expect(morning.az).toBeGreaterThan(85); expect(morning.az).toBeLessThan(95);
    expect(midday.az).toBeCloseTo(180, 0);
    expect(evening.az).toBeGreaterThan(265); expect(evening.az).toBeLessThan(275);
    expect(sunAt(when, noon - 2, tokyo).alt).toBeLessThan(midday.alt);
    expect(sunAt(when, 0, tokyo).alt).toBeLessThan(-30);
  });

  it('finds the days that start the seasons', () => {
    // 国立天文台 暦要項: 2026 春分 3/20, 夏至 6/21, 秋分 9/23, 冬至 12/22; 2027 春分 3/21, 夏至 6/21, 秋分 9/23, 冬至 12/22.
    const days = (year: number) => (['spring', 'summer', 'autumn', 'winter'] as const)
      .map(id => seasonDay(year, id)).map(d => `${d.month}/${d.day}`).join(' ');
    expect(days(2026)).toBe('3/20 6/21 9/23 12/22');
    expect(days(2027)).toBe('3/21 6/21 9/23 12/22');
    expect(sunDeclination(seasonDay(2026, 'summer'))).toBeCloseTo(23.44, 1);
    expect(sunDeclination(seasonDay(2026, 'winter'))).toBeCloseTo(-23.44, 1);
  });

  it('turns the stars to the hour: Orion is high in the south around 22時 in the middle of January', () => {
    // Betelgeuse has a right ascension of 5.9 hours, so it is due south when the sidereal time is the same.
    expect(Math.abs(siderealHours({ year: 2026, month: 1, day: 15 }, 22, tokyo) - 5.9)).toBeLessThan(0.3);
  });

  it('points at the sky with south toward +z and east toward +x, like the star scene', () => {
    expect(bodyDirection(0, 90)[0]).toBeCloseTo(1);
    expect(bodyDirection(0, 180)[2]).toBeCloseTo(1);
    expect(bodyDirection(90, 0)[1]).toBeCloseTo(1);
  });
});

describe('days', () => {
  it('are counted in Japan', () => {
    expect(todayInJapan(new Date('2026-12-22T14:59:00Z'))).toEqual({ year: 2026, month: 12, day: 22 });
    expect(todayInJapan(new Date('2026-12-22T15:00:00Z'))).toEqual({ year: 2026, month: 12, day: 23 });
  });

  it('move across months and leap days', () => {
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(addDays({ year: 2028, month: 2, day: 28 }, 1)).toEqual({ year: 2028, month: 2, day: 29 });
    expect(daysBetween({ year: 2026, month: 12, day: 23 }, { year: 2027, month: 1, day: 1 })).toBe(9);
  });

  it('must exist and lie in the years the sums are good for', () => {
    expect(isValidDay({ year: 2026, month: 2, day: 29 })).toBe(false);
    expect(isValidDay({ year: 2028, month: 2, day: 29 })).toBe(true);
    expect(isValidDay({ year: 1800, month: 1, day: 1 })).toBe(false);
    expect(isValidDay({ year: NaN, month: 1, day: 1 })).toBe(false);
  });

  it('are shown as hours and minutes', () => {
    expect(clockText(6.7833)).toBe('6:47');
    expect(clockText(16.9999)).toBe('17:00');
    expect(clockText(null)).toBe('なし');
  });
});

describe('the cities', () => {
  it('cover Japan from north to south, each once', () => {
    expect(new Set(CITIES.map(c => c.id)).size).toBe(CITIES.length);
    for (const c of CITIES) {
      expect(c.lat).toBeGreaterThan(24); expect(c.lat).toBeLessThan(46);
      expect(c.lon).toBeGreaterThan(122); expect(c.lon).toBeLessThan(146);
    }
    expect(CITIES.map(c => c.lat)).toEqual([...CITIES.map(c => c.lat)].sort((a, b) => b - a));
  });
});
