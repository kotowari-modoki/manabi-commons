// ABOUTME: Builds the AI Zemi explorer avatar and companion pet as a soft, rounded SVG.
// ABOUTME: Hats, outfits, held items and pets are separate layers so shop items change the look.
import { SHOP_ITEM_MAP } from './ai-zemi-core';

export interface AvatarEquipped {
  hat: string | null;
  outfit: string;
  item: string | null;
}

const SKIN = '#ffdfc4';
const SKIN_SHADE = '#f7bd9c';
const HAIR = '#7b4a30';
const HAIR_LIGHT = '#935c3d';
const INK = '#170d1a';
const BLUSH = '#ff9f9f';

const OUTFITS: Record<string, { main: string; shade: string; trim: string; extra: string }> = {
  starter: {
    main: '#14b8a6', shade: '#0f9488', trim: '#ccfbf1',
    extra: '<path d="M0 109l2.4 4.8 5.3.8-3.8 3.7.9 5.3L0 121.1l-4.8 2.5.9-5.3-3.8-3.7 5.3-.8z" fill="#fde047"/>',
  },
  'outfit-lab': {
    main: '#f8fafc', shade: '#e2e8f0', trim: '#38bdf8',
    extra: '<path d="M0 104v28" stroke="#94a3b8" stroke-width="1"/>'
      + '<circle cx="3.6" cy="108" r="1.4" fill="#38bdf8"/><circle cx="3.8" cy="116" r="1.4" fill="#38bdf8"/><circle cx="4" cy="124" r="1.4" fill="#38bdf8"/>'
      + '<rect x="8.5" y="116" width="9" height="8" rx="2" fill="#dbeafe" stroke="#b6c7dd" stroke-width=".8"/>'
      + '<rect x="12" y="111" width="2.2" height="8" rx="1" fill="#f43f5e"/>',
  },
  'outfit-nature': {
    main: '#22a35a', shade: '#15803d', trim: '#fde68a',
    extra: '<path d="M0 104v28" stroke="#15803d" stroke-width="1.4"/>'
      + [-16.5, 7].map(x => `<rect x="${x}" y="115" width="9.5" height="9" rx="2.2" fill="#facc15"/><rect x="${x - 0.4}" y="114" width="10.3" height="3.4" rx="1.6" fill="#d99a10"/>`).join(''),
  },
  'outfit-star': {
    main: '#4f46e5', shade: '#4338ca', trim: '#fde047',
    extra: '<circle cx="-11" cy="109" r="1.6" fill="#fef9c3"/><circle cx="14" cy="125" r="1.4" fill="#fef9c3"/>'
      + '<circle cx="-9" cy="124" r="1.4" fill="#fef9c3"/><circle cx="-3" cy="116" r="1.2" fill="#fef9c3"/>'
      + '<path d="M7 106l2.1 4.2 4.6.7-3.3 3.2.8 4.6L7 116.5l-4.2 2.2.8-4.6-3.3-3.2 4.6-.7z" fill="#fde047"/>',
  },
};

const HATS: Record<string, { back?: string; front: string }> = {
  'hat-explorer': {
    front: '<path d="M-39 45C-41 6 41 6 39 45z" fill="#4b93fb"/>'
      + '<path d="M-39 41.5Q0 35 39 41.5L38.5 47Q0 40 -38.5 47z" fill="#2563eb"/>'
      + '<path d="M-26 44Q0 37 26 44Q0 53 -26 44z" fill="#2563eb"/>'
      + '<ellipse cx="0" cy="15" rx="4" ry="2.8" fill="#facc15"/>'
      + '<path d="M0 21.5l2.3 4.7 5.2.7-3.8 3.6.9 5.2L0 33.2l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" fill="#facc15"/>',
  },
  'hat-leaf': {
    front: '<path d="M-38 45C-38 6 38 6 38 45z" fill="#4ccb74"/>'
      + '<ellipse cx="0" cy="44" rx="46" ry="4.6" fill="#22a559"/>'
      + '<path d="M0 16V8" stroke="#22a559" stroke-width="3.4" stroke-linecap="round"/>'
      + '<path d="M0 9C-3 0-14-3-20 1C-16 9-8 12 0 9zM0 9C3 0 14-3 20 1C16 9 8 12 0 9z" fill="#a3eeb4"/>',
  },
  'hat-space': {
    back: '<circle cx="0" cy="58" r="46" fill="#e8edff"/>'
      + '<rect x="-50" y="49" width="8" height="19" rx="4" fill="#a5b4fc"/><rect x="42" y="49" width="8" height="19" rx="4" fill="#a5b4fc"/>',
    front: '<circle cx="0" cy="60" r="39" fill="none" stroke="#a5b4fc" stroke-width="8"/>'
      + '<path d="M-33 39a39 39 0 0 1 13-13" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none"/>'
      + '<path d="M0 13V6" stroke="#a5b4fc" stroke-width="3"/>'
      + '<path d="M0-5l2.2 4.4 4.9.7-3.5 3.4.8 4.8L0 6l-4.4 2.3.8-4.8-3.5-3.4 4.9-.7z" fill="#fde047"/>',
  },
};

