// ABOUTME: Works out sunrise, sunset, moonrise, moonset and the moon's age for a day and a place, on the device alone.
// ABOUTME: Short series after Meeus "Astronomical Algorithms"; within one minute of the 国立天文台 tables (see the tests).

export interface Day { year: number; month: number; day: number }
export interface Place { lat: number; lon: number }
export interface City extends Place { id: string; name: string }

/** Prefectural capitals and other large cities, from north to south. */
export const CITIES: City[] = [
  { id: 'sapporo', name: '札幌', lat: 43.06, lon: 141.35 },
  { id: 'sendai', name: '仙台', lat: 38.27, lon: 140.87 },
  { id: 'niigata', name: '新潟', lat: 37.92, lon: 139.04 },
  { id: 'tokyo', name: '東京', lat: 35.66, lon: 139.74 },
  { id: 'nagoya', name: '名古屋', lat: 35.18, lon: 136.91 },
  { id: 'osaka', name: '大阪', lat: 34.69, lon: 135.5 },
  { id: 'hiroshima', name: '広島', lat: 34.39, lon: 132.46 },
  { id: 'fukuoka', name: '福岡', lat: 33.59, lon: 130.4 },
  { id: 'kagoshima', name: '鹿児島', lat: 31.6, lon: 130.55 },
  { id: 'naha', name: '那覇', lat: 26.21, lon: 127.68 },
];

const { sin, cos, tan, asin, atan2, floor, abs, PI } = Math;
const RAD = PI / 180;
const turn = (deg: number) => ((deg % 360) + 360) % 360;
/** The same angle between -180 and 180. */
const signed = (deg: number) => turn(deg + 180) - 180;

// ---------- Days, always in Japan's time ----------

export const YEARS = { min: 2000, max: 2050 };
const JST = 9;
const utc = ({ year, month, day }: Day) => Date.UTC(year, month - 1, day);
const fromUtc = (ms: number): Day => {
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};
export const todayInJapan = (now = new Date()): Day => fromUtc(now.getTime() + JST * 3600e3);
/** The time of day in Japan, in hours. */
export const hourInJapan = (now = new Date()): number => ((now.getTime() / 3600e3 + JST) % 24 + 24) % 24;
export const addDays = (day: Day, n: number): Day => fromUtc(utc(day) + n * 86400e3);
export const daysBetween = (a: Day, b: Day): number => Math.round((utc(b) - utc(a)) / 86400e3);
export function isValidDay(day: Day): boolean {
  if (!(day.year >= YEARS.min && day.year <= YEARS.max)) return false;
  const same = fromUtc(utc(day));
  return same.year === day.year && same.month === day.month && same.day === day.day;
}

