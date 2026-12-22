// ABOUTME: Builds the AI Zemi explorer avatar and companion pet as a soft, rounded SVG.
// ABOUTME: Hats, outfits, held items and pets are separate layers so shop items change the look.
import { SHOP_ITEM_MAP } from './ai-zemi-core';

export interface AvatarEquipped {
  hat: string | null;
  outfit: string;
  item: string | null;
}

const SKIN = '#ffe1c7';
const SKIN_SHADE = '#f7c9a6';
const HAIR = '#5b3a29';
const INK = '#2b2340';

const OUTFITS: Record<string, { main: string; shade: string; trim: string; extra: string }> = {
  starter: {
    main: '#14b8a6', shade: '#0f9488', trim: '#ccfbf1',
    extra: '<path d="M0 108l2.4 4.8 5.3.8-3.8 3.7.9 5.3L0 120.1l-4.8 2.5.9-5.3-3.8-3.7 5.3-.8z" fill="#fde047"/>',
  },
  'outfit-lab': {
    main: '#f8fafc', shade: '#e2e8f0', trim: '#38bdf8',
    extra: '<path d="M-3 94v36M3 94v36" stroke="#cbd5e1" stroke-width="1.5"/>'
      + '<rect x="7" y="110" width="10" height="9" rx="2" fill="#e0f2fe" stroke="#94a3b8"/>'
      + '<rect x="9" y="105" width="2.4" height="8" rx="1" fill="#f43f5e"/>',
  },
  'outfit-nature': {
    main: '#22a35a', shade: '#15803d', trim: '#fde68a',
    extra: '<rect x="-18" y="108" width="11" height="10" rx="2.5" fill="#facc15" stroke="#a16207"/>'
      + '<rect x="7" y="108" width="11" height="10" rx="2.5" fill="#facc15" stroke="#a16207"/>'
      + '<path d="M-6 94v36M6 94v36" stroke="#166534" stroke-width="2" stroke-dasharray="3 3"/>',
  },
  'outfit-star': {
    main: '#4f46e5', shade: '#4338ca', trim: '#fde047',
    extra: '<circle cx="-12" cy="106" r="1.8" fill="#fef9c3"/><circle cx="13" cy="114" r="1.4" fill="#fef9c3"/>'
      + '<circle cx="-8" cy="122" r="1.2" fill="#fef9c3"/>'
      + '<path d="M4 102l2 4 4.4.6-3.2 3.1.8 4.4L4 112l-4 2.1.8-4.4-3.2-3.1 4.4-.6z" fill="#fde047"/>',
  },
};

const HATS: Record<string, { back?: string; front: string }> = {
  'hat-explorer': {
    front: '<path d="M-35 42c0-30 70-30 70 0z" fill="#3b82f6"/>'
      + '<path d="M-35 42c0-30 70-30 70 0" fill="none" stroke="#1d4ed8" stroke-width="2"/>'
      + '<path d="M-4 39q30-6 50 3q-22 7-50 3z" fill="#1d4ed8"/>'
      + '<circle cx="0" cy="17" r="3.2" fill="#facc15"/><circle cx="-14" cy="31" r="5.5" fill="#facc15"/>'
      + '<path d="M-14 27.5l1 2.4 2.5.3-1.9 1.6.6 2.5-2.2-1.3-2.2 1.3.6-2.5-1.9-1.6 2.5-.3z" fill="#f97316"/>',
  },
  'hat-leaf': {
    front: '<path d="M-36 40c2-26 70-26 72 0q-36-8-72 0z" fill="#22c55e"/>'
      + '<ellipse cx="0" cy="40" rx="38" ry="6" fill="#16a34a"/>'
      + '<path d="M2 20C8 2 30 0 34 6C27 18 14 22 2 20z" fill="#86efac" stroke="#16a34a" stroke-width="1.5"/>'
      + '<path d="M4 19Q18 12 31 7" stroke="#16a34a" stroke-width="1.5" fill="none"/>',
  },
  'hat-space': {
    back: '<circle cx="0" cy="58" r="42" fill="#e0e7ff" fill-opacity="0.35"/>',
    front: '<circle cx="0" cy="58" r="42" fill="none" stroke="#a5b4fc" stroke-width="5"/>'
      + '<path d="M-27 36a36 36 0 0 1 19-15" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.85"/>'
      + '<path d="M0 16V4" stroke="#a5b4fc" stroke-width="3"/>'
      + '<path d="M0-6l2.4 4.8 5.3.8-3.8 3.7.9 5.3L0 6.1l-4.8 2.5.9-5.3-3.8-3.7 5.3-.8z" fill="#fde047"/>',
  },
};