const ITEMS: Record<string, string> = {
  'item-loupe': '<path d="M-37 128V112" stroke="#92400e" stroke-width="4.6" stroke-linecap="round"/>'
    + '<circle cx="-37" cy="103" r="9.5" fill="#bae6fd" fill-opacity="0.75" stroke="#334155" stroke-width="3.2"/>'
    + '<path d="M-42 100a6 6 0 0 1 5-3" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
  'item-compass': '<circle cx="-36" cy="119" r="10" fill="#fef3c7" stroke="#d08a1d" stroke-width="3"/>'
    + '<path d="M-36 111l2.6 8h-5.2z" fill="#ef4444"/><path d="M-36 127l2.6-8h-5.2z" fill="#64748b"/>',
  'item-tablet': '<rect x="-47" y="103" width="20" height="26" rx="3.5" fill="#1e293b"/>'
    + '<rect x="-44.5" y="105.5" width="15" height="21" rx="1.5" fill="#7dd3fc"/>'
    + '<rect x="-42.4" y="118" width="3" height="6" rx=".6" fill="#2563eb"/><rect x="-38.5" y="114" width="3" height="10" rx=".6" fill="#22c55e"/>'
    + '<rect x="-34.6" y="110" width="3" height="14" rx=".6" fill="#f97316"/>',
};

/** Large eyes with a coloured lower half and two highlights, the same as the 3D models. */
function eyes(cy: number, rx: number, ry: number, gap: number, iris: string): string {
  return `<g class="az-av-eyes">${[-1, 1].map((side) => {
    const x = side * gap;
    return `<ellipse cx="${x}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${INK}"/>`
      + `<ellipse cx="${x}" cy="${cy + ry * 0.42}" rx="${rx * 0.7}" ry="${ry * 0.45}" fill="${iris}"/>`
      + `<ellipse cx="${x + rx * 0.28}" cy="${cy - ry * 0.38}" rx="${rx * 0.4}" ry="${ry * 0.36}" fill="#fff"/>`
      + `<circle cx="${x - rx * 0.34}" cy="${cy + ry * 0.4}" r="${rx * 0.2}" fill="#fff"/>`;
  }).join('')}</g>`;
}
const cheeks = (x: number, y: number, rx: number, ry: number) => [-x, x]
  .map(cx => `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}" fill="${BLUSH}" opacity="0.6"/>`).join('');
/** Draws a part for the left and mirrors it to the right. */
const pair = (part: string) => `${part}<g transform="scale(-1 1)">${part}</g>`;