export function clockText(hours: number | null): string {
  if (hours === null) return 'なし';
  const m = Math.round(hours * 60);
  return `${floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

// ---------- Where the sun and the moon are ----------

/** Days since noon of 1 January 2000 (UT) for an hour of a day in Japan. */
const daysSince2000 = (day: Day, hour: number) => utc(day) / 86400e3 - 10957.5 + (hour - JST) / 24;
/** The Earth's turning runs about 70 seconds behind the even time the series are made for. */
const centuries = (d: number) => (d + 70 / 86400) / 36525;

interface Spot { lon: number; lat: number; distance: number }

function sunSpot(t: number): Spot {
  const m = (357.52911 + 35999.05029 * t) * RAD;
  const centre = (1.914602 - 0.004817 * t) * sin(m) + 0.019993 * sin(2 * m) + 0.000289 * sin(3 * m);
  const node = (125.04 - 1934.136 * t) * RAD;
  return {
    lon: turn(280.46646 + 36000.76983 * t + centre - 0.00569 - 0.00478 * sin(node)), lat: 0,
    distance: 1.00014 - 0.01671 * cos(m) - 0.00014 * cos(2 * m),
  };
}

// Multiples of D, M, M', F and the size of the term: longitude and latitude in 1e-6 degrees, distance in metres.
const MOON_LON: Array<[number, number, number, number, number]> = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618], [0, 1, 0, 0, -185116],
  [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066], [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758],
  [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720], [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528],
  [0, 0, 1, -2, 10980], [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036], [2, 0, 2, 0, 3994],
];
const MOON_LAT: Array<[number, number, number, number, number]> = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200],
];
const MOON_DISTANCE: Array<[number, number, number, number, number]> = [
  [0, 0, 1, 0, -20905355], [2, 0, -1, 0, -3699111], [2, 0, 0, 0, -2955968], [0, 0, 2, 0, -569925],
  [2, 0, -2, 0, 246158], [2, -1, 0, 0, -204586], [2, 0, 1, 0, -170733], [2, -1, -1, 0, -152138],
];

function moonSpot(t: number): Spot {
  const mean = 218.3164477 + 481267.88123421 * t;
  const d = (297.8501921 + 445267.1114034 * t) * RAD, m = (357.5291092 + 35999.0502909 * t) * RAD;
  const p = (134.9633964 + 477198.8675055 * t) * RAD, f = (93.272095 + 483202.0175233 * t) * RAD;
  const slow = 1 - 0.002516 * t;
  const sum = (terms: typeof MOON_LON, wave: (x: number) => number) => {
    let total = 0;
    for (const [i, j, k, l, size] of terms) total += size * (j ? slow : 1) * wave(i * d + j * m + k * p + l * f);
    return total;
  };
  const node = (125.04 - 1934.136 * t) * RAD;
  return {
    lon: turn(mean + sum(MOON_LON, sin) / 1e6 - 0.00478 * sin(node)), lat: sum(MOON_LAT, sin) / 1e6,
    distance: 385000.56 + sum(MOON_DISTANCE, cos) / 1e3,
  };
}

export interface SkySpot { alt: number; az: number }

/** Height above the horizon and direction (north 0, east 90) seen from the middle of the Earth. */
function lookAt(spot: Spot, d: number, { lat, lon }: Place): SkySpot & { hourAngle: number } {
  const t = centuries(d), tilt = (23.439291 - 0.0130042 * t + 0.00256 * cos((125.04 - 1934.136 * t) * RAD)) * RAD;
  const l = spot.lon * RAD, b = spot.lat * RAD, p = lat * RAD;
  const ra = atan2(sin(l) * cos(tilt) - tan(b) * sin(tilt), cos(l));
  const dec = asin(sin(b) * cos(tilt) + cos(b) * sin(tilt) * sin(l));
  const h = signed(280.46061837 + 360.98564736629 * d + lon - ra / RAD) * RAD;
  return {
    alt: asin(sin(p) * sin(dec) + cos(p) * cos(dec) * cos(h)) / RAD,
    az: turn(atan2(sin(h), cos(h) * sin(p) - tan(dec) * cos(p)) / RAD + 180),
    hourAngle: h / RAD,
  };
}

// The air lifts everything on the horizon by about 35'8".
const LIFT = 0.5856;
/** Height of the sun's upper edge, and of the middle of the moon, above the visible horizon: the same rules as 国立天文台. */
const sunEdge = (day: Day, hour: number, place: Place) => {
  const d = daysSince2000(day, hour), spot = sunSpot(centuries(d));
  return lookAt(spot, d, place).alt + LIFT + 0.26656 / spot.distance;
};
const moonMiddle = (day: Day, hour: number, place: Place) => {
  const d = daysSince2000(day, hour), spot = moonSpot(centuries(d));
  return lookAt(spot, d, place).alt + LIFT - asin(6378.14 / spot.distance) / RAD;
};

/** The hour between a and b at which f changes sign. */
function crossing(f: (hour: number) => number, a: number, b: number): number {
  const up = f(a) < 0;
  for (let i = 0; i < 18; i += 1) {
    const mid = (a + b) / 2;
    if (f(mid) < 0 === up) a = mid; else b = mid;
  }
  return (a + b) / 2;
}

/** First rise and first set within a day; null when there is none, which happens to the moon about once a month. */
function riseAndSet(f: (hour: number) => number): { rise: number | null; set: number | null } {
  let rise: number | null = null, set: number | null = null, before = f(0);
  for (let h = 0.5; h <= 24; h += 0.5) {
    const now = f(h);
    if (before < 0 && now >= 0) rise ??= crossing(f, h - 0.5, h);
    if (before >= 0 && now < 0) set ??= crossing(f, h - 0.5, h);
    before = now;
  }
  return { rise, set };
}

export interface SunDay { rise: number | null; set: number | null; noon: number; noonHeight: number; dayLength: number }

/** Hours in Japan's time. In Japan the sun rises and sets every day. */
export function sunDay(day: Day, place: Place): SunDay {
  const { rise, set } = riseAndSet(h => sunEdge(day, h, place));
  const angle = (h: number) => { const d = daysSince2000(day, h); return lookAt(sunSpot(centuries(d)), d, place).hourAngle; };
  const noon = crossing(angle, 9, 15);
  return { rise, set, noon, noonHeight: sunAt(day, noon, place).alt, dayLength: rise !== null && set !== null ? set - rise : 0 };
}

/** Where the sun stands at an hour. Close to the horizon the air lifts it a little. */
export function sunAt(day: Day, hour: number, place: Place): SkySpot {
  const d = daysSince2000(day, hour), { alt, az } = lookAt(sunSpot(centuries(d)), d, place);
  return { alt: lifted(alt), az };
}
export function moonAt(day: Day, hour: number, place: Place): SkySpot {
  const d = daysSince2000(day, hour), spot = moonSpot(centuries(d)), { alt, az } = lookAt(spot, d, place);
  return { alt: lifted(alt - asin(6378.14 / spot.distance) / RAD * cos(alt * RAD)), az };
}
const lifted = (alt: number) => alt < -1 ? alt : alt + 0.0167 / tan((alt + 7.31 / (alt + 4.4)) * RAD);

/** How far north of the equator the sun stands, in degrees: +23.4 in June, -23.4 in December. */
export function sunDeclination(day: Day, hour = 12): number {
  const t = centuries(daysSince2000(day, hour));
  return asin(sin(23.439291 * RAD) * sin(sunSpot(t).lon * RAD)) / RAD;
}

/** Turns the star map to the sky over a place, in hours. */
export function siderealHours(day: Day, hour: number, place: Place): number {
  return turn(280.46061837 + 360.98564736629 * daysSince2000(day, hour) + place.lon) / 15;
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: Array<{ id: SeasonId; name: string; lon: number }> = [
  { id: 'spring', name: '{春分|しゅんぶん}', lon: 0 }, { id: 'summer', name: '{夏至|げし}', lon: 90 },
  { id: 'autumn', name: '{秋分|しゅうぶん}', lon: 180 }, { id: 'winter', name: '{冬至|とうじ}', lon: 270 },
];
/** The day in a year on which the sun reaches the point that starts a season. */
export function seasonDay(year: number, id: SeasonId): Day {
  const { lon } = SEASONS.find(s => s.id === id)!;
  let day: Day = { year, month: 3 + lon / 30, day: 18 };
  const left = (d: Day) => signed(lon - sunSpot(centuries(daysSince2000(d, 24))).lon);
  while (left(day) > 0) day = addDays(day, 1);
  return day;
}

/** How far the moon has moved ahead of the sun: 0 new, 90 first half, 180 full, 270 last half. */
export function moonAngle(day: Day, hour: number): number {
  const t = centuries(daysSince2000(day, hour));
  return turn(moonSpot(t).lon - sunSpot(t).lon);
}

export interface MoonDay { rise: number | null; set: number | null; age: number; angle: number }

/** Rise and set, and the age (days since the new moon) and angle at noon. */
export function moonDay(day: Day, place: Place): MoonDay {
  const { rise, set } = riseAndSet(h => moonMiddle(day, h, place));
  const angle = moonAngle(day, 12);
  // Walk back to the last new moon; the moon gains about 12.19 degrees a day on the sun.
  let age = angle / 12.1907;
  for (let i = 0; i < 6; i += 1) {
    const left = signed(moonAngle(day, 12 - age * 24));
    age += left / 12.1907;
    if (abs(left) < 1e-4) break;
  }
  // On the day of the new moon the closest one may still be a few hours ahead.
  if (age < 0) age += 29.53;
  return { rise, set, age, angle };
}

/** A unit vector in the ground scene: east +x, up +y, south +z. */
export function bodyDirection(alt: number, az: number): [number, number, number] {
  const a = alt * RAD, z = az * RAD;
  return [cos(a) * sin(z), sin(a), -cos(a) * cos(z)];
}