const ITEMS: Record<string, string> = {
  'item-loupe': '<path d="M-31 116l7 8" stroke="#92400e" stroke-width="5" stroke-linecap="round"/>'
    + '<circle cx="-37" cy="108" r="10" fill="#bae6fd" fill-opacity="0.6" stroke="#334155" stroke-width="3.5"/>'
    + '<path d="M-42 104a6 6 0 0 1 5-3" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none"/>',
  'item-compass': '<circle cx="-36" cy="116" r="10" fill="#fef3c7" stroke="#b45309" stroke-width="3"/>'
    + '<path d="M-36 108l3 8h-6z" fill="#ef4444"/><path d="M-36 124l3-8h-6z" fill="#94a3b8"/>'
    + '<circle cx="-36" cy="116" r="1.6" fill="#334155"/>',
  'item-tablet': '<rect x="-47" y="102" width="20" height="26" rx="4" fill="#1e293b"/>'
    + '<rect x="-44.5" y="105" width="15" height="19" rx="1.5" fill="#7dd3fc"/>'
    + '<rect x="-42" y="116" width="3" height="6" fill="#2563eb"/><rect x="-38" y="112" width="3" height="10" fill="#22c55e"/>'
    + '<rect x="-34" y="109" width="3" height="13" fill="#f97316"/>',
};

function eyes(cx: number, cy: number, rx: number, ry: number, gap: number): string {
  return `<g class="az-av-eyes">${[-1, 1].map((side) => {
    const x = cx + side * gap;
    return `<ellipse cx="${x}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${INK}"/>`
      + `<circle cx="${x + rx * 0.35}" cy="${cy - ry * 0.4}" r="${rx * 0.42}" fill="#fff"/>`
      + `<circle cx="${x - rx * 0.35}" cy="${cy + ry * 0.4}" r="${rx * 0.18}" fill="#fff"/>`;
  }).join('')}</g>`;
}

const PETS: Record<string, string> = {
  'pet-owl': '<ellipse cx="0" cy="150" rx="20" ry="4" fill="#0f172a" opacity="0.12"/>'
    + '<path d="M-17 102l-3-14 12 8zM17 102l3-14-12 8z" fill="#92400e"/>'
    + '<ellipse cx="0" cy="124" rx="21" ry="24" fill="#b45309"/>'
    + '<ellipse cx="-19" cy="128" rx="6" ry="12" fill="#92400e"/><ellipse cx="19" cy="128" rx="6" ry="12" fill="#92400e"/>'
    + '<ellipse cx="0" cy="133" rx="13" ry="13" fill="#fef3c7"/>'
    + '<path d="M-6 128q2 2 4 0M2 134q2 2 4 0M-6 139q2 2 4 0" stroke="#d6b98c" stroke-width="1.4" fill="none"/>'
    + '<circle cx="-8.5" cy="115" r="9" fill="#fff7ed"/><circle cx="8.5" cy="115" r="9" fill="#fff7ed"/>'
    + eyes(0, 115, 4.2, 4.8, 8.5)
    + '<path d="M-3 122h6l-3 4.5z" fill="#f59e0b"/>'
    + '<ellipse cx="-14" cy="123" rx="3.5" ry="2" fill="#fb7185" opacity="0.55"/><ellipse cx="14" cy="123" rx="3.5" ry="2" fill="#fb7185" opacity="0.55"/>'
    + '<path d="M-7 147v3M-4 147v3M4 147v3M7 147v3" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round"/>',
  'pet-fox': '<ellipse cx="0" cy="150" rx="22" ry="4" fill="#0f172a" opacity="0.12"/>'
    + '<path d="M12 140c18 2 24-12 18-26c-2 10-10 14-18 14z" fill="#f97316"/>'
    + '<path d="M26 117c4 6 4 12 1 16c-3-3-4-8-1-16z" fill="#fff7ed"/>'
    + '<ellipse cx="0" cy="136" rx="15" ry="13" fill="#fb923c"/><ellipse cx="0" cy="140" rx="8" ry="8" fill="#fff7ed"/>'
    + '<path d="M-16 104l-3-18 14 10zM16 104l3-18-14 10z" fill="#f97316"/>'
    + '<path d="M-15 100l-2-9 7 5zM15 100l2-9-7 5z" fill="#7c2d12"/>'
    + '<ellipse cx="0" cy="112" rx="19" ry="16" fill="#fb923c"/>'
    + '<path d="M-19 114q9 2 12 12q7 4 14 0q3-10 12-12q-2 12-19 14q-17-2-19-14z" fill="#fff7ed"/>'
    + eyes(0, 112, 3.4, 4.4, 7.5)
    + '<ellipse cx="0" cy="120" rx="2.6" ry="2" fill="#3b2a24"/>'
    + '<path d="M-3 123q3 2.5 6 0" stroke="#3b2a24" stroke-width="1.4" fill="none" stroke-linecap="round"/>'
    + '<ellipse cx="-12.5" cy="119" rx="3.2" ry="1.9" fill="#fb7185" opacity="0.5"/><ellipse cx="12.5" cy="119" rx="3.2" ry="1.9" fill="#fb7185" opacity="0.5"/>',
  'pet-penguin': '<ellipse cx="0" cy="150" rx="20" ry="4" fill="#0f172a" opacity="0.12"/>'
    + '<ellipse cx="-20" cy="126" rx="5" ry="12" fill="#1e293b" transform="rotate(18 -20 126)"/>'
    + '<ellipse cx="20" cy="126" rx="5" ry="12" fill="#1e293b" transform="rotate(-18 20 126)"/>'
    + '<ellipse cx="0" cy="122" rx="20" ry="26" fill="#334155"/>'
    + '<ellipse cx="0" cy="132" rx="13.5" ry="16" fill="#fff"/>'
    + '<path d="M-15 112c0-8 6-11 15-6c9-5 15-2 15 6c0 6-6 10-15 10s-15-4-15-10z" fill="#fff"/>'
    + eyes(0, 111, 3, 4, 6.5)
    + '<path d="M-4 117h8l-4 4.5z" fill="#fb923c"/>'
    + '<ellipse cx="-10" cy="119" rx="3" ry="1.8" fill="#fb7185" opacity="0.6"/><ellipse cx="10" cy="119" rx="3" ry="1.8" fill="#fb7185" opacity="0.6"/>'
    + '<ellipse cx="-7" cy="148" rx="6" ry="2.8" fill="#fb923c"/><ellipse cx="7" cy="148" rx="6" ry="2.8" fill="#fb923c"/>',
};