const PETS: Record<string, string> = {
  'pet-owl': '<ellipse cx="0" cy="150" rx="22" ry="4" fill="#0f172a" opacity="0.12"/>'
    + pair('<path d="M-23 104Q-23 93-20 88Q-10 92-5 100z" fill="#8a5229"/>')
    + '<ellipse cx="0" cy="122.5" rx="25" ry="26.5" fill="#b9763f"/>'
    + pair('<path d="M-22 113C-32 120-31 137-24 142C-19 136-18 122-22 113z" fill="#8a5229"/>')
    + '<ellipse cx="0" cy="136" rx="15" ry="12.5" fill="#fff1d6"/>'
    + [[-5.6, 132], [0, 132], [5.6, 132], [-2.9, 137], [2.9, 137]].map(([x, y]) => `<path d="M${x - 1.6} ${y}a1.6 1.6 0 0 1 3.2 0q0 1.4-1.6 2.6q-1.6-1.2-1.6-2.6z" fill="#e3b983"/>`).join('')
    + '<circle cx="-9.2" cy="116.5" r="10.3" fill="#fff1d6"/><circle cx="9.2" cy="116.5" r="10.3" fill="#fff1d6"/>'
    + eyes(116.5, 5, 5.7, 9.4, '#a4591c')
    + '<path d="M-3.2 119.5Q0 117.5 3.2 119.5Q2.6 124 0 126Q-2.6 124-3.2 119.5z" fill="#f8a823"/>'
    + cheeks(17, 125, 3, 1.9)
    + pair('<path d="M-11.5 148v1.8M-8.5 148v2.2M-5.5 148v1.8" stroke="#f8a823" stroke-width="3.2" stroke-linecap="round"/>'),
  'pet-fox': '<ellipse cx="2" cy="150" rx="24" ry="4" fill="#0f172a" opacity="0.12"/>'
    + '<path d="M6 146C26 148 40 134 34 112C32 104 26 102 22 108C19 122 14 128 6 132z" fill="#f97f2b"/>'
    + '<path d="M35.3 119C36 110 32 101 25.5 103.5C22 106 21 111 20.3 115.5Q28 121 35.3 119z" fill="#fff8ee"/>'
    + '<ellipse cx="0" cy="137" rx="14.5" ry="13" fill="#ff9640"/><path d="M-8.5 130Q0 126 8.5 130Q8 141 0 147Q-8 141-8.5 130z" fill="#fff8ee"/>'
    + pair('<path d="M-23.5 106C-25 94-24 84-21 79.5C-14 83-7 92-4 99z" fill="#f97f2b"/><path d="M-23.9 86Q-23 81.5-21 79.5Q-18 81-15 84.5Q-20 84.5-23.9 86z" fill="#7a3b1e"/><path d="M-20.5 101C-21 95-20.8 90-19.5 87.5C-15 90-11 95-9 99z" fill="#ffd9c2"/>')
    + '<ellipse cx="0" cy="114" rx="25" ry="20" fill="#ff9640"/>'
    + pair('<path d="M-24.5 116C-19 111-6 114-3 122Q-3 131-6 132.5C-15 132-23 125-24.5 116z" fill="#fff8ee"/>')
    + '<path d="M-7 121Q0 114 7 121V132.6Q0 134.6-7 132.6z" fill="#fff8ee"/>'
    + eyes(113.5, 3.6, 4.7, 10.8, '#8a4420')
    + '<ellipse cx="0" cy="118.8" rx="2.5" ry="1.8" fill="#3b2420"/>'
    + '<path d="M-2.7 123q2.7 2.6 5.4 0" stroke="#7a3b2e" stroke-width="1.3" fill="none" stroke-linecap="round"/>'
    + cheeks(17.5, 121, 3, 1.9)
    + '<ellipse cx="-7" cy="146.5" rx="4.8" ry="3.9" fill="#7a3b1e"/><ellipse cx="7" cy="146.5" rx="4.8" ry="3.9" fill="#7a3b1e"/>',
  'pet-penguin': '<ellipse cx="0" cy="150" rx="22" ry="4" fill="#0f172a" opacity="0.12"/>'
    + '<path d="M0 95Q-1 90-5 89M0 95Q0 88 6 86" stroke="#354c7a" stroke-width="3" fill="none" stroke-linecap="round"/>'
    + pair('<path d="M-20 116C-29 120-34 130-32 137C-26 137-19 130-18 122z" fill="#354c7a"/>')
    + '<ellipse cx="0" cy="121" rx="24" ry="28" fill="#48659c"/>'
    + '<ellipse cx="0" cy="133.5" rx="17" ry="14.3" fill="#ffffff"/>'
    + '<circle cx="-8" cy="114" r="9.9" fill="#ffffff"/><circle cx="8" cy="114" r="9.9" fill="#ffffff"/>'
    + eyes(113.5, 3.5, 4.6, 9.2, '#3f5f9a')
    + '<path d="M-3.8 118.5Q0 115.8 3.8 118.5Q2.5 121.8 0 122Q-2.5 121.8-3.8 118.5z" fill="#ffab3d"/>'
    + cheeks(14.8, 120.5, 2.9, 1.9)
    + '<ellipse cx="-8.7" cy="148" rx="7" ry="2.8" fill="#ffab3d"/><ellipse cx="8.7" cy="148" rx="7" ry="2.8" fill="#ffab3d"/>',
};

function kidSvg(equipped: AvatarEquipped): string {
  const outfitId = OUTFITS[equipped.outfit] ? equipped.outfit : 'starter';
  const o = OUTFITS[outfitId];
  const hat = equipped.hat ? HATS[equipped.hat] : undefined;
  const item = equipped.item ? ITEMS[equipped.item] : undefined;

  return [
    '<ellipse cx="0" cy="150" rx="28" ry="4.5" fill="#0f172a" opacity="0.13"/>',
    // legs and shoes with white soles
    '<rect x="-15" y="128" width="13" height="17" rx="6" fill="#56657c"/><rect x="2" y="128" width="13" height="17" rx="6" fill="#56657c"/>',
    '<ellipse cx="-9" cy="148.3" rx="8.8" ry="2.2" fill="#fff"/><ellipse cx="9" cy="148.3" rx="8.8" ry="2.2" fill="#fff"/>',
    '<path d="M-17.5 147.5Q-17.5 139-9 139T-.5 147.5zM.5 147.5Q.5 139 9 139T17.5 147.5z" fill="#ef4460"/>',
    hat?.back ?? '',
    // arms: chubby sleeves with a cuff and a round hand
    pair(`<circle cx="-29.5" cy="121" r="6" fill="${SKIN}"/>`
      + `<path d="M-12 97L-25.5 117.5" stroke="${o.shade}" stroke-width="13"/>`
      + `<path d="M-31 114.5L-22.5 120.5" stroke="${o.trim}" stroke-width="4.5" stroke-linecap="round"/>`),
    // a short bell-shaped smock
    `<g data-az-part="${outfitId}">`,
    `<path d="M-14 94C-17 108-21 120-23.5 130Q-24 135.5-18 135.5H18Q24 135.5 23.5 130C21 120 17 108 14 94z" fill="${o.main}"/>`,
    `<path d="M-23 128.5Q0 133 23 128.5L23.5 131Q24 135.5 18 135.5H-18Q-24 135.5-23.5 131z" fill="${o.shade}"/>`,
    o.extra,
    pair(`<path d="M0 98.5Q-9 101-8.5 107Q-2 106.5 0 101z" fill="${o.trim}"/>`),
    `<rect x="-17.5" y="91" width="35" height="7.5" rx="3.7" fill="${o.trim}"/><circle cx="0" cy="99.5" r="3.2" fill="${o.trim}"/>`,
    '</g>',
    // head
    pair(`<ellipse cx="-36" cy="67" rx="5" ry="6" fill="${SKIN}"/><ellipse cx="-36.5" cy="67.5" rx="2.4" ry="3.2" fill="${SKIN_SHADE}"/>`),
    `<ellipse cx="0" cy="54" rx="38" ry="34" fill="${HAIR}"/>`,
    `<ellipse cx="0" cy="62" rx="36" ry="32" fill="${SKIN}"/>`,
    // hair: a swept fringe of soft locks, sideburns, and one lock that will not lie down
    hat ? '' : `<path d="M0 23Q-2 15-9 14M1 23Q3 12 13 12" stroke="${HAIR_LIGHT}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
    `<path d="M-38 56C-38 30-22 20 0 20S38 30 38 56Q38 66 34.5 73Q31 62 30.5 53Q24 54 19 49Q14 56 9 49.5Q3 56-3 49.5Q-9 56-15 49Q-22 55-30.5 53Q-31 62-34.5 73Q-38 66-38 56z" fill="${HAIR}"/>`,
    `<path d="M-15 49Q-16 33-9 24Q-3 33-3 49.5Q-9 56-15 49zM9 49.5Q9 34 5 24Q17 30 19 49Q14 56 9 49.5z" fill="${HAIR_LIGHT}"/>`,
    // face: large eyes set low, a tiny nose and a soft smile
    eyes(67.5, 5, 6.8, 13.8, '#8a4b2a'),
    cheeks(22, 77, 4.8, 3.4),
    `<ellipse cx="0" cy="74.5" rx="1.3" ry="1" fill="${SKIN_SHADE}"/>`,
    '<path d="M-3.6 79q3.6 3.8 7.2 0" stroke="#b4485a" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
    hat ? `<g data-az-part="${equipped.hat}">${hat.front}</g>` : '',
    item ? `<g data-az-part="${equipped.item}">${item}</g>` : '',
  ].join('');
}

/** Names the worn parts and the companion for screen readers. */
export function avatarLabel(equipped: AvatarEquipped, petId: string | null): string {
  const ids = [
    equipped.hat && HATS[equipped.hat] ? equipped.hat : null,
    OUTFITS[equipped.outfit] ? equipped.outfit : 'starter',
    equipped.item && ITEMS[equipped.item] ? equipped.item : null,
    petId && PETS[petId] ? petId : null,
  ];
  return ['探検家のアバター', ...ids.map(id => id && SHOP_ITEM_MAP.get(id)?.label).filter(Boolean)].join('・');
}

export function buildAvatarSvg(equipped: AvatarEquipped, petId: string | null): string {
  const pet = petId ? PETS[petId] : undefined;
  const kid = kidSvg(equipped);
  const kidX = pet ? 72 : 100;
  const label = avatarLabel(equipped, petId);

  const sparkles = '<g class="az-av-sparkles" fill="#fde047">'
    + '<path d="M22 26l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/>'
    + '<path d="M180 40l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/>'
    + '<circle cx="164" cy="18" r="1.8"/><circle cx="36" cy="58" r="1.4"/></g>';

  return `<svg viewBox="0 -6 200 166" class="az-avatar-svg" role="img" aria-label="${label}">`
    + sparkles
    + `<g transform="translate(${kidX} 0)"><g class="az-av-bob" data-az-av="kid">${kid}</g></g>`
    + (pet
      ? `<g transform="translate(150 0)"><g class="az-av-hop" data-az-av="pet" data-az-part="${petId}">${pet}</g></g>`
      : '')
    + '</svg>';
}