function kidSvg(equipped: AvatarEquipped): string {
  const outfitId = OUTFITS[equipped.outfit] ? equipped.outfit : 'starter';
  const o = OUTFITS[outfitId];
  const hat = equipped.hat ? HATS[equipped.hat] : undefined;
  const item = equipped.item ? ITEMS[equipped.item] : undefined;

  return [
    '<ellipse cx="0" cy="150" rx="30" ry="5" fill="#0f172a" opacity="0.13"/>',
    // legs and shoes
    '<rect x="-13" y="124" width="10" height="20" rx="5" fill="#475569"/>',
    '<rect x="3" y="124" width="10" height="20" rx="5" fill="#475569"/>',
    '<ellipse cx="-9" cy="145" rx="8.5" ry="4.5" fill="#e11d48"/><ellipse cx="9" cy="145" rx="8.5" ry="4.5" fill="#e11d48"/>',
    // arms
    `<rect x="-31" y="95" width="12" height="27" rx="6" fill="${o.shade}"/>`,
    `<rect x="19" y="95" width="12" height="27" rx="6" fill="${o.shade}"/>`,
    `<circle cx="-25" cy="122" r="6" fill="${SKIN}"/><circle cx="25" cy="122" r="6" fill="${SKIN}"/>`,
    // body and outfit
    `<g data-az-part="${outfitId}">`,
    `<path d="M-22 108c0-12 8-17 22-17s22 5 22 17v16c0 5-4 8-9 8h-26c-5 0-9-3-9-8z" fill="${o.main}"/>`,
    `<path d="M-11 92l11 12 11-12z" fill="${o.trim}"/>`,
    o.extra,
    '</g>',
    hat?.back ?? '',
    // head
    `<circle cx="-35" cy="64" r="7" fill="${SKIN}"/><circle cx="35" cy="64" r="7" fill="${SKIN}"/>`,
    `<circle cx="-35" cy="64" r="3.5" fill="${SKIN_SHADE}"/><circle cx="35" cy="64" r="3.5" fill="${SKIN_SHADE}"/>`,
    `<circle cx="0" cy="60" r="36" fill="${SKIN}"/>`,
    // hair: a rounded cap whose soft bangs come down close to the eyes
    `<path d="M-37 64C-40 30-20 20 0 20S40 30 37 64C35 56 31 50 26 47Q15 53 4 46Q-8 53-18 46Q-29 50-37 64z" fill="${HAIR}"/>`,
    // face: small round eyes with one highlight, a soft smile and light cheeks
    `<g class="az-av-eyes">${[-11, 11].map((x) => `<ellipse cx="${x}" cy="67.5" rx="4.2" ry="5.3" fill="${INK}"/>`
      + `<circle cx="${x + 1.3}" cy="65.6" r="1.5" fill="#fff"/>`).join('')}</g>`,
    '<ellipse cx="-20" cy="76" rx="5.5" ry="3.2" fill="#ff8fa3" opacity="0.5"/>',
    '<ellipse cx="20" cy="76" rx="5.5" ry="3.2" fill="#ff8fa3" opacity="0.5"/>',
    '<path d="M-4.5 77.5q4.5 4.5 9 0" stroke="#9f3a4a" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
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

  return `<svg viewBox="0 0 200 160" class="az-avatar-svg" role="img" aria-label="${label}">`
    + sparkles
    + `<g transform="translate(${kidX} 0)"><g class="az-av-bob" data-az-av="kid">${kid}</g></g>`
    + (pet
      ? `<g transform="translate(150 0)"><g class="az-av-hop" data-az-av="pet" data-az-part="${petId}">${pet}</g></g>`
      : '')
    + '</svg>';
}
