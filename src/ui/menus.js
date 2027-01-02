// Horde Defense — DOM overlay UI (menus + Horde Rush–inspired HUD).
// Implements the UI API in CONTRACT.md. Flat dark-slate & warm-timber styling lives in style.css.
// No CSS gradients, no neon, no emojis as game art — real sprite data URLs with crisp inline SVG fallbacks.

import { getWeaponIconDataUrl } from '../art/textures.js';
import { uiIcon, elementSvg, rewardTypeSvg, funModeSvg } from './icons.js';
import {
  isRealmUnlocked, realmUnlockStatus, ENEMY_GUIDE, ELITE_MODS, WEAPONS, weaponRole,
  goblinStyleFor, nextMetaUnlock, metaCurrentNext, MAX_WEAPON_LEVEL, streakTierFor, achievementStatus,
  placementCost, ELEMENT_INFUSIONS, DUAL_ELEMENT_COMBOS, HEAT_LEVELS, heatConfig, elementById,
} from '../data/gameData.js';

const BUILD_STATES = new Set(['build', 'building', 'prep', 'prepare', 'idle', 'placement', 'ready']);
const BIOME_FILTERS = ['all', 'graveyard', 'undersea', 'volcano', 'tundra', 'jungle', 'desert'];
const BIOME_LABELS = {
  all: 'ALL',
  graveyard: 'GRAVEYARD',
  undersea: 'UNDERSEA',
  volcano: 'VOLCANO',
  tundra: 'TUNDRA',
  jungle: 'JUNGLE',
  desert: 'DESERT',
};
const AIM_LABELS = {
  fixed: 'FIXED',
  sweep: 'SWEEP',
  track: 'TRACK',
  aura: '360°',
  spin: 'SPIN',
  trap: 'TRAP',
};
const KIND_COLORS = {
  stream: '#c98f4e', shell: '#9d6b47', zap: '#eab94e', cone: '#c95c32',
  frost: '#73afc4', mortar: '#889c78', beam: '#d9c589', nova: '#9b74c2',
  missile: '#c4533e', freeze: '#63a9c4', meteor: '#d46b34',
  sniper: '#a8b8a0', acid: '#8fae4c', shredder: '#c9c2b4', holy: '#eab94e',
  gatling: '#c99c4e', harpoon: '#5a8fa0', hydro: '#4d97be', torpedo: '#5b7c8a',
  coral: '#4aa3a0', magma: '#c95c32', flak: '#8b8d82', venom: '#6b9b47',
  cryo: '#7cc0d8', scatter: '#b8864b', quake: '#a87d52',
  pit: '#7d6242', whirlpool: '#3d8c9e', briar: '#5d8040',
};
const ABILITY_SHORT = { missile: 'Missile', soul_nova: 'Nova', deep_freeze: 'Freeze', meteor: 'Meteor' };
const WEAPON_SHORT = {
  'burrow-pit': 'Pit Hole',
  'whirlpool-trap': 'Whirlpool',
  'briar-trap': 'Briar Pit',
  ballista: 'Ballista',
  cannon: 'Cannon',
  frost: 'Frost',
  gatling: 'Repeater',
  harpoon: 'Harpoon',
  hydro_jet: 'Tidal Jet',
  torpedo: 'Torpedo',
  coral_spire: 'Coral',
  flamer: 'Flamer',
  magma: 'Magma',
  mortar: 'Mortar',
  tesla: 'Tesla',
  rail: 'Railgun',
  flak: 'Flak',
  blowdart: 'Venom',
  acid: 'Acid',
  cryo_lance: 'Cryo',
  scatter: 'Scatter',
  beam: 'Sunbeam',
  shredder: 'Shredder',
  quake: 'Quake',
  nova: 'Nova',
  holy: 'Bell',
  crystal_ballista: 'Crystal',
  golden_cannon: 'Gold Can',
  obsidian_tesla: 'Obsidian',
};
const WEAPON_BY_NAME = {
  'Pit Hole': { id: 'burrow-pit', kind: 'pit', color: '#7d6242' },
  'Burrow Pit': { id: 'burrow-pit', kind: 'pit', color: '#7d6242' },
  'Gravedigger Pits': { id: 'burrow-pit', kind: 'pit', color: '#7d6242' },
  'Spiked Pit Traps': { id: 'burrow-pit', kind: 'pit', color: '#7d6242' },
  Whirlpool: { id: 'whirlpool-trap', kind: 'whirlpool', color: '#3d8c9e' },
  'Abyssal Whirlpools': { id: 'whirlpool-trap', kind: 'whirlpool', color: '#3d8c9e' },
  'Briar Pit': { id: 'briar-trap', kind: 'briar', color: '#5d8040' },
  'Briar Snares': { id: 'briar-trap', kind: 'briar', color: '#5d8040' },
  'Ballista': { id: 'ballista', kind: 'stream', color: '#b08954' },
  'Siege Cannon': { id: 'cannon', kind: 'shell', color: '#6e5a44' },
  'Grave Cannon': { id: 'cannon', kind: 'shell', color: '#9d6b47' },
  'Frost Spire': { id: 'frost', kind: 'frost', color: '#8fb3b8' },
  'Frost Crypt': { id: 'frost', kind: 'frost', color: '#73afc4' },
  'Rotary Repeater': { id: 'gatling', kind: 'gatling', color: '#c99c4e' },
  'Abyssal Harpoon': { id: 'harpoon', kind: 'harpoon', color: '#5a8fa0' },
  'Tidal Sweeper': { id: 'hydro_jet', kind: 'hydro', color: '#4d97be' },
  'Depth Torpedo': { id: 'torpedo', kind: 'torpedo', color: '#5b7c8a' },
  'Reef Shockspire': { id: 'coral_spire', kind: 'coral', color: '#4aa3a0' },
  'Pyre Thrower': { id: 'flamer', kind: 'cone', color: '#c06a35' },
  'Magma Lobber': { id: 'magma', kind: 'magma', color: '#c95c32' },
  'Stone Mortar': { id: 'mortar', kind: 'mortar', color: '#7a6a4f' },
  'Tesla Spire': { id: 'tesla', kind: 'zap', color: '#7d9bb3' },
  'Widow Rail': { id: 'rail', kind: 'sniper', color: '#9a8f7a' },
  'Iron Flak': { id: 'flak', kind: 'flak', color: '#8b8d82' },
  'Venom Spitter': { id: 'blowdart', kind: 'venom', color: '#6b9b47' },
  'Bile Lobber': { id: 'acid', kind: 'acid', color: '#7d9b4f' },
  'Glacier Lance': { id: 'cryo_lance', kind: 'cryo', color: '#7cc0d8' },
  'Dune Scattergun': { id: 'scatter', kind: 'scatter', color: '#b8864b' },
  'Sunbeam Reliquary': { id: 'beam', kind: 'beam', color: '#d8c690' },
  'Saw Shredder': { id: 'shredder', kind: 'shredder', color: '#a8a29a' },
  'Seismic Slammer': { id: 'quake', kind: 'quake', color: '#a87d52' },
  'Soul Nova': { id: 'nova', kind: 'nova', color: '#b39a7d' },
  'Chapel Bell': { id: 'holy', kind: 'holy', color: '#c8b280' },
  'Crystal Ballista': { id: 'crystal_ballista', kind: 'stream', color: '#5ec8e5' },
  'Golden Cannon': { id: 'golden_cannon', kind: 'shell', color: '#e8c448' },
  'Obsidian Coil': { id: 'obsidian_tesla', kind: 'zap', color: '#d47452' },
};
const WEAPON_BY_ID = Object.values(WEAPON_BY_NAME).reduce((acc, w) => {
  if (w.id && !acc[w.id]) acc[w.id] = w;
  return acc;
}, {});
const META_UNLOCK_WEAPONS = {
  unlock_tesla: { id: 'tesla', kind: 'zap', color: '#7d9bb3' },
  unlock_rail: { id: 'rail', kind: 'sniper', color: '#9a8f7a' },
  unlock_nova: { id: 'nova', kind: 'nova', color: '#b39a7d' },
  unlock_hydro: { id: 'hydro_jet', kind: 'hydro', color: '#4d97be' },
  unlock_torpedo: { id: 'torpedo', kind: 'torpedo', color: '#5b7c8a' },
  unlock_magma: { id: 'magma', kind: 'magma', color: '#c95c32' },
  unlock_flak: { id: 'flak', kind: 'flak', color: '#8b8d82' },
  unlock_blowdart: { id: 'blowdart', kind: 'venom', color: '#6b9b47' },
  unlock_cryo: { id: 'cryo_lance', kind: 'cryo', color: '#7cc0d8' },
  unlock_scatter: { id: 'scatter', kind: 'scatter', color: '#b8864b' },
  unlock_quake: { id: 'quake', kind: 'quake', color: '#a87d52' },
};
const META_TABS = [
  { id: 'all', label: 'ALL' },
  { id: 'core', label: 'CORE' },
  { id: 'combat', label: 'COMBAT' },
  { id: 'economy', label: 'ECONOMY' },
  { id: 'turrets', label: 'WEAPONS' },
];
const META_CAT_LABELS = {
  core: 'CORE',
  turrets: 'WEAPON',
  combat: 'COMBAT',
  economy: 'ECONOMY',
};

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmt(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

function fmtK(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1000) return (Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(Math.round(n));
}

function fmtHp(v) {
  // Keep HP is integer-only (100 base, 1 dmg per normal goblin leak).
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(Math.max(0, n)));
}

function fmtNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 100) return fmt(n);
  return String(Math.round(n * 100) / 100);
}

function colorCss(c, fallback) {
  if (typeof c === 'number' && Number.isFinite(c)) {
    return '#' + (c & 0xffffff).toString(16).padStart(6, '0');
  }
  if (typeof c === 'string' && /^(#|rgb)/.test(c.trim())) return c.trim();
  return fallback;
}

function isTrapWeapon(w) {
  if (!w) return false;
  return !!(
    w.isTrap
    || w.aimMode === 'trap'
    || w.kind === 'pit'
    || w.kind === 'whirlpool'
    || w.kind === 'briar'
    || w.id === 'burrow-pit'
    || w.id === 'whirlpool-trap'
    || w.id === 'briar-trap'
  );
}

// ---------- Flat inline SVG icons (zero emoji art) ----------

function coinSvg(size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" fill="#eab94e" stroke="#120e0a" stroke-width="2.4"/>
    <circle cx="12" cy="12" r="5.5" fill="#c98e26" stroke="#855a12" stroke-width="1.4"/>
    <path d="M10 9.5h4M12 8v8" stroke="#fff3c4" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;
}

function gemSvg(size = 15) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="7,3.5 17,3.5 21.5,9.5 12,21 2.5,9.5" fill="#5ec8e5" stroke="#120e0a" stroke-width="2.2" stroke-linejoin="round"/>
    <polygon points="7,3.5 17,3.5 15,9.5 9,9.5" fill="#9ce6f8"/>
    <polygon points="9,9.5 15,9.5 12,21" fill="#3a9db8"/>
    <path d="M2.5 9.5h19" stroke="#120e0a" stroke-width="1.4"/>
  </svg>`;
}

function trophySvg(size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M6 4h12v5a6 6 0 0 1-12 0V4z" fill="#eab94e" stroke="#120e0a" stroke-width="2" stroke-linejoin="round"/>
    <path d="M6 6H3.5a2 2 0 0 0 0 4H6M18 6h2.5a2 2 0 0 1 0 4H18" fill="none" stroke="#eab94e" stroke-width="2"/>
    <path d="M12 15v4M8.5 19.5h7" stroke="#c98e26" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}

function runnerSvg(size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="14.5" cy="5.5" r="2.8" fill="#f2cf6c" stroke="#120e0a" stroke-width="1.8"/>
    <path d="M5 18l5-4 3 1.5 2.5-5-4-1.5-3.5 2.5M14 13l4.5 5" fill="none" stroke="#f5eedc" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function skullSvg(size = 16, fill = '#f5eedc') {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M12 2.5C7 2.5 3.5 6.2 3.5 10.8c0 2.9 1.4 5.2 3.4 6.5V20a1.5 1.5 0 0 0 1.5 1.5h7.2A1.5 1.5 0 0 0 17.1 20v-2.7c2-1.3 3.4-3.6 3.4-6.5C20.5 6.2 17 2.5 12 2.5z" fill="${fill}" stroke="#120e0a" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="8.8" cy="11" r="2" fill="#120e0a"/>
    <circle cx="15.2" cy="11" r="2" fill="#120e0a"/>
    <path d="M10.5 18.5v2M13.5 18.5v2" stroke="#120e0a" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;
}

function heartSvg(size = 15) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M12 20.5S3.5 15 3.5 8.8A4.8 4.8 0 0 1 12 5.9a4.8 4.8 0 0 1 8.5 2.9C20.5 15 12 20.5 12 20.5z" fill="#ef6b58" stroke="#120e0a" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="8.5" cy="8.8" r="1.4" fill="#ffd9d2"/>
  </svg>`;
}

function starSvg(filled = true, size = 16) {
  const fill = filled ? '#eab94e' : '#4a4035';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="12,2.2 15,8.4 21.8,9.4 16.9,14.2 18,21 12,17.8 6,21 7.1,14.2 2.2,9.4 9,8.4"
      fill="${fill}" stroke="#120e0a" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
}

function playSvg(size = 16, fill = '#f5eedc') {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="5,3 17,10 5,17" fill="${fill}" stroke="#120e0a" stroke-width="1.8" stroke-linejoin="round"/>
  </svg>`;
}

function gearSvg(size = 20) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M12 2l2.1 2.2 3-.3.9 2.9 2.8 1.3-.7 3 1.4 2.7-2.2 2.1.3 3-2.9.9-1.3 2.8-3-.7-2.7 1.4-2.1-2.2-3 .3-.9-2.9-2.8-1.3.7-3L2.5 10l2.2-2.1-.3-3 2.9-.9L8.6 1.2l3 .7z"
      fill="#d8cebb" stroke="#120e0a" stroke-width="1.8" stroke-linejoin="round" transform="scale(0.88) translate(1.6 1.6)"/>
    <circle cx="12" cy="12" r="3.6" fill="#2a241f" stroke="#120e0a" stroke-width="1.8"/>
  </svg>`;
}

function soundSvg(muted, size = 18) {
  return muted
    ? `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="#b8aa92" stroke="#120e0a" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M16 9l5 6M21 9l-5 6" stroke="#ef6b58" stroke-width="2.5" stroke-linecap="round"/>
      </svg>`
    : `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="#eab94e" stroke="#120e0a" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M16.2 8.8a4.5 4.5 0 0 1 0 6.4M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="#f5eedc" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
}

function mapSvg(size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="#7fa36e" stroke="#120e0a" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M9 4v14M15 6v14" stroke="#120e0a" stroke-width="1.6"/>
  </svg>`;
}

function lockSvg(size = 13) {
  return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true">
    <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#f5eedc" stroke-width="2"/>
    <rect x="3" y="7" width="10" height="7" rx="2" fill="#9a8b74" stroke="#120e0a" stroke-width="1.4"/>
  </svg>`;
}

function pauseSvg(size = 14) {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true">
    <rect x="4" y="3" width="4.5" height="14" rx="1.2" fill="#f5eedc" stroke="#0c1218" stroke-width="1.2"/>
    <rect x="11.5" y="3" width="4.5" height="14" rx="1.2" fill="#f5eedc" stroke="#0c1218" stroke-width="1.2"/>
  </svg>`;
}

function spotPinSvg(size = 13, color = '#e8b84b', withPlus = false) {
  const plus = withPlus
    ? `<circle cx="18" cy="6.5" r="5" fill="#57a85d" stroke="#120e0a" stroke-width="1.8"/>
       <path d="M18 4v5M15.5 6.5h5" stroke="#f5eedc" stroke-width="2" stroke-linecap="round"/>`
    : '';
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="11.5" cy="13.5" r="7.5" fill="none" stroke="${color}" stroke-width="2.6"/>
    <circle cx="11.5" cy="13.5" r="3" fill="${color}"/>
    <path d="M11.5 3.5v3M11.5 20.5v2M1.5 13.5h3M18.5 13.5h2" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>
    ${plus}
  </svg>`;
}

function crownSvg(size = 15, fill = '#eab94e') {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <polygon points="3,18 4.5,7 9.5,12 12,5 14.5,12 19.5,7 21,18" fill="${fill}" stroke="#120e0a" stroke-width="2" stroke-linejoin="round"/>
    <rect x="3" y="18" width="18" height="3" rx="1" fill="#c98e26" stroke="#120e0a" stroke-width="1.8"/>
  </svg>`;
}

function rerollSvg(size = 15, stroke = '#f5eedc') {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <path d="M20 12a8 8 0 1 1-2.3-5.6" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>
    <polygon points="18.5,2.5 20.5,8.5 14.2,7.5" fill="${stroke}"/>
  </svg>`;
}

function arsenalSvg(size = 38) {
  return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
    <rect x="8" y="8" width="32" height="32" rx="7" fill="#2b3d4a" stroke="#120e0a" stroke-width="2.8"/>
    <path d="M15 33 L33 15" stroke="#eab94e" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M15 15 L33 33" stroke="#d8cebb" stroke-width="4.5" stroke-linecap="round"/>
    <polygon points="35,13 28,14 34,20" fill="#eab94e" stroke="#120e0a" stroke-width="1.8"/>
    <polygon points="13,13 20,14 14,20" fill="#d8cebb" stroke="#120e0a" stroke-width="1.8"/>
    <circle cx="24" cy="24" r="4" fill="#c95c32" stroke="#120e0a" stroke-width="2"/>
  </svg>`;
}

const ABILITY_KIND_BY_ID = {
  missile: 'missile',
  soul_nova: 'nova',
  deep_freeze: 'freeze',
  meteor: 'meteor',
};

const DRAFT_CAT_META = {
  new_weapon: { label: 'NEW WEAPON', color: '#57a85d' },
  add_spot: { label: 'WEAPON SPOT', color: '#c89b3c' },
  weapon_upgrade: { label: 'WEAPON MASTERY', color: '#4f94b8' },
  weapon_merge: { label: 'FORGE MERGE', color: '#c9883b' },
  deploy_weapon: { label: 'DEPLOY WEAPON', color: '#6d9b4e' },
  element: { label: 'ELEMENT', color: '#c45d3b' },
  duo_boon: { label: 'DUO BOON', color: '#9c6b98' },
  pom: { label: 'POM +1', color: '#b84f4a' },
  relic: { label: 'BOON', color: '#b8764a' },
  ability: { label: 'SKILL', color: '#7d6bb3' },
  keep_boon: { label: 'KEEP', color: '#4f8f5c' },
  overdrive_boon: { label: 'OVERDRIVE', color: '#b8683a' },
  economy: { label: 'FANGS', color: '#c9a24b' },
  cursed: { label: 'CURSED', color: '#a8344c' },
};

function relicSvg(idOrIcon = '', size = 18) {
  const key = String(idOrIcon || '').toLowerCase();
  const ink = '#120e0a';
  const shapes = {
    chain_spark: `<polygon points="14,2 5,13 11,13 9,22 19,10 13,10" fill="#f0d35c" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M18 5l3-2M20 14h3" stroke="#8fd2e6" stroke-width="2" stroke-linecap="round"/>`,
    volatile_burn: `<path d="M12 2.5C15.5 7 19 10 19 14.5a7 7 0 1 1-14 0C5 10 8.5 7 12 2.5z" fill="#e06b34" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M12 10c1.6 2 3 3.2 3 5.2a3 3 0 1 1-6 0c0-2 1.4-3.2 3-5.2z" fill="#f2cf6c"/>`,
    necro_banner: `<path d="M6 3v18" stroke="#c9b489" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="7,4 19,4 17,10 19,15 7,15" fill="#2e6b66" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="12.5" cy="9" r="2.6" fill="#9ce6da" stroke="${ink}" stroke-width="1.2"/>
      <circle cx="11.6" cy="8.8" r="0.6" fill="${ink}"/><circle cx="13.4" cy="8.8" r="0.6" fill="${ink}"/>`,
    cliff_ricochet: `<path d="M4 19h16" stroke="#8a6b45" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M5 7l7 9 7-10" fill="none" stroke="#e8ddba" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="20.5,3.5 16,6 19.5,8.5" fill="#eab94e" stroke="${ink}" stroke-width="1.2"/>`,
    blood_ledger: `<rect x="5" y="3" width="14" height="18" rx="2" fill="#8f2e24" stroke="${ink}" stroke-width="1.9"/>
      <path d="M8.5 3v18" stroke="#4a1812" stroke-width="2"/>
      <path d="M11 8l6 8M16.5 8l-5.5 7.5" stroke="#f2cf6c" stroke-width="2" stroke-linecap="round"/>`,
    frost_shatter: `<polygon points="12,2 20,12 12,22 4,12" fill="#73afc4" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M8 9l4 3 5-2M12 12l-2 6" fill="none" stroke="#eef7fa" stroke-width="1.9" stroke-linecap="round"/>`,
    executioner: `<path d="M12 3v18" stroke="#9d6b47" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M12 5h7c2 3 2 7 0 10h-7z" fill="#c9c2b4" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M18.5 6c1.4 2.4 1.4 5.6 0 8" stroke="#bf4132" stroke-width="2" fill="none"/>`,
    gold_interest: `<ellipse cx="12" cy="17" rx="7" ry="3.2" fill="#c98e26" stroke="${ink}" stroke-width="1.6"/>
      <ellipse cx="12" cy="13" rx="7" ry="3.2" fill="#d49c2f" stroke="${ink}" stroke-width="1.6"/>
      <ellipse cx="12" cy="9" rx="7" ry="3.2" fill="#eab94e" stroke="${ink}" stroke-width="1.6"/>`,
    lucky_dice: `<rect x="4" y="4" width="16" height="16" rx="3.2" fill="#f5eedc" stroke="${ink}" stroke-width="2"/>
      <circle cx="8.5" cy="8.5" r="1.7" fill="${ink}"/>
      <circle cx="15.5" cy="8.5" r="1.7" fill="${ink}"/>
      <circle cx="12" cy="12" r="1.7" fill="#bf4132"/>
      <circle cx="8.5" cy="15.5" r="1.7" fill="${ink}"/>
      <circle cx="15.5" cy="15.5" r="1.7" fill="${ink}"/>`,
    vampiric_keep: `<path d="M12 3l8 3v6c0 5-3.4 8-8 9.5C7.4 20 4 17 4 12V6z" fill="#4f2020" stroke="${ink}" stroke-width="1.9" stroke-linejoin="round"/>
      <path d="M12 16.5s-4-2.5-4-5.4a2.3 2.3 0 0 1 4-1.4 2.3 2.3 0 0 1 4 1.4c0 2.9-4 5.4-4 5.4z" fill="#ef6b58" stroke="${ink}" stroke-width="1.2"/>`,
    overcharge_bolts: `<polygon points="10,2 3,12 8.5,12 7,21 15,9.5 9.5,9.5" fill="#eab94e" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="18,6 13.5,13 17,13 15.8,20 21.5,11 18,11" fill="#ef6b58" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>`,
    rapid_gears: `<circle cx="9.5" cy="13.5" r="5.5" fill="#9fb0bd" stroke="${ink}" stroke-width="1.8"/>
      <circle cx="9.5" cy="13.5" r="2" fill="#1b2630"/>
      <circle cx="16.5" cy="7.5" r="3.8" fill="#eab94e" stroke="${ink}" stroke-width="1.6"/>
      <circle cx="16.5" cy="7.5" r="1.4" fill="#1b2630"/>`,
    long_optics: `<circle cx="12" cy="12" r="8" fill="#233747" stroke="${ink}" stroke-width="2"/>
      <circle cx="12" cy="12" r="4.5" fill="none" stroke="#eab94e" stroke-width="1.8"/>
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#f5eedc" stroke-width="2" stroke-linecap="round"/>
      <circle cx="12" cy="12" r="1.6" fill="#ef6b58"/>`,
    ability_surge: `<polygon points="12,2 14.5,8.5 21.5,7 16.5,12 21.5,17 14.5,15.5 12,22 9.5,15.5 2.5,17 7.5,12 2.5,7 9.5,8.5"
      fill="#7d6bb3" stroke="${ink}" stroke-width="1.7" stroke-linejoin="round"/>
      <circle cx="12" cy="12" r="3" fill="#eab94e" stroke="${ink}" stroke-width="1.2"/>`,
  };
  const body = shapes[key] || `<polygon points="12,3 20,9 17,20 7,20 4,9" fill="#b8764a" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3.2" fill="#eab94e" stroke="${ink}" stroke-width="1.2"/>`;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

function draftIconHtml(card = {}) {
  const cat = String(card.category || '').toLowerCase();
  const iconKey = String(card.iconKey || '').trim();
  const p = card.payload || {};
  if (cat === 'new_weapon' || cat === 'weapon_upgrade' || cat === 'weapon_merge' || cat === 'deploy_weapon') {
    const wId = p.weaponId || iconKey;
    const wMatch = WEAPON_BY_ID[wId] || {};
    return weaponIconHtml({ id: wId, kind: wMatch.kind || card.kind, color: card.color || wMatch.color }, wMatch.kind || 'stream', card.color || wMatch.color);
  }
  if (cat === 'element') {
    const elId = p.elementId || iconKey;
    return elementSvg(elId, 34);
  }
  if (cat === 'keep_boon') return heartSvg(30);
  if (cat === 'overdrive_boon') return relicSvg('overcharge_bolts', 34);
  if (cat === 'add_spot' || iconKey === 'add_spot' || iconKey === 'spot' || iconKey === 'turret_spot') {
    return spotPinSvg(34, '#e8b84b', true);
  }
  if (cat === 'relic') {
    return relicSvg(p.relicId || iconKey, 34);
  }
  if (cat === 'ability') {
    const aKind = ABILITY_KIND_BY_ID[p.abilityId || iconKey] || iconKey || 'missile';
    return iconSvg(aKind, card.color || KIND_COLORS[aKind] || '#7d6bb3');
  }
  if (cat === 'economy') {
    if (p.maxHp || p.heal || iconKey === 'heart' || iconKey === 'hp' || iconKey === 'repair') return heartSvg(30);
    if (p.fangs || iconKey === 'dice') return relicSvg('lucky_dice', 32);
    if (p.chargeAbilities || iconKey === 'surge' || iconKey === 'charge') return relicSvg('ability_surge', 32);
    return skullSvg(30, '#eab94e');
  }
  if (iconKey && WEAPON_BY_ID[iconKey]) {
    return weaponIconHtml(iconKey, WEAPON_BY_ID[iconKey].kind, WEAPON_BY_ID[iconKey].color);
  }
  if (iconKey && KIND_COLORS[iconKey]) return iconSvg(iconKey, card.color || KIND_COLORS[iconKey]);
  return relicSvg(iconKey, 32);
}

function iconSvg(kind, color) {
  const c = colorCss(color, KIND_COLORS[kind] || '#c98f4e');
  const ink = '#120e0a';
  const shapes = {
    stream: `<path d="M8 38 L34 12" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M8 38 L34 12" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>
      <polygon points="40,6 30,10 38,18" fill="${c}" stroke="${ink}" stroke-width="2"/>
      <polygon points="6,34 14,36 10,44" fill="#e5d7b8" stroke="${ink}" stroke-width="2"/>`,
    shell: `<rect x="6" y="26" width="24" height="11" rx="4" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <rect x="26" y="28.5" width="14" height="6" rx="2" fill="#4f4030" stroke="${ink}" stroke-width="2"/>
      <circle cx="15" cy="40" r="6" fill="#3a2f24" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="15" cy="40" r="2" fill="#e5d7b8"/>
      <circle cx="37" cy="13" r="6" fill="#2a241f" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="35" cy="11" r="1.8" fill="#f5eedc"/>`,
    zap: `<polygon points="27,3 11,27 22,27 18,45 38,19 26,19" fill="${c}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>`,
    cone: `<path d="M24 4 C30 14 38 19 38 30 a14 14 0 1 1 -28 0 C10 19 18 14 24 4 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M24 20 C27 25 31 27 31 33 a7 7 0 1 1 -14 0 C17 27 21 25 24 20 Z" fill="#eab94e"/>`,
    frost: `<g stroke="${ink}" stroke-width="6.5" stroke-linecap="round">
      <path d="M24 6 V42 M9 15 L39 33 M39 15 L9 33"/></g>
      <g stroke="${c}" stroke-width="3.6" stroke-linecap="round">
      <path d="M24 6 V42 M9 15 L39 33 M39 15 L9 33"/></g>
      <circle cx="24" cy="24" r="5" fill="#f0f6f8" stroke="${ink}" stroke-width="2"/>`,
    mortar: `<path d="M12 41 L26 15 L36 20 L24 43 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="31" cy="17" rx="6" ry="3.4" transform="rotate(28 31 17)" fill="#1f1c1a" stroke="${ink}" stroke-width="2"/>
      <path d="M35 12 Q42 5 44 14" fill="none" stroke="#f5eedc" stroke-width="2.4" stroke-dasharray="1 5" stroke-linecap="round"/>
      <rect x="6" y="40" width="26" height="5" rx="2" fill="#4f4030" stroke="${ink}" stroke-width="2"/>`,
    beam: `<polygon points="13,10 30,24 13,38" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M30 24 H45" stroke="${c}" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M30 24 H45" stroke="#f5eedc" stroke-width="2" stroke-linecap="round"/>
      <circle cx="13" cy="24" r="4" fill="#f5eedc" stroke="${ink}" stroke-width="2"/>`,
    nova: `<polygon points="24,3 29,17 44,12 34,23 45,31 30,31 34,45 24,35 14,45 18,31 3,31 14,23 4,12 19,17"
      fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="6" fill="#eab94e" stroke="${ink}" stroke-width="2"/>`,
    missile: `<path d="M13 33 C19 19 29 10 42 6 C40 18 32 30 19 37 Z" fill="#f5eedc" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M30 12 C34 9 38 7 42 6 C41 10 39 14 36 18 Z" fill="#ef6b58" stroke="${ink}" stroke-width="2"/>
      <polygon points="13,33 5,41 16,39" fill="#eab94e" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="19,37 13,45 24,41" fill="#c95c32" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`,
    freeze: `<circle cx="24" cy="24" r="18" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <g stroke="#f0f6f8" stroke-width="3.4" stroke-linecap="round">
      <path d="M24 11 V37 M13 17 L35 31 M35 17 L13 31"/></g>`,
    meteor: `<path d="M6 7 L26 24 M15 4 L30 18 M4 17 L20 30" stroke="#eab94e" stroke-width="4" stroke-linecap="round"/>
      <circle cx="32" cy="31" r="12" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="28" cy="27" r="3" fill="#7a2c1e"/>
      <circle cx="37" cy="35" r="2.4" fill="#7a2c1e"/>`,
    sniper: `<circle cx="24" cy="24" r="14" fill="none" stroke="${c}" stroke-width="4"/>
      <path d="M24 3 V15 M24 33 V45 M3 24 H15 M33 24 H45" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="24" cy="24" r="3.6" fill="#bf4132" stroke="${ink}" stroke-width="1.6"/>`,
    acid: `<path d="M20 5 h8 M22 5 v12 L12 36 a5 5 0 0 0 5 7 h14 a5 5 0 0 0 5-7 L26 17 V5" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="21" cy="34" r="3" fill="#eef5d8"/><circle cx="29" cy="28" r="2.2" fill="#eef5d8"/>`,
    shredder: `<circle cx="24" cy="24" r="9" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <path d="M24 4 v9 M24 35 v9 M4 24 h9 M35 24 h9 M10 10 l6 6 M32 32 l6 6 M38 10 l-6 6 M16 32 l-6 6" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="24" cy="24" r="3.4" fill="#1f1c1a"/>`,
    holy: `<path d="M24 5 a13 13 0 0 1 13 13 c0 9 4 12 4 12 H7 s4-3 4-12 A13 13 0 0 1 24 5 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="24" cy="38" r="4.4" fill="#9d6b47" stroke="${ink}" stroke-width="2"/>
      <path d="M24 12 v10 M19 17 h10" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
    gatling: `<circle cx="16" cy="28" r="10" fill="#5e4b38" stroke="${ink}" stroke-width="2.6"/>
      <circle cx="16" cy="28" r="4.2" fill="${c}" stroke="${ink}" stroke-width="1.8"/>
      <rect x="20" y="16" width="22" height="5" rx="2" fill="${c}" stroke="${ink}" stroke-width="2"/>
      <rect x="22" y="23" width="22" height="5" rx="2" fill="#d8b664" stroke="${ink}" stroke-width="2"/>
      <rect x="20" y="30" width="22" height="5" rx="2" fill="${c}" stroke="${ink}" stroke-width="2"/>
      <rect x="36" y="14" width="4" height="23" rx="1.5" fill="#454a4e" stroke="${ink}" stroke-width="1.8"/>`,
    harpoon: `<rect x="6" y="28" width="14" height="10" rx="3" fill="#4f4030" stroke="${ink}" stroke-width="2.2"/>
      <path d="M10 34 Q18 42 26 30" fill="none" stroke="#c9b489" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M12 31 L36 12" stroke="${ink}" stroke-width="6.2" stroke-linecap="round"/>
      <path d="M12 31 L36 12" stroke="${c}" stroke-width="3.2" stroke-linecap="round"/>
      <polygon points="43,6 28,11 33,15 37,20" fill="#9fb5bf" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M30 17 L24 14 M32 19 L34 25" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`,
    hydro: `<rect x="8" y="18" width="14" height="20" rx="5" fill="#9d6b47" stroke="${ink}" stroke-width="2.5"/>
      <rect x="12" y="22" width="6" height="12" rx="2" fill="${c}" stroke="${ink}" stroke-width="1.5"/>
      <polygon points="22,24 33,20 33,34 22,30" fill="#454a4e" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M34 22 L44 17 M34 27 H45 M34 32 L44 37" stroke="#8fd2e6" stroke-width="3.5" stroke-linecap="round"/>`,
    torpedo: `<path d="M8 24 C8 16 18 14 34 17 L43 24 L34 31 C18 34 8 32 8 24 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="10,16 5,11 16,17" fill="#d49c2f" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="10,32 5,37 16,31" fill="#d49c2f" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M31 18 V30" stroke="#1f1c1a" stroke-width="2.4"/>
      <circle cx="37" cy="24" r="2.2" fill="#eab94e"/>`,
    coral: `<path d="M12 42 H36 L33 34 H15 Z" fill="#5b6366" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M24 35 V12 M24 27 L14 19 L14 11 M24 24 L34 16 L36 10 M19 20 L18 10 M29 19 L30 9" fill="none" stroke="${ink}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M24 35 V12 M24 27 L14 19 L14 11 M24 24 L34 16 L36 10 M19 20 L18 10 M29 19 L30 9" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="24" cy="10" r="3" fill="#eab94e" stroke="${ink}" stroke-width="1.6"/>`,
    magma: `<polygon points="10,41 16,19 32,19 38,41" fill="#3b3532" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <ellipse cx="24" cy="19" rx="10" ry="4.5" fill="#c95c32" stroke="${ink}" stroke-width="2.2"/>
      <ellipse cx="24" cy="19" rx="6" ry="2.2" fill="#eab94e"/>
      <circle cx="21" cy="10" r="4" fill="${c}" stroke="${ink}" stroke-width="2"/>
      <circle cx="30" cy="7" r="3" fill="#eab94e" stroke="${ink}" stroke-width="1.6"/>`,
    flak: `<rect x="12" y="34" width="24" height="8" rx="3" fill="#4f4030" stroke="${ink}" stroke-width="2.4"/>
      <circle cx="24" cy="30" r="8" fill="${c}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M18 28 L33 10" stroke="${ink}" stroke-width="6.8" stroke-linecap="round"/>
      <path d="M18 28 L33 10" stroke="#767e84" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M25 31 L40 13" stroke="${ink}" stroke-width="6.8" stroke-linecap="round"/>
      <path d="M25 31 L40 13" stroke="#9aa3a8" stroke-width="3.6" stroke-linecap="round"/>`,
    venom: `<path d="M9 39 L35 13" stroke="${ink}" stroke-width="6.2" stroke-linecap="round"/>
      <path d="M9 39 L35 13" stroke="#5d4c32" stroke-width="3.2" stroke-linecap="round"/>
      <polygon points="42,6 30,11 37,18" fill="${c}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="11" cy="37" r="4.5" fill="#a8cf62" stroke="${ink}" stroke-width="2"/>
      <circle cx="39" cy="24" r="2.6" fill="#a8cf62" stroke="${ink}" stroke-width="1.4"/>
      <circle cx="26" cy="9" r="2.4" fill="#8fae4c" stroke="${ink}" stroke-width="1.4"/>`,
    cryo: `<polygon points="6,24 18,16 32,20 44,24 32,28 18,32" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="18,16 26,24 18,32" fill="#d9f0f7" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M14 11 L18 16 M14 37 L18 32" stroke="#d9f0f7" stroke-width="2.8" stroke-linecap="round"/>`,
    scatter: `<rect x="6" y="21" width="16" height="10" rx="3" fill="#5e432d" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="20,21 38,13 38,39 20,31" fill="${c}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="42" cy="14" r="2.5" fill="#eab94e" stroke="${ink}" stroke-width="1.5"/>
      <circle cx="44" cy="26" r="2.8" fill="#eab94e" stroke="${ink}" stroke-width="1.5"/>
      <circle cx="42" cy="38" r="2.5" fill="#eab94e" stroke="${ink}" stroke-width="1.5"/>`,
    quake: `<rect x="8" y="34" width="32" height="8" rx="2.5" fill="#5f6259" stroke="${ink}" stroke-width="2.5"/>
      <rect x="17" y="16" width="14" height="18" rx="2" fill="#767e84" stroke="${ink}" stroke-width="2.4"/>
      <rect x="12" y="8" width="24" height="10" rx="3" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <path d="M5 43 L11 39 M43 43 L37 39 M24 44 V40" stroke="#eab94e" stroke-width="2.4" stroke-linecap="round"/>`,
    pit: `<ellipse cx="24" cy="27" rx="20" ry="13" fill="#6b5036" stroke="${ink}" stroke-width="2.6"/>
      <ellipse cx="24" cy="27" rx="15" ry="9" fill="#3a2a1c" stroke="${ink}" stroke-width="2"/>
      <ellipse cx="24" cy="28" rx="11.5" ry="6.2" fill="#0d0907"/>
      <polygon points="11,23 16,12 18,22" fill="#c9b489" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="21,21 24,10 27,21" fill="#d9c69f" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="30,22 33,12 37,23" fill="#c9b489" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="16,32 21,37 22,31" fill="#b89f72" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>
      <polygon points="26,31 28,37 33,32" fill="#b89f72" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>`,
    whirlpool: `<ellipse cx="24" cy="25" rx="20" ry="16" fill="#234857" stroke="${ink}" stroke-width="2.6"/>
      <path d="M9 22 C11 12 31 9 38 20 C41 29 29 37 18 33" fill="none" stroke="#62a8ba" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M14 25 C15 17 29 15 33 23 C35 28 27 32 21 29" fill="none" stroke="#b6dfe8" stroke-width="2.8" stroke-linecap="round"/>
      <ellipse cx="24" cy="25" rx="6.5" ry="5" fill="#0c1921" stroke="${ink}" stroke-width="2"/>`,
    briar: `<ellipse cx="24" cy="27" rx="19" ry="13" fill="#3a4c32" stroke="${ink}" stroke-width="2.6"/>
      <ellipse cx="24" cy="28" rx="12" ry="7.2" fill="#11140e" stroke="${ink}" stroke-width="2"/>
      <path d="M7 22 Q16 10 28 16 Q38 20 41 29" fill="none" stroke="#2c3d22" stroke-width="4.4" stroke-linecap="round"/>
      <path d="M9 32 Q20 38 35 32" fill="none" stroke="#2c3d22" stroke-width="4" stroke-linecap="round"/>
      <polygon points="15,15 17,8 21,15" fill="#bf4132" stroke="${ink}" stroke-width="1.3"/>
      <polygon points="29,15 34,9 34,17" fill="#bf4132" stroke="${ink}" stroke-width="1.3"/>
      <polygon points="22,33 25,27 28,33" fill="#bf4132" stroke="${ink}" stroke-width="1.3"/>`,
  };
  const body = shapes[kind] || `<path d="M10 40 V26 a14 14 0 0 1 28 0 V40 Z" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
    <rect x="26" y="20" width="17" height="6" rx="3" fill="#4f4030" stroke="${ink}" stroke-width="2"/>
    <circle cx="24" cy="27" r="4.5" fill="#f5eedc" stroke="${ink}" stroke-width="2"/>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

function weaponIconHtml(w, fallbackKind = 'stream', fallbackColor = null) {
  const isObj = w && typeof w === 'object';
  const id = isObj ? w.id : (typeof w === 'string' ? w : null);
  const byId = id ? (WEAPON_BY_ID[id] || {}) : {};
  const kind = (isObj && w.kind) || fallbackKind || byId.kind || 'stream';
  const color = (isObj && w.color) || fallbackColor || byId.color;
  let url = null;
  try {
    if (typeof getWeaponIconDataUrl === 'function') {
      url = isObj
        ? getWeaponIconDataUrl(w)
        : (id ? getWeaponIconDataUrl(id, kind, color) : null);
    }
  } catch {
    url = null;
  }
  if (url) {
    return `<img class="gd-weapon-img" src="${esc(url)}" alt="" draggable="false">`;
  }
  return iconSvg(kind, color);
}

const CORE_META_IDS = new Set([
  'sharpened_bone', 'gate_reinforcement', 'fortune_favor', 'starting_arsenal',
  'elemental_potency', 'missile_mastery', 'second_wind', 'last_stand_fury',
  'draft_rerolls', 'soul_harvester',
]);

function metaCategory(u) {
  const id = String(u?.id || '').toLowerCase();
  if (CORE_META_IDS.has(id)) return 'core';
  const keys = u?.perLevel && typeof u.perLevel === 'object' ? Object.keys(u.perLevel) : [];
  if (
    id.startsWith('unlock_')
    || id.includes('garrison')
    || id.includes('arsenal')
    || id.includes('tower')
    || id.includes('trap')
    || id.includes('biome')
    || keys.some((k) => k.startsWith('unlockWeapon') || k === 'turretCap' || k === 'startSpots' || k === 'startWeapons' || k === 'rangePct' || k === 'biomeBonusPct' || k === 'trapCapBonus')
  ) {
    return 'turrets';
  }
  if (
    id.includes('coin')
    || id.includes('chest')
    || id.includes('robber')
    || id.includes('scrap')
    || id.includes('soul')
    || id.includes('forg')
    || id.includes('carnage')
    || id.includes('streak')
    || id.includes('discount')
    || id.includes('reroll')
    || keys.some((k) => k === 'startCoins' || k === 'coinPct' || k === 'sellPct' || k === 'interestPct' || k === 'metaPct' || k === 'upgradeDiscountPct' || k === 'streakBonusPct' || k === 'draftRerolls')
  ) {
    return 'economy';
  }
  return 'combat';
}

function metaIconSvg(uOrId = '') {
  const u = typeof uOrId === 'object' && uOrId !== null ? uOrId : { id: uOrId };
  const key = String(u.id || '').toLowerCase();
  const perKeys = u.perLevel && typeof u.perLevel === 'object' ? Object.keys(u.perLevel) : [];
  const unlockKey = perKeys.find((k) => k.startsWith('unlockWeapon:'));
  if (unlockKey || META_UNLOCK_WEAPONS[key]) {
    const wId = unlockKey ? unlockKey.slice('unlockWeapon:'.length) : META_UNLOCK_WEAPONS[key].id;
    const spec = META_UNLOCK_WEAPONS[key] || WEAPON_BY_ID[wId] || {};
    return weaponIconHtml({ id: wId, kind: spec.kind, color: spec.color }, spec.kind, spec.color);
  }
  if (perKeys.includes('startSpots') || key.includes('garrison')) return spotPinSvg(36, '#e8b84b', true);
  if (perKeys.includes('startWeapons') || key.includes('arsenal')) return arsenalSvg(38);
  if (perKeys.includes('draftRerolls') || key.includes('reroll')) return relicSvg('lucky_dice', 34);
  if (key.includes('trap')) return weaponIconHtml('burrow-pit', 'pit', '#7d6242');
  if (key.includes('biome')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="17" fill="#325954" stroke="#120e0a" stroke-width="3"/>
      <polygon points="24,6 29,21 42,24 29,27 24,42 19,27 6,24 19,21" fill="#eab94e" stroke="#120e0a" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="4" fill="#1f1c1a"/>
    </svg>`;
  }
  if (key.includes('crit')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <polygon points="24,4 30,17 44,14 34,24 44,34 30,31 24,44 18,31 4,34 14,24 4,14 18,17" fill="#bf4132" stroke="#120e0a" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="24,13 28,21 36,24 28,27 24,35 20,27 12,24 20,21" fill="#eab94e" stroke="#120e0a" stroke-width="1.6"/>
    </svg>`;
  }
  if (key.includes('armor')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 6 L39 12 V24 C39 34 31 41 24 44 C17 41 9 34 9 24 V12 Z" fill="#767e84" stroke="#120e0a" stroke-width="3"/>
      <path d="M27 7 L20 20 L26 24 L19 40" fill="none" stroke="#120e0a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M27 7 L20 20 L26 24 L19 40" fill="none" stroke="#eab94e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  if (key.includes('blast') || key.includes('aoe')) return iconSvg('shell', '#c95c32');
  if (key.includes('elemental') || key.includes('dot')) return iconSvg('cone', '#c95c32');
  if (key.includes('ability_power')) return iconSvg('meteor', '#d46b34');
  if (key.includes('fortif') || key.includes('wall') || key.includes('heal')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 6 L40 12 V24 C40 34 32 41 24 44 C16 41 8 34 8 24 V12 Z" fill="#4d8c3e" stroke="#120e0a" stroke-width="3"/>
      <path d="M24 15 v18 M15 24 h18" stroke="#f5eedc" stroke-width="4.5" stroke-linecap="round"/>
    </svg>`;
  }
  if (key.includes('forg') || key.includes('discount')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 22 H36 L42 16 H26 V12 H14 V18 H8 Z" fill="#767e84" stroke="#120e0a" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M16 22 V32 L10 38 H34 L28 32 V22 Z" fill="#454a4e" stroke="#120e0a" stroke-width="2.6" stroke-linejoin="round"/>
      <circle cx="24" cy="17" r="2.5" fill="#eab94e"/>
    </svg>`;
  }
  if (key.includes('carnage') || key.includes('streak')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 5 C31 15 38 20 38 30 a14 14 0 1 1 -28 0 C10 20 17 15 24 5 Z" fill="#c95c32" stroke="#120e0a" stroke-width="2.8" stroke-linejoin="round"/>
      <circle cx="24" cy="30" r="7.5" fill="#eab94e" stroke="#120e0a" stroke-width="2.2"/>
    </svg>`;
  }
  if (key.includes('coin') || key.includes('chest') || key.includes('robber')) return coinSvg(38);
  if (key.includes('soul')) return skullSvg(36, '#eab94e');
  if (key.includes('gate') || key.includes('health')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 6 L40 12 V24 C40 34 32 41 24 44 C16 41 8 34 8 24 V12 Z" fill="#4d8c3e" stroke="#120e0a" stroke-width="3"/><path d="M24 14 v18 M15 23 h18" stroke="#f5eedc" stroke-width="4" stroke-linecap="round"/></svg>`;
  }
  if (key.includes('bone') || key.includes('damage')) return iconSvg('stream', '#d99950');
  if (key.includes('hand') || key.includes('rate')) return iconSvg('shredder', '#e2d7c2');
  if (key.includes('tower') || key.includes('range')) return iconSvg('mortar', '#8ea87f');
  if (key.includes('spirit') || key.includes('ability')) return iconSvg('freeze', '#63a9c4');
  if (key.includes('scrap') || key.includes('sell')) {
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 34 L26 10 L36 16 L22 40 Z" fill="#eab94e" stroke="#120e0a" stroke-width="3"/><circle cx="15" cy="36" r="5" fill="#7d6242" stroke="#120e0a" stroke-width="2.5"/></svg>`;
  }
  return iconSvg('holy', '#eab94e');
}

const EFFECT_LABELS = {
  startCoins: (v) => `+${fmtNum(v)} starting coins`,
  startSpots: (v) => `+${fmtNum(v)} starting weapon spot`,
  startWeapons: (v) => `+${fmtNum(v)} starting weapon type`,
  draftRerolls: (v) => `+${fmtNum(v)} draft reroll/run`,
  health: (v) => `+${fmtNum(v)} keep health`,
  damagePct: (v) => `+${fmtNum(pct(v))}% turret damage`,
  ratePct: (v) => `+${fmtNum(pct(v))}% fire rate`,
  rangePct: (v) => `+${fmtNum(pct(v))}% turret range`,
  coinPct: (v) => `+${fmtNum(pct(v))}% coins earned`,
  abilityCdPct: (v) => `${v > 0 ? '−' : '+'}${fmtNum(Math.abs(pct(v)))}% skill cooldown`,
  sellPct: (v) => `+${fmtNum(pct(v))}% sell value`,
  interestPct: (v) => `+${fmtNum(pct(v))}% raid interest`,
  turretCap: (v) => `+${fmtNum(v)} turret cap`,
  metaPct: (v) => `+${fmtNum(pct(v))}% fangs earned`,
  biomeBonusPct: (v) => `+${fmtNum(pct(v))}% map weapon dmg`,
  trapCapBonus: (v) => `+${fmtNum(v)} road trap capacity`,
  critChancePct: (v) => `+${fmtNum(pct(v))}% crit chance`,
  armorPen: (v) => `+${fmtNum(v)} armor pierce`,
  aoePct: (v) => `+${fmtNum(pct(v))}% blast radius`,
  dotPct: (v) => `+${fmtNum(pct(v))}% burn & poison dmg`,
  abilityDmgPct: (v) => `+${fmtNum(pct(v))}% skill damage`,
  waveHeal: (v) => `+${fmtNum(v)} keep heal/raid`,
  upgradeDiscountPct: (v) => `−${fmtNum(pct(v))}% upgrade cost`,
  streakBonusPct: (v) => `+${fmtNum(pct(v))}% streak bonus`,
};
function pct(v) { return Math.abs(v) <= 1 ? v * 100 : v; }

function perLevelText(perLevel) {
  if (perLevel == null) return '';
  if (typeof perLevel === 'string') return perLevel;
  if (typeof perLevel === 'number') return `+${fmtNum(perLevel)} per level`;
  if (typeof perLevel === 'object') {
    const keys = Object.keys(perLevel);
    const body = Object.entries(perLevel).map(([key, v]) => {
      if (key.startsWith('unlockWeapon')) return 'Unlocks turret permanently';
      if (EFFECT_LABELS[key]) return EFFECT_LABELS[key](Number(v) || 0);
      const label = key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      return `+${fmtNum(v)} ${label}`;
    }).join(' · ');
    return body + (keys.some((k) => !k.startsWith('unlockWeapon')) ? ' / lv' : '');
  }
  return '';
}

function mapPreviewSvg(map) {
  const p = map.palette || {};
  const bg = colorCss(p.wall, '#62694f');
  const path = colorCss(p.path, '#8f6c47');
  const cliffCol = colorCss(p.cliff, '#8a6b45');
  const horde = colorCss(p.horde, '#f5f1e2');
  // Stored landscape coords are transposed portrait design: preview in
  // portrait (x = stored y, y = stored x) so layout identity reads true.
  const edges = (map.graph?.edges?.length ? map.graph.edges.map((e) => e.pts) : (map.routes || []))
    .filter((r) => Array.isArray(r) && r.length >= 2);
  const carve = (map.carveChannels || []).filter((r) => Array.isArray(r) && r.length >= 2);
  const pt = ([x, y]) => `${(Number(y) / 10).toFixed(1)},${(Number(x) / 10).toFixed(1)}`;
  const chan = (poly, w, col, dy = 0) => `<polyline points="${poly.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" transform="translate(0 ${dy})"/>`;
  const carved = carve.map((poly) => chan(poly, 10, path)).join('')
    + edges.map((poly) => chan(poly, 13.5, cliffCol, 2.4) + chan(poly, 11, path)).join('');
  const spawnIds = new Set(map.graph?.spawns || []);
  const gates = (map.graph?.edges || []).filter((e) => spawnIds.has(e.id))
    .map((e) => { const [gx, gy] = pt(e.pts[0]).split(','); return `<circle cx="${gx}" cy="${Math.max(4, Number(gy))}" r="4.2" fill="${horde}" stroke="#140f0a" stroke-width="1.4"/>`; }).join('');
  const keepPt = Array.isArray(map.keepPos) ? pt(map.keepPos).split(',') : null;
  const keepDot = keepPt ? `<rect x="${Number(keepPt[0]) - 5}" y="${Number(keepPt[1]) - 5}" width="10" height="10" rx="2" fill="#f2cb68" stroke="#140f0a" stroke-width="1.6"/>` : '';
  const keepPt2 = Array.isArray(map.keepPos2) ? pt(map.keepPos2).split(',') : null;
  const keepDot2 = keepPt2 ? `<rect x="${Number(keepPt2[0]) - 5}" y="${Number(keepPt2[1]) - 5}" width="10" height="10" rx="2" fill="#68c6f2" stroke="#140f0a" stroke-width="1.6"/>` : '';
  return `<svg viewBox="-80 0 268 192" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="-80" width="268" height="192" fill="${bg}"/>${carved}${gates}${keepDot}${keepDot2}</svg>`;
}

export class UI {
  constructor(rootEl, cb = {}) {
    this.root = rootEl;
    this.cb = cb || {};
    this._save = {};
    this._maps = [];
    this._biomeFilter = 'all';
    this._mapBiome = null;
    this._metaUpgrades = [];
    this._metaTab = 'all';
    this._mode = 'run';
    this._screen = null;      // 'title' | 'maps' | 'meta' | 'settings' | 'howto' | 'report' | 'pause' | 'draft'
    this._returnTo = 'title';
    this._activeRun = null;
    this._weapons = [];
    this._selectedId = null;
    this._counts = {};
    this._caps = {};
    this._coins = 0;
    this._unlockedIds = null;
    this._abilities = [];
    this._abilitySig = '';
    this._relicSig = '';
    this._cooldowns = {};
    this._armedId = null;
    this._turret = null;
    this._muted = false;
    this._minimapOpen = false;
    this._autoAbilities = false;
    this._speed = 1;
    this._hudState = {};
    this._settings = { music: 0.8, sfx: 0.8, quality: 'high' };
    this._settingsScale = 1;
    this._toastTimer = null;
    this._toastQueue = [];
    this._bannerTimer = null;
    this._hintQueue = [];
    this._hintTimer = null;
    this._hintSeenIds = new Set();
    this._textCache = new WeakMap();

    rootEl.classList.add('gd-ui');
    rootEl.innerHTML = `
      <div class="gd-hud" hidden>
        <div class="gd-hud-top">
          <div class="gd-hud-left">
            <span class="gd-top-pill gd-wave-chip">${uiIcon('raid', 12)}<span data-ref="wave">RAID 1</span></span>
            <div class="gd-top-pill gd-hp-pill" data-ref="healthBox">
              <div class="gd-health-fill" data-ref="healthFill"></div>
              <span class="gd-health-text">${heartSvg(11)}<span data-ref="healthLabel">100/100</span><span class="gd-hp-tick" data-ref="hpTick" hidden></span></span>
            </div>
            <div class="gd-top-pill gd-hp-pill gd-hp-pill-2" data-ref="healthBox2" hidden>
              <div class="gd-health-fill gd-health-fill-2" data-ref="healthFill2"></div>
              <span class="gd-health-text">${heartSvg(11)}<span data-ref="healthLabel2">E 100/100</span></span>
            </div>
          </div>
          <div class="gd-hud-right">
            <button type="button" class="gd-ctl-btn gd-ctl-pause" data-act="pause" aria-label="Pause and menu">${pauseSvg(13)}</button>
            <div class="gd-speed-seg" role="group" aria-label="Game speed">
              <button type="button" class="gd-speed-btn gd-speed-on" data-act="speed" data-id="1">1×</button><button type="button" class="gd-speed-btn" data-act="speed" data-id="2">2×</button><button type="button" class="gd-speed-btn" data-act="speed" data-id="3">3×</button>
            </div>
          </div>
          <div class="gd-wave-progress" data-ref="waveProgress" hidden>
            <div class="gd-wave-progress-fill" data-ref="waveProgressFill"></div>
          </div>
        </div>

        <div class="gd-banner" data-ref="banner" data-tone="wave" role="status" aria-live="polite" hidden>
          <div class="gd-banner-row">
            <span class="gd-banner-ico" data-ref="bannerIcon"></span>
            <div class="gd-banner-text">
              <div class="gd-banner-title" data-ref="bannerTitle"></div>
              <div class="gd-banner-sub" data-ref="bannerSub" hidden></div>
            </div>
          </div>
        </div>
        <div class="gd-edge-pulse" data-ref="edgePulse" hidden></div>

        <div class="gd-minimap-box" data-ref="minimapBox" hidden>
          <canvas class="gd-minimap-canvas" data-ref="minimapCanvas" width="192" height="108"></canvas>
        </div>

        <div class="gd-aim-bar" data-ref="aimBar" hidden>
          <span class="gd-aim-bar-label" data-ref="aimBarLabel">AIM</span>
          <button type="button" class="gd-aim-btn gd-aim-rot" data-act="turret-rotate" data-id="-1" aria-label="Rotate aim left">◀</button>
          <button type="button" class="gd-aim-btn gd-aim-rot" data-act="turret-rotate" data-id="1" aria-label="Rotate aim right">▶</button>
          <button type="button" class="gd-aim-btn gd-aim-rot gd-aim-flip" data-act="turret-flip" title="Flip 180°" aria-label="Flip aim 180 degrees">⇄</button>
          <button type="button" class="gd-aim-btn gd-aim-rot gd-aim-snap" data-act="turret-snap" title="Snap to road" aria-label="Snap aim to lane">◎</button>
          <button type="button" class="gd-aim-btn gd-aim-confirm" data-act="weapon-confirm" data-ref="aimConfirm" hidden aria-label="Confirm placement">${uiIcon('check', 13)} PLACE</button>
          <button type="button" class="gd-aim-btn gd-aim-cancel" data-act="weapon-cancel" data-ref="aimCancel" aria-label="Cancel placement">${uiIcon('close', 13)} CANCEL</button>
        </div>

        <div class="gd-turret-panel" data-ref="turretPanel" hidden></div>
        <div class="gd-hint" data-ref="hint" hidden></div>

        <div class="gd-run-howto" data-ref="runHowto" hidden role="region" aria-label="How this run works">
          <div class="gd-run-howto-steps">
            <div class="gd-run-howto-step">
              <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17V7l2-2V3h2v2h4V3h2v2l2 2v10H4z"/></svg></span>
              <span class="gd-run-howto-lbl">Defend the Keep</span>
            </div>
            <div class="gd-run-howto-step">
              <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 8h6M7 12h4"/></svg></span>
              <span class="gd-run-howto-lbl">Clear raid → pick reward</span>
            </div>
            <div class="gd-run-howto-step">
              <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7L10 2.5z"/></svg></span>
              <span class="gd-run-howto-lbl">Perfect clear → 2 rewards</span>
            </div>
          </div>
          <button type="button" class="gd-run-howto-close" data-act="dismiss-run-howto" aria-label="Dismiss tip">${uiIcon('close', 13)}</button>
        </div>

        <div class="gd-dock gd-dock-minimal">
          <div class="gd-dock-build gd-dock-build-minimal">
            <button type="button" class="gd-start-wave gd-start-raid-pill" data-act="start-wave" data-ref="startWave">
              <span class="gd-fight-main">${playSvg(14, '#f5eedc')} <span data-ref="startWaveSub">START RAID 1</span></span>
            </button>
          </div>

          <div class="gd-dock-battle gd-dock-battle-minimal">
            <div class="gd-abilities" data-ref="abilities"></div>
          </div>
        </div>
      </div>
      <div class="gd-escape-hud" data-ref="escapeHud" hidden>
        <div class="gd-escape-top">
          <div class="gd-escape-hearts" data-ref="escapeHearts"></div>
          <div class="gd-escape-prog-wrap">
            <div class="gd-escape-prog-bar"><div class="gd-escape-prog-fill" data-ref="escapeProgFill"></div></div>
            <span class="gd-escape-prog-lbl" data-ref="escapeProgLbl">0% TO KEEP</span>
          </div>
          <span class="gd-escape-score" data-ref="escapeScore">0</span>
          <button type="button" class="gd-btn gd-btn-small gd-escape-exit-btn" data-act="escape-exit">EXIT</button>
        </div>
        <div class="gd-escape-sub">
          <span class="gd-sub-chip">NEAR MISS: <b data-ref="escapeNear">0</b></span>
          <span class="gd-sub-chip gd-escape-tip">Drag anywhere to steer · Dodge red zones · Reach Keep</span>
        </div>
      </div>
      <div class="gd-undo-bar" data-ref="undoBar" hidden>
        <span data-ref="undoMsg">Removed turret</span>
        <button type="button" class="gd-undo-btn" data-act="undo-remove">UNDO</button>
      </div>
      <div class="gd-screen" data-ref="screen" hidden></div>
      <div class="gd-confirm-layer" data-ref="confirmLayer" hidden></div>
      <div class="gd-pause" data-ref="pause" hidden></div>
      <div class="gd-toast" data-ref="toast" role="status" aria-live="polite"></div>`;

    const q = (name) => rootEl.querySelector(`[data-ref="${name}"]`);
    this.el = {
      hud: rootEl.querySelector('.gd-hud'),
      screen: q('screen'), pause: q('pause'), toast: q('toast'),
      confirmLayer: q('confirmLayer'),
      undoBar: q('undoBar'), undoMsg: q('undoMsg'),
      clearLayoutBtn: q('clearLayoutBtn'),
      escapeHud: q('escapeHud'), escapeHearts: q('escapeHearts'),
      escapeProgFill: q('escapeProgFill'), escapeProgLbl: q('escapeProgLbl'),
      escapeScore: q('escapeScore'), escapeNear: q('escapeNear'),
      coins: q('coins'), kills: q('kills'), metaLine: q('metaLine'), metaEarned: q('metaEarned'),
      spotsChip: q('spotsChip'), spotsVal: q('spotsVal'), relicBar: q('relicBar'),
      rewardPreview: q('rewardPreview'), rewardPreviewText: q('rewardPreviewText'), rewardPreviewIcons: q('rewardPreviewIcons'),
      keepsakeChip: q('keepsakeChip'), heatChip: q('heatChip'), buildComboBtn: q('buildComboBtn'),
      supplyBtn: q('supplyBtn'), supplyAmt: q('supplyAmt'), threatChip: q('threatChip'),
      healthBox: q('healthBox'), healthLabel: q('healthLabel'), healthFill: q('healthFill'), hpTick: q('hpTick'),
      healthBox2: q('healthBox2'), healthLabel2: q('healthLabel2'), healthFill2: q('healthFill2'),
      objChip: q('objChip'), mercyChip: q('mercyChip'), overdriveChip: q('overdriveChip'), weatherChip: q('weatherChip'),
      waveProgress: q('waveProgress'), waveProgressFill: q('waveProgressFill'),
      wave: q('wave'), remainingLine: q('remainingLine'), remaining: q('remaining'),
      streakBox: q('streakBox'), streakNum: q('streakNum'), streakTier: q('streakTier'), streakBonus: q('streakBonus'), coinTick: q('coinTick'),
      killsBox: q('killsBox'), killsBattle: q('killsBattle'), pctBattle: q('pctBattle'),
      banner: q('banner'), bannerIcon: q('bannerIcon'), bannerTitle: q('bannerTitle'), bannerSub: q('bannerSub'),
      edgePulse: q('edgePulse'),
      abilities: q('abilities'), chargeWrap: q('chargeWrap'), chargeFill: q('chargeFill'), chargeLbl: q('chargeLbl'),
      aimBar: q('aimBar'), aimBarLabel: q('aimBarLabel'), aimConfirm: q('aimConfirm'), turretPanel: q('turretPanel'), hint: q('hint'),
      runHowto: q('runHowto'),
      hotbar: q('hotbar'), hotbarMore: q('hotbarMore'),
      startWave: q('startWave'), startWaveSub: q('startWaveSub'),
      speedBtn: q('speedBtn'), counters: q('counters'), phaseChip: q('phaseChip'), comingVal: q('comingVal'), aliveVal: q('aliveVal'), killedVal: q('killedVal'), killedWrap: q('killedWrap'),
      minimapBox: q('minimapBox'), minimapCanvas: q('minimapCanvas'),
    };

    this._onClick = (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.disabled) return;
      this._dispatch(btn.dataset.act, btn.dataset.id, btn);
    };
    this._onResize = () => this._syncHotbarMore();
    rootEl.addEventListener('click', this._onClick);
    window.addEventListener('resize', this._onResize);
    this.el.screen.addEventListener('input', (e) => this._onSettingInput(e));

    // DOM minimap pointer jump & drag
    let mapDragging = false;
    const jumpFromEvent = (ev) => {
      const rect = this.el.minimapCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const fx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const fy = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      this.cb.onMinimapJump?.(fx, fy);
    };
    this.el.minimapCanvas.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      mapDragging = true;
      this.el.minimapCanvas.setPointerCapture?.(ev.pointerId);
      jumpFromEvent(ev);
    });
    this.el.minimapCanvas.addEventListener('pointermove', (ev) => {
      if (!mapDragging) return;
      ev.stopPropagation();
      jumpFromEvent(ev);
    });
    const endDrag = () => { mapDragging = false; };
    this.el.minimapCanvas.addEventListener('pointerup', endDrag);
    this.el.minimapCanvas.addEventListener('pointercancel', endDrag);
  }

  setMuted(muted) {
    this._muted = !!muted;
    this._syncPauseToggles();
  }

  setMinimapOpen(open) {
    this._minimapOpen = !!open;
    if (this.el.minimapBox) {
      this.el.minimapBox.hidden = !this._minimapOpen;
    }
    this._syncPauseToggles();
  }

  _syncPauseToggles() {
    const muteBtn = this.el.pause?.querySelector('[data-ref="pauseMuteBtn"]');
    if (muteBtn) {
      muteBtn.classList.toggle('gd-toggle-on', !this._muted);
      muteBtn.classList.toggle('gd-ctl-muted', this._muted);
      muteBtn.setAttribute('aria-pressed', !this._muted ? 'true' : 'false');
      muteBtn.innerHTML = `${soundSvg(this._muted, 17)}<span>${this._muted ? 'Sound Off' : 'Sound On'}</span>`;
    }
    const mapBtn = this.el.pause?.querySelector('[data-ref="pauseMapBtn"]');
    if (mapBtn) {
      mapBtn.classList.toggle('gd-toggle-on', this._minimapOpen);
      mapBtn.setAttribute('aria-pressed', this._minimapOpen ? 'true' : 'false');
      mapBtn.innerHTML = `${mapSvg(17)}<span>${this._minimapOpen ? 'Minimap On' : 'Minimap Off'}</span>`;
    }
  }

  setAutoAbilities(on) {
    this._autoAbilities = !!on;
    const btn = this.el.abilities?.querySelector('.gd-auto-btn');
    if (btn) {
      btn.classList.toggle('gd-auto-on', this._autoAbilities);
      btn.setAttribute('aria-pressed', this._autoAbilities ? 'true' : 'false');
    }
  }

  destroy() {
    this.root.removeEventListener('click', this._onClick);
    window.removeEventListener('resize', this._onResize);
    clearTimeout(this._toastTimer);
    clearTimeout(this._bannerTimer);
    this.root.innerHTML = '';
  }

  // ---------- internal helpers ----------

  _setText(el, value) {
    if (!el) return;
    const v = String(value);
    if (this._textCache.get(el) !== v) {
      this._textCache.set(el, v);
      el.textContent = v;
    }
  }

  _showScreen(name, className, html) {
    const loader = typeof document !== 'undefined' ? document.getElementById('gd-boot-loader') : null;
    if (loader) loader.remove();
    this._screen = name;
    this.el.screen.className = `gd-screen ${className}`;
    this.el.screen.innerHTML = html;
    this.el.screen.hidden = false;
    this.el.screen.scrollTop = 0;
    this.el.screen.classList.remove('gd-screen-enter');
    void this.el.screen.offsetWidth;
    this.el.screen.classList.add('gd-screen-enter');
    this.cb.onModalChange?.(true);
  }

  _clearBanner() {
    clearTimeout(this._bannerTimer);
    if (this.el.banner) {
      this.el.banner.classList.remove('gd-banner-show');
      this.el.banner.hidden = true;
    }
  }

  _skullsChip(save) {
    return `<span class="gd-chip gd-chip-skulls">${skullSvg(15, '#eab94e')}<span>${fmt(save?.meta)}</span><span class="gd-chip-label">FANGS</span></span>`;
  }

  _gemsChip(save) {
    return `<span class="gd-chip gd-chip-gems">${gemSvg(14)}<span>${fmt(save?.gems)}</span><span class="gd-chip-label">GEMS</span></span>`;
  }

  _backBtn() {
    return `<button type="button" class="gd-btn gd-btn-small gd-btn-back" data-act="back">◀ Back</button>`;
  }

  _dispatch(act, id, btn) {
    const cb = this.cb;
    switch (act) {
      case 'play': cb.onPlay?.(); break;
      case 'meta-open': cb.onMetaOpen?.(); break;
      case 'meta-tab':
        this._metaTab = META_TABS.some((t) => t.id === id) ? id : 'all';
        if (this._screen === 'meta') this.showMeta(this._save, this._metaUpgrades);
        break;
      case 'biome-filter':
        this._biomeFilter = BIOME_FILTERS.includes(id) ? id : 'all';
        if (this._screen === 'maps') this.showMapSelect(this._save, this._maps);
        break;
      case 'dismiss-run-howto':
        this.hideRunHowto();
        break;
      case 'howto':
        this._returnTo = !this.el.pause.hidden ? 'pause' : 'title';
        this.el.pause.hidden = true;
        this.showHowTo();
        cb.onHowTo?.();
        break;
      case 'settings-open':
        this._returnTo = !this.el.pause.hidden ? 'pause' : 'title';
        this.el.pause.hidden = true;
        this.showSettings(this._save?.settings || this._settings);
        break;
      case 'back': this._back(); break;
      case 'mode':
        this._mode = 'run';
        if (this._screen === 'maps') this.showMapSelect(this._save, this._maps);
        break;
      case 'map': cb.onMap?.(id, 'run'); break;
      case 'map-locked': this.toast(btn.dataset.msg || 'Locked — reach the milestone to unlock.'); break;
      case 'meta-buy': cb.onMetaBuy?.(id); break;
      case 'weapon': this._selectWeapon(id); break;
      case 'ability': this._useAbility(id); break;
      case 'start-wave': cb.onStartWave?.(); break;
      case 'speed': {
        const n = Math.max(1, Math.min(3, Number(id) || 1));
        this._markSpeed(n);
        cb.onSpeed?.(n);
        break;
      }
      case 'speed-cycle': {
        const n = this._speed === 1 ? 2 : this._speed === 2 ? 3 : 1;
        this._markSpeed(n);
        cb.onSpeed?.(n);
        break;
      }
      case 'minimap-toggle':
        cb.onToggleMinimap?.();
        break;
      case 'auto-toggle':
        cb.onToggleAuto?.();
        break;
      case 'weapon-cancel':
        cb.onCancelWeapon?.();
        break;
      case 'mute-toggle':
        cb.onToggleMute?.();
        break;
      case 'pause':
        cb.onPause?.();
        if (this.el.pause.hidden) this.showPause();
        break;
      case 'resume':
        cb.onResume?.();
        if (!this.el.pause.hidden) this.hidePause();
        break;
      case 'restart': {
        const wasReport = this._screen === 'report';
        cb.onRestart?.();
        if (!this.el.pause.hidden) this.hidePause();
        if (wasReport && this._screen === 'report') this.hideScreens();
        break;
      }
      case 'quit': {
        const from = this._screen;
        cb.onQuit?.();
        if (!this.el.pause.hidden || this._screen === from) {
          this.hidePause();
          this.showTitle(this._save);
        }
        break;
      }
      case 'report-maps': {
        cb.onBack?.();
        if (this._screen === 'report' && this._maps.length) this.showMapSelect(this._save, this._maps);
        break;
      }
      case 'hotbar-more': this.el.hotbar?.scrollBy({ left: 240, behavior: 'smooth' }); break;
      case 'turret-upgrade': cb.onUpgradeTurret?.(); break;
      case 'turret-overclock':
        if (id === 'power' || id === 'rapid') cb.onOverclockTurret?.(id);
        break;
      case 'turret-sell': cb.onSellTurret?.(); break;
      case 'turret-remove': cb.onRemoveTurret?.(); break;
      case 'turret-move': cb.onMoveTurret?.(); break;
      case 'turret-merge': cb.onMergeTurret?.(); break;
      case 'clear-layout': cb.onClearLayout?.(); break;
      case 'undo-remove': cb.onUndoRemove?.(); break;
      case 'shop-open':
        this._returnTo = !this.el.pause.hidden ? 'pause' : (this._screen === 'meta' ? 'meta' : 'title');
        this.el.pause.hidden = true;
        cb.onShopOpen?.();
        break;
      case 'shop-buy-coins': cb.onShopBuyCoins?.(id); break;
      case 'shop-buy-gems-prompt':
        this._showDemoConfirm({
          title: btn.dataset.name || 'Demo Gem Pack',
          detail: btn.dataset.detail || 'Simulated demo purchase — no real money will be charged.',
          price: btn.dataset.price || 'DEMO',
          confirmAct: 'shop-buy-gems-confirm',
          confirmId: id,
        });
        break;
      case 'shop-buy-gems-confirm':
        this.hideDemoConfirm();
        cb.onShopBuyGems?.(id);
        break;
      case 'shop-buy-bundle-gems': cb.onShopBuyBundle?.(id, 'gems'); break;
      case 'shop-buy-bundle-demo-prompt':
        this._showDemoConfirm({
          title: btn.dataset.name || 'Demo Weapon Bundle',
          detail: btn.dataset.detail || 'Simulated demo bundle — no real money will be charged.',
          price: btn.dataset.price || 'DEMO',
          confirmAct: 'shop-buy-bundle-demo-confirm',
          confirmId: id,
        });
        break;
      case 'shop-buy-bundle-demo-confirm':
        this.hideDemoConfirm();
        cb.onShopBuyBundle?.(id, 'demo');
        break;
      case 'shop-buy-cosmetic': cb.onShopBuyCosmetic?.(id); break;
      case 'shop-equip-cosmetic': cb.onShopEquipCosmetic?.(id); break;
      case 'demo-confirm-cancel':
        this.hideDemoConfirm();
        break;
      case 'achievements-open':
        this._returnTo = !this.el.pause.hidden ? 'pause' : 'title';
        this.el.pause.hidden = true;
        cb.onAchievementsOpen?.();
        break;
      case 'ach-claim': cb.onClaimAchievement?.(id); break;
      case 'ach-claim-all': cb.onClaimAllAchievements?.(); break;
      case 'escape-start': cb.onEscapeStart?.(id || 'boot-hill'); break;
      case 'escape-exit': cb.onEscapeExit?.(); break;
      case 'escape-restart': cb.onEscapeRestart?.(); break;
      case 'fun-modes-open': cb.onFunModesOpen?.(); break;
      case 'fun-mode-start': cb.onFunModeStart?.(id, { mapId: btn.dataset.map || null }); break;
      case 'upgrades-open': cb.onOpenUpgrades?.(); break;
      case 'upgrades-close': this.hideScreens(); break;
      case 'buy-upgrade': cb.onBuyUpgrade?.(btn.dataset.kind, id, btn.dataset.stat); break;
      case 'buy-weapon-upgrade': cb.onBuyWeaponUpgrade?.(id, btn.dataset.mode || '1'); break;
      case 'turret-rotate': cb.onRotateAim?.(Number(id) || 0); break;
      case 'turret-flip': cb.onFlipAim?.(); break;
      case 'turret-snap': cb.onSnapAim?.(); break;
      case 'weapon-confirm': cb.onConfirmPlace?.(); break;
      case 'supply-ad': cb.onSupplyAd?.(); break;
      case 'double-skulls': cb.onDoubleFangs?.(); break;
      case 'resume-run': cb.onResumeRun?.(); break;
      case 'discard-run': cb.onDiscardRun?.(); break;
      case 'start-boon-pick': this._pickWithAnim(btn, () => cb.onStartBoonPick?.(id)); break;
      case 'keepsake-pick': this._pickWithAnim(btn, () => cb.onKeepsakePick?.(id)); break;
      case 'heat-select': cb.onSelectHeat?.(Number(id) || 0); break;
      case 'build-combos': this.showBuildCombos(); break;
      case 'close-combos': this.hideScreens(); break;
      case 'reward-door-pick': this._pickWithAnim(btn, () => cb.onRewardDoorPick?.(id)); break;
      case 'draft-pick': this._pickWithAnim(btn, () => cb.onDraftPick?.(id)); break;
      case 'draft-reroll': cb.onDraftReroll?.(); break;
      case 'draft-gem-reroll': cb.onDraftGemReroll?.(); break;
      case 'draft-skip': cb.onDraftSkip?.(); break;
      case 'event-pick': cb.onEventPick?.(id); break;
      case 'event-skip': cb.onEventSkip?.(); break;
      case 'relic-info': cb.onRelicInfo?.(id); break;
      case 'perk-pick': cb.onChoosePerk?.(id); break;
      case 'perk-skip': cb.onSkipPerk?.(); break;
      case 'revive-ad': cb.onReviveAd?.(); break;
      case 'revive-gems': cb.onReviveGems?.(); break;
      case 'revive-decline': cb.onReviveDecline?.(); break;
      case 'turret-close':
        cb.onClosePanel?.();
        if (!this.el.turretPanel.hidden) this.hideTurretPanel();
        break;
      default: break;
    }
  }

  _pickWithAnim(btn, fn) {
    if (!btn || this._pickingCard) { fn?.(); return; }
    this._pickingCard = true;
    this.cb.onUiSfx?.('pick');
    btn.classList.add('gd-card-picked');
    const grid = btn.closest('.gd-draft-grid, .gd-doors-grid');
    if (grid) {
      grid.querySelectorAll('button').forEach((b) => {
        if (b !== btn) b.classList.add('gd-card-dimmed');
      });
    }
    this._spawnCardFlyer(btn);
    setTimeout(() => {
      this._pickingCard = false;
      fn?.();
    }, 140);
  }

  _spawnCardFlyer(btn) {
    if (typeof window === 'undefined' || !this.root) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const art = btn.querySelector('.gd-card-art');
    if (!art) return;
    const r = art.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const cat = String(btn.dataset.cat || '');
    const affects = btn.querySelector('[data-affects]')?.dataset?.affects || '';
    let targetEl = this.el?.wave || this.el?.healthBox;
    if (cat === 'keep_boon' || affects === 'keep') targetEl = this.el?.healthBox;
    else if (cat === 'ability' || affects === 'missile') targetEl = this.el?.abilities || this.el?.startWave;
    const tr = targetEl?.getBoundingClientRect?.();
    const tx = tr && tr.width ? (tr.left + tr.width * 0.5) : window.innerWidth * 0.5;
    const ty = tr && tr.height ? (tr.top + tr.height * 0.5) : 34;

    const flyer = document.createElement('div');
    flyer.className = 'gd-card-flyer';
    flyer.innerHTML = art.innerHTML;
    flyer.style.left = `${Math.round(r.left + r.width * 0.5)}px`;
    flyer.style.top = `${Math.round(r.top + r.height * 0.5)}px`;
    flyer.style.borderColor = getComputedStyle(art).borderColor || '#eab94e';
    this.root.appendChild(flyer);
    requestAnimationFrame(() => {
      flyer.style.transform = `translate(${Math.round(tx - (r.left + r.width * 0.5))}px, ${Math.round(ty - (r.top + r.height * 0.5))}px) scale(0.45)`;
      flyer.style.opacity = '0';
    });
    setTimeout(() => flyer.remove(), 420);
  }

  _spawnPerfectConfetti() {
    if (typeof window === 'undefined' || !this.root) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    const layer = document.createElement('div');
    layer.className = 'gd-confetti-layer';
    const colors = ['#eab94e', '#f5eedc', '#5da34c', '#4d97be', '#d65040'];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('span');
      p.className = i % 3 === 0 ? 'gd-confetti-bit gd-confetti-diamond' : 'gd-confetti-bit';
      const dx = (Math.random() - 0.5) * 260;
      const dy = 70 + Math.random() * 170;
      const rot = Math.round((Math.random() - 0.5) * 420);
      p.style.left = `${18 + Math.random() * 64}%`;
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--cx', `${Math.round(dx)}px`);
      p.style.setProperty('--cy', `${Math.round(dy)}px`);
      p.style.setProperty('--cr', `${rot}deg`);
      p.style.animationDelay = `${Math.round(Math.random() * 140)}ms`;
      layer.appendChild(p);
    }
    this.root.appendChild(layer);
    setTimeout(() => layer.remove(), 1050);
  }

  _back() {
    const from = this._screen;
    this.hideDemoConfirm();
    if ((from === 'settings' || from === 'howto' || from === 'shop' || from === 'achievements') && this._returnTo === 'pause') {
      this.hideScreens();
      this.showPause();
      return;
    }
    if (from === 'shop' && this._returnTo === 'meta') {
      this.cb.onMetaOpen?.();
      return;
    }
    this.cb.onBack?.();
    if (this._screen !== from || this.el.screen.hidden) return;
    if (from === 'meta' || from === 'maps' || from === 'settings' || from === 'howto' || from === 'shop' || from === 'achievements') {
      this.showTitle(this._save, { activeRun: this._activeRun });
    }
  }

  _markSpeed(n) {
    const spd = Math.max(1, Math.min(3, Number(n) || 1));
    this._speed = spd;
    this.root?.querySelectorAll('.gd-speed-btn').forEach((b) => {
      b.classList.toggle('gd-speed-on', Number(b.dataset.id) === spd);
    });
  }

  // ---------- screens ----------

  showTitle(save = {}, opts = {}) {
    this._save = save || {};
    this._settings = { ...this._settings, ...(this._save.settings || {}) };
    const activeRun = opts?.activeRun || null;
    this._activeRun = activeRun;
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    this._clearBanner();
    const maxBest = Math.max(0, ...Object.values(this._save.bestWave || {}).map((v) => Number(v) || 0));
    const hasAffordable = opts?.hasAffordableMeta !== undefined
      ? !!opts.hasAffordableMeta
      : (Number(this._save.meta) || 0) >= 35;
    const unclaimedAch = Math.max(0, Number(opts?.unclaimedAchievements) || 0);

    let resumeHtml = '';
    if (activeRun) {
      const awaitingDraft = !!activeRun.awaitingDraft;
      const headerTag = awaitingDraft ? 'REWARD DRAFT READY' : 'RUN IN PROGRESS';
      const realmName = activeRun.mapName || activeRun.mapId || 'Saved Map';
      const raidNum = Number(activeRun.raid) || 0;
      const raidLabel = awaitingDraft ? `R${raidNum} DRAFT` : `R${raidNum + 1}`;
      const spotsUsed = Array.isArray(activeRun.turrets) ? activeRun.turrets.length : 0;
      const maxSpots = Number(activeRun.maxSpots) || 5;
      const hpCur = Math.max(0, Math.round(Number(activeRun.health) || 0));
      const hpMax = Math.round(Number(activeRun.maxHealth) || 16);
      const coins = Math.floor(Number(activeRun.coins) || 0);
      resumeHtml = `
      <section class="gd-resume-card ${awaitingDraft ? 'gd-resume-draft' : ''}" aria-label="Resume saved run">
        <div class="gd-resume-info">
          <div class="gd-resume-tag">${headerTag}</div>
          <div class="gd-resume-realm">${esc(realmName)}</div>
          <div class="gd-resume-stats">
            <span class="gd-resume-stat gd-resume-raid">${esc(raidLabel)}</span>
            <span class="gd-resume-stat">${spotPinSvg(11, '#e8b84b')}${fmt(spotsUsed)}/${fmt(maxSpots)} SPOTS</span>
            <span class="gd-resume-stat">${heartSvg(11)}HP ${fmt(hpCur)}/${fmt(hpMax)}</span>
            <span class="gd-resume-stat gd-resume-coins">${coinSvg(11)}${fmt(coins)}c</span>
          </div>
        </div>
        <div class="gd-resume-actions">
          <button type="button" class="gd-btn gd-btn-primary gd-resume-btn" data-act="resume-run">${playSvg(16, '#f5eedc')} RESUME RUN</button>
          <button type="button" class="gd-resume-discard" data-act="discard-run" aria-label="Discard saved run" title="Discard saved run">×</button>
        </div>
      </section>`;
    }

    this._showScreen('title', `gd-title-screen${activeRun ? ' gd-has-resume' : ''}`, `
      <div class="gd-title-topbar">
        <div class="gd-title-stats">
          ${this._skullsChip(this._save)}
          ${this._gemsChip(this._save)}
          ${maxBest > 0 ? `<span class="gd-chip gd-chip-best">${crownSvg(15, '#eab94e')}<span>R${fmt(maxBest)}</span><span class="gd-chip-label">BEST</span></span>` : ''}
        </div>
        <div class="gd-title-utils">
          <button type="button" class="gd-util-btn" data-act="howto" aria-label="How to Play" title="How to Play">${uiIcon('help', 20)}</button>
          <button type="button" class="gd-util-btn" data-act="settings-open" aria-label="Settings" title="Settings">${gearSvg(20)}</button>
        </div>
      </div>
      <div class="gd-title-hero">
        <p class="gd-tagline">HOLD THE KEEP</p>
        <h1 class="gd-game-name">
          <span class="gd-name-top">HORDE</span>
          <span class="gd-name-accent">DEFENSE</span>
        </h1>
      </div>
      ${resumeHtml}
      <div class="gd-title-dock">
        <button type="button" class="gd-btn gd-btn-primary gd-title-play" data-act="play">${playSvg(22, '#f5eedc')} PLAY</button>
        <div class="gd-title-subrow">
          <button type="button" class="gd-btn gd-btn-gold gd-title-meta" data-act="meta-open">
            ${uiIcon('meta', 17)} UPGRADES
            ${hasAffordable ? '<span class="gd-alert-dot" aria-label="Upgrades available">!</span>' : ''}
          </button>
          <button type="button" class="gd-btn gd-btn-gem gd-title-shop" data-act="shop-open">
            ${uiIcon('shop', 16)} SHOP
          </button>
        </div>
        <div class="gd-title-subrow">
          <button type="button" class="gd-btn gd-btn-escape gd-title-escape" data-act="fun-modes-open">
            ${uiIcon('modes', 16)} MODES
          </button>
          <button type="button" class="gd-btn gd-btn-ach gd-title-ach" data-act="achievements-open">
            ${uiIcon('trophy', 15)} AWARDS
            ${unclaimedAch > 0 ? `<span class="gd-alert-dot" aria-label="${unclaimedAch} rewards ready">${unclaimedAch}</span>` : ''}
          </button>
        </div>
      </div>`);
  }

  showMapSelect(save = {}, maps = []) {
    this._save = save || {};
    this._maps = Array.isArray(maps) ? maps : [];
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const filter = BIOME_FILTERS.includes(this._biomeFilter) ? this._biomeFilter : 'all';
    const filtered = filter === 'all'
      ? this._maps
      : this._maps.filter((m) => String(m.biome || 'graveyard').toLowerCase() === filter);
    const pills = BIOME_FILTERS.map((b) =>
      `<button type="button" class="gd-biome-pill gd-bpill-${b} ${filter === b ? 'gd-bpill-on' : ''}" data-act="biome-filter" data-id="${b}" aria-pressed="${filter === b ? 'true' : 'false'}">${BIOME_LABELS[b] || b.toUpperCase()}</button>`
    ).join('');
    const cards = filtered.map((m) => this._mapCard(m)).join('');
    const selHeat = Math.max(0, Math.min(HEAT_LEVELS.length - 1, Math.floor(Number(this._save?.selectedHeat) || 0)));
    const hCfg = heatConfig(selHeat);
    const heatBtns = HEAT_LEVELS.map((h) => `
      <button type="button" class="gd-heat-btn ${h.level === selHeat ? 'gd-heat-on' : ''}" data-act="heat-select" data-id="${h.level}" aria-pressed="${h.level === selHeat ? 'true' : 'false'}">
        H${h.level}
      </button>`).join('');
    this._showScreen('maps', 'gd-map-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">CHOOSE A MAP</h2>
        </div>
        <div class="gd-spacer"></div>
        ${this._skullsChip(this._save)}
      </div>
      <div class="gd-heat-bar" role="group" aria-label="Select Heat bounty level">
        <div class="gd-heat-head">
          <span class="gd-heat-title">HEAT <b>${esc(hCfg.label)}</b></span>
          <div class="gd-heat-pills">${heatBtns}</div>
        </div>
      </div>
      <div class="gd-biome-filters" role="group" aria-label="Filter maps by theme">${pills}</div>
      <div class="gd-map-grid">${cards || '<p class="gd-screen-sub">No maps with this theme.</p>'}</div>
      <div class="gd-screen-footer">
        ${this._backBtn()}
      </div>`);
  }

  _mapUnlocked(map) {
    return isRealmUnlocked(map, this._save);
  }

  _mapCard(map) {
    const save = this._save || {};
    const unlocked = this._mapUnlocked(map);
    const status = realmUnlockStatus(map, save);
    const best = Number(save.bestWave?.[map.id]) || 0;
    const skullMult = Number(map.skullBonus) || 1;
    const reqRaid = Number(status?.reqRaid) || 0;
    const bestRaid = Math.max(0, Number(status?.bestRaid) || 0);
    const reqFangs = Number(status?.reqFangs) || 0;
    const skullsSpent = Math.max(0, Number(status?.skullsSpent) || 0);
    const lockParts = [];
    if (reqRaid > 0) lockParts.push(`R${fmt(reqRaid)} (${fmt(bestRaid)}/${fmt(reqRaid)})`);
    if (reqFangs > 0) lockParts.push(`${fmt(skullsSpent)}/${fmt(reqFangs)} Fangs`);
    const lockText = lockParts.length ? lockParts.join(' · or ') : (status?.label || 'Locked');
    const lockMsg = status?.label || lockText;
    const raidRatio = reqRaid > 0 ? bestRaid / reqRaid : 0;
    const skullRatio = reqFangs > 0 ? skullsSpent / reqFangs : 0;
    const lockPct = Math.round(Math.max(0, Math.min(1, Math.max(raidRatio, skullRatio))) * 100);
    const biome = String(map.biome || 'graveyard').toLowerCase().replace(/[^a-z]/g, '') || 'graveyard';
    const terrainLabels = { islands: 'ISLANDS', forest: 'FOREST', city: 'CITY', icelake: 'ICE LAKE' };
    const terrainTag = map.terrainType && terrainLabels[map.terrainType] ? terrainLabels[map.terrainType] : null;
    const biomeBadge = `<span class="gd-map-biome gd-biome-${esc(biome)}">${esc(terrainTag || BIOME_LABELS[biome] || biome.toUpperCase())}${map.dualKeep ? ' · 2 KEEPS' : ''}</span>`;
    const showMech = map.mechanic && !['burrow', 'whirlpool', 'briar'].includes(map.mechanic.type);
    const mech = showMech ? `<span class="gd-map-mech">${esc(map.mechanic.name || map.mechanic.type)}</span>` : '';
    const gateCount = map.graph?.spawns?.length || 0;
    const outCount = {};
    for (const e of map.graph?.edges || []) outCount[e.from] = (outCount[e.from] || 0) + 1;
    const forkCount = Object.values(outCount).filter((n) => n > 1).length;
    const gob = goblinStyleFor(map);
    const identityLine = `<div class="gd-map-identity">${esc(map.layoutName || 'Mesa Map')} · ${gateCount} gate${gateCount === 1 ? '' : 's'} · ${forkCount} fork${forkCount === 1 ? '' : 's'}</div>`
      + (showMech && map.mechanic.desc ? `<div class="gd-map-mech-desc">${esc(map.mechanic.name)}: ${esc(map.mechanic.desc)}</div>` : '')
      + `<div class="gd-map-mech-desc"><span class="gd-guide-dot" style="background:${esc(gob.body)};border:2px solid ${esc(gob.mark)}"></span> ${esc(gob.label)}</div>`
    const diffRaw = map.difficulty ? String(map.difficulty).trim() : '';
    const diffCls = diffRaw.toLowerCase().replace(/[^a-z]/g, '');
    const diffBadge = diffRaw ? `<span class="gd-map-diff gd-diff-${esc(diffCls)}">${esc(diffRaw.toUpperCase())}</span>` : '';

    return `
      <article class="gd-map-card ${unlocked ? '' : 'gd-locked'}" data-biome="${esc(biome)}"
        ${unlocked ? `data-act="map" data-id="${esc(map.id)}" role="button" tabindex="0" aria-label="Start run on ${esc(map.name)}"`
                   : `data-act="map-locked" data-msg="${esc(lockMsg)}"`}>
        <div class="gd-map-preview">${mapPreviewSvg(map)}${biomeBadge}${diffBadge}${mech}</div>
        <div class="gd-map-body">
          <div class="gd-map-top-row">
            <div class="gd-map-name">${esc(map.name || map.id)}</div>
            ${best > 0 ? `<span class="gd-map-best">R${fmt(best)}</span>` : ''}
          </div>
          <div class="gd-map-meta">
            <span class="gd-map-skull-mult">${skullSvg(12, '#eab94e')} ×${fmtNum(skullMult)}</span>
          </div>
          ${unlocked
            ? `<button type="button" class="gd-map-play" data-act="map" data-id="${esc(map.id)}">${playSvg(14, '#f5eedc')} PLAY</button>`
            : `<div class="gd-map-lock">
                 <div class="gd-map-lock-row">${lockSvg(13)}<span>${esc(lockText)}</span></div>
                 <div class="gd-map-lock-bar" aria-hidden="true"><div class="gd-map-lock-fill" style="width:${lockPct}%"></div></div>
               </div>`}
        </div>
      </article>`;
  }

  showMeta(save = {}, metaUpgrades = []) {
    this._save = save || {};
    this._metaUpgrades = Array.isArray(metaUpgrades) ? metaUpgrades : [];
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const filtered = this._metaTab === 'all'
      ? this._metaUpgrades
      : this._metaUpgrades.filter((u) => metaCategory(u) === this._metaTab);
    const tabsHtml = META_TABS.map((t) =>
      `<button type="button" class="gd-meta-tab ${this._metaTab === t.id ? 'gd-tab-on' : ''}" data-act="meta-tab" data-id="${t.id}">${t.label}</button>`
    ).join('');
    const next = nextMetaUnlock(this._save, this._metaUpgrades);
    const nextHtml = next ? `
      <div class="gd-meta-next ${next.affordable ? 'gd-meta-next-ready' : ''}">
        <div class="gd-meta-next-main">
          <div class="gd-meta-next-kicker">${next.affordable ? 'READY TO UNLOCK' : 'NEXT UNLOCK'}</div>
          <div class="gd-meta-next-title">${esc(next.upgrade.name)} <span>${fmt(next.current)}/${fmt(next.cost)} Fangs</span></div>
          <div class="gd-meta-next-desc">${esc(next.upgrade.desc || perLevelText(next.upgrade.perLevel))}</div>
          <div class="gd-meta-next-bar"><div class="gd-meta-next-fill" style="width:${next.pct}%"></div></div>
        </div>
        ${next.affordable ? `<button type="button" class="gd-btn gd-btn-gold gd-btn-small" data-act="meta-buy" data-id="${esc(next.upgrade.id)}">BUY ${fmt(next.cost)}</button>` : ''}
      </div>` : '';
    const cards = filtered.map((u) => this._metaCard(u)).join('');

    this._showScreen('meta', 'gd-meta-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">UPGRADES</h2>
        </div>
        <div class="gd-spacer"></div>
        <button type="button" class="gd-chip gd-chip-gems gd-chip-btn" data-act="shop-open" title="Open Gem Shop">${gemSvg(14)}<span>${fmt(this._save?.gems)}</span></button>
        ${this._skullsChip(this._save)}
      </div>
      ${nextHtml}
      <div class="gd-meta-tabs" role="tablist" aria-label="Upgrade categories">${tabsHtml}</div>
      <div class="gd-meta-grid">${cards || '<p class="gd-screen-sub">No upgrades in this category.</p>'}</div>
      <div class="gd-screen-footer">
        ${this._backBtn()}
      </div>`);
  }

  _metaCard(u) {
    const save = this._save || {};
    const cat = metaCategory(u);
    const level = Math.max(0, Number(save.metaLevels?.[u.id]) || 0);
    const max = Math.max(1, Number(u.max) || 1);
    const maxed = level >= max;
    const cost = Number.isFinite(Number(u.cost))
      ? Number(u.cost)
      : Math.round((Number(u.baseCost) || 0) * Math.pow(Number(u.growth) || 1, level));
    const afford = (Number(save.meta) || 0) >= cost;
    const isUnlock = String(u.id || '').startsWith('unlock_') || /unlock/i.test(u.desc || '');
    const fillPct = Math.round(Math.min(1, level / max) * 100);
    const statLine = u.desc || perLevelText(u.perLevel);
    const cn = metaCurrentNext(u, level);

    return `
      <article class="gd-meta-card gd-cat-${cat} ${maxed ? 'gd-meta-maxed' : afford ? 'gd-meta-afford' : ''}" data-meta-id="${esc(u.id)}">
        <div class="gd-meta-body">
          <div class="gd-meta-icon">${metaIconSvg(u)}</div>
          <div class="gd-meta-name">${esc(u.name || u.id)}</div>
          <div class="gd-meta-prog-wrap">
            <div class="gd-meta-prog"><div class="gd-meta-prog-fill" style="width:${fillPct}%"></div></div>
            <span class="gd-meta-lvl">${level}/${max}</span>
          </div>
          <div class="gd-meta-cur-next ${cn.maxed ? 'gd-cn-max' : ''}">${esc(cn.label || perLevelText(u.perLevel) || statLine)}</div>
          <button type="button" class="gd-meta-buy ${maxed ? 'gd-maxed' : isUnlock && afford ? 'gd-buy-gold' : ''}"
            data-act="meta-buy" data-id="${esc(u.id)}" ${maxed || !afford ? 'disabled' : ''}>
            ${maxed ? `${starSvg(true, 13)} MAX` : `${skullSvg(13, afford ? (isUnlock ? '#1f1c1a' : '#f5eedc') : '#9d9382')} ${fmt(cost)}`}
          </button>
        </div>
      </article>`;
  }

  showSettings(settings = {}) {
    this._settings = { music: 0.8, sfx: 0.8, quality: 'high', ...(settings || {}) };
    const s = this._settings;
    this._settingsScale = (Number(s.music) <= 1 && Number(s.sfx) <= 1) ? 1 : 100;
    const musicPct = Math.round((Number(s.music) || 0) / this._settingsScale * 100);
    const sfxPct = Math.round((Number(s.sfx) || 0) / this._settingsScale * 100);
    const qualities = ['low', 'medium', 'high'];
    if (s.quality && !qualities.includes(s.quality)) qualities.unshift(s.quality);
    const label = (q) => q.charAt(0).toUpperCase() + q.slice(1);
    this._showScreen('settings', 'gd-screen-dim', `
      <div class="gd-panel gd-panel-narrow">
        <div class="gd-modal-head">
          <h2 class="gd-screen-title gd-panel-title">Settings</h2>
        </div>
        <div class="gd-modal-body gd-settings-body">
          <div class="gd-setting-row">
            <label class="gd-setting-label" for="gd-set-music">Music</label>
            <input id="gd-set-music" type="range" min="0" max="100" step="1" value="${musicPct}" data-setting="music">
            <span class="gd-setting-value" data-setting-value="music">${musicPct}%</span>
          </div>
          <div class="gd-setting-row">
            <label class="gd-setting-label" for="gd-set-sfx">Sound FX</label>
            <input id="gd-set-sfx" type="range" min="0" max="100" step="1" value="${sfxPct}" data-setting="sfx">
            <span class="gd-setting-value" data-setting-value="sfx">${sfxPct}%</span>
          </div>
          <div class="gd-setting-row">
            <label class="gd-setting-label" for="gd-set-vibration">Vibration on Keep hit</label>
            <select id="gd-set-vibration" data-setting="vibration">
              <option value="on" ${s.vibration !== false ? 'selected' : ''}>On</option>
              <option value="off" ${s.vibration === false ? 'selected' : ''}>Off</option>
            </select>
          </div>
          <div class="gd-setting-row">
            <label class="gd-setting-label" for="gd-set-adrenaline">Adrenaline FX (slow-mo &amp; vignette)</label>
            <select id="gd-set-adrenaline" data-setting="adrenalineFx">
              <option value="on" ${s.adrenalineFx !== false ? 'selected' : ''}>On</option>
              <option value="off" ${s.adrenalineFx === false ? 'selected' : ''}>Off</option>
            </select>
          </div>
          <div class="gd-setting-row">
            <label class="gd-setting-label" for="gd-set-quality">Quality</label>
            <select id="gd-set-quality" data-setting="quality">
              ${qualities.map((q) => `<option value="${esc(q)}" ${q === s.quality ? 'selected' : ''}>${esc(label(q))}</option>`).join('')}
            </select>
          </div>
          <p class="gd-panel-note">Changes save automatically.</p>
        </div>
        <div class="gd-modal-footer gd-panel-actions">${this._backBtn()}</div>
      </div>`);
  }

  _onSettingInput(e) {
    const input = e.target.closest('[data-setting]');
    if (!input) return;
    const key = input.dataset.setting;
    if (key === 'quality') {
      this._settings.quality = input.value;
    } else if (key === 'vibration') {
      this._settings.vibration = input.value !== 'off';
    } else if (key === 'adrenalineFx') {
      this._settings.adrenalineFx = input.value !== 'off';
    } else {
      const pctVal = Number(input.value) || 0;
      this._settings[key] = this._settingsScale === 1 ? pctVal / 100 : pctVal;
      const out = this.el.screen.querySelector(`[data-setting-value="${key}"]`);
      if (out) out.textContent = `${pctVal}%`;
    }
    if (this._save) this._save.settings = { ...this._settings };
    this.cb.onSettings?.({ ...this._settings });
  }

  showUpgrades(data = {}) {
    const coins = Number(data.coins) || 0;
    const weapons = Array.isArray(data.weapons) ? data.weapons : [];
    const weaponRows = weapons.map((w) => {
      const lv = Number(w.level) || 1;
      const maxLv = Number(w.maxLevel) || MAX_WEAPON_LEVEL;
      const maxed = lv >= maxLv;
      const b1 = w.buy1 || {};
      const b10 = w.buy10 || {};
      const bMax = w.buyMax || {};
      const mTier = Number(w.masteryTier) || 0;
      const masteryBadge = mTier > 0 ? `<span class="gd-upg-mbadge gd-mtier-${mTier}">${uiIcon('star', 11)}M${mTier}</span>` : '';
      const statText = maxed
        ? `DMG <b>${fmtNum(w.dmgNow)}</b> · ${fmtNum(w.rateNow)}/s · MAXED`
        : `DMG <b>${fmtNum(w.dmgNow)}</b> → <b class="gd-upg-next">${fmtNum(w.dmgNext)}</b> · ${fmtNum(w.rateNow)}→${fmtNum(w.rateNext)}/s`;
      const nextMilestoneLv = w.nextMastery?.level || maxLv;
      const prevMilestoneLv = Math.max(0, nextMilestoneLv - 5);
      const msProgPct = maxed
        ? 100
        : Math.max(6, Math.min(100, Math.round(((lv - prevMilestoneLv) / Math.max(1, nextMilestoneLv - prevMilestoneLv)) * 100)));
      const milestoneLine = w.nextMastery
        ? `Next Lv${w.nextMastery.level}: <b>${esc(w.nextMastery.name)}</b>`
        : `${uiIcon('star', 12)} Grandmaster Mastery Unlocked`;
      const uniqueLine = w.uniqueDesc
        ? `<div class="gd-upg-uniq ${w.uniqueUnlocked ? 'gd-upg-uniq-on' : ''}">${w.uniqueUnlocked ? uiIcon('star', 12) + ' ' : ''}${esc(w.uniqueDesc)}</div>`
        : '';
      const comboLine = w.comboTag
        ? `<div class="gd-upg-combo">${esc(w.comboTag)}</div>`
        : '';
      const mergeBadge = w.mergeUnlocked ? `<span class="gd-upg-merge-ok">${uiIcon('check', 11)} MERGE</span>` : '';
      const x10Label = b10.levels > 0 && b10.levels < 10 ? `×${b10.levels}` : '×10';
      const maxLabel = bMax.affordable && bMax.levels > 0 ? `MAX (+${bMax.levels})` : 'MAX';
      return `
        <div class="gd-upg-row ${b1.affordable && !maxed ? 'gd-upg-row-afford' : ''}" data-weapon-id="${esc(w.id)}">
          <div class="gd-upg-row-top">
            <span class="gd-upg-ico">${weaponIconHtml(w, w.kind || 'stream', w.color)}</span>
            <div class="gd-upg-meta">
              <div class="gd-upg-title-line">
                <span class="gd-upg-wname">${esc(w.name)}</span>
                <span class="gd-upg-lvl">Lv ${lv}/${maxLv}</span>
                ${masteryBadge}
                ${mergeBadge}
                ${w.placedCount > 0 ? `<span class="gd-upg-placed">×${w.placedCount}</span>` : ''}
              </div>
              <div class="gd-upg-stat">${statText}</div>
              <div class="gd-upg-prog-row">
                <div class="gd-upg-prog"><div class="gd-upg-prog-fill" style="width:${msProgPct}%"></div></div>
                <span class="gd-upg-prog-lbl">${maxed ? 'MAX' : `→ Lv${nextMilestoneLv}`}</span>
              </div>
              ${uniqueLine}
              <div class="gd-upg-ms">${milestoneLine}</div>
              ${comboLine}
            </div>
          </div>
          <div class="gd-upg-actions">
            <button type="button" class="gd-upg-buy" data-act="buy-weapon-upgrade" data-id="${esc(w.id)}" data-mode="1"
              ${maxed || !b1.affordable ? 'disabled' : ''}>
              <b>×1</b><span>${maxed ? 'MAX' : `${coinSvg(10)}${fmt(b1.totalCost)}`}</span>
            </button>
            <button type="button" class="gd-upg-buy" data-act="buy-weapon-upgrade" data-id="${esc(w.id)}" data-mode="10"
              ${maxed || !b10.affordable ? 'disabled' : ''}>
              <b>${x10Label}</b><span>${maxed ? 'MAX' : `${coinSvg(10)}${fmt(b10.totalCost)}`}</span>
            </button>
            <button type="button" class="gd-upg-buy gd-upg-buy-max" data-act="buy-weapon-upgrade" data-id="${esc(w.id)}" data-mode="max"
              ${maxed || !bMax.affordable ? 'disabled' : ''}>
              <b>${maxLabel}</b><span>${maxed ? 'MAX' : `${coinSvg(10)}${fmt(bMax.totalCost)}`}</span>
            </button>
          </div>
        </div>`;
    }).join('');

    this._showScreen('upgrades', 'gd-screen-dim', `
      <div class="gd-panel gd-upg-panel">
        <div class="gd-upg-head gd-modal-head">
          <div>
            <h2 class="gd-screen-title gd-panel-title">Upgrades</h2>
            ${data.nextUnlock ? `<div class="gd-upg-unlock-hint">${esc(data.nextUnlock)}</div>` : ''}
          </div>
          <span class="gd-chip gd-upg-balance">${coinSvg(14)}<b>${fmt(coins)}</b></span>
        </div>
        <div class="gd-modal-body gd-upg-scroll">
          <div class="gd-upg-list">
            ${weaponRows || '<p class="gd-upg-note">No weapons unlocked yet.</p>'}
          </div>
          <div class="gd-upg-section-title">Keep Defense</div>
          <div class="gd-upg-keep-grid">
            <button type="button" class="gd-upg-btn gd-upg-keep-btn" data-act="buy-upgrade" data-kind="repair" data-id="keep" data-stat="repair"
              ${data.repairCost == null || data.repairCost > coins ? 'disabled' : ''}>
              Repair Keep ${fmtHp(data.health)} → ${fmtHp(Math.min(data.maxHealth, data.health + 20))} HP
              <span>${data.repairCost == null ? 'FULL' : `${coinSvg(10)}${fmt(data.repairCost)}`}</span>
            </button>
            <button type="button" class="gd-upg-btn gd-upg-keep-btn" data-act="buy-upgrade" data-kind="keep" data-id="keep" data-stat="maxhp"
              ${data.keepCost == null || data.keepCost > coins ? 'disabled' : ''}>
              Fortify Keep ${fmtHp(data.maxHealth)} → ${fmtHp(data.maxHealth + 10)} Max HP (Lv ${fmt(data.keepLevel || 0)})
              <span>${data.keepCost == null ? 'MAX' : `${coinSvg(10)}${fmt(data.keepCost)}`}</span>
            </button>
          </div>
        </div>
        <div class="gd-modal-footer gd-panel-actions">
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="upgrades-close">DONE</button>
        </div>
      </div>`);
  }

  showRunHowto() {
    if (this.el.runHowto) this.el.runHowto.hidden = false;
  }

  hideRunHowto() {
    if (this.el.runHowto) this.el.runHowto.hidden = true;
  }

  showHowTo() {
    const quickSteps = `
      <div class="gd-howto-quick">
        <div class="gd-run-howto-step">
          <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17V7l2-2V3h2v2h4V3h2v2l2 2v10H4z"/></svg></span>
          <span class="gd-run-howto-lbl">Defend the Keep</span>
        </div>
        <div class="gd-run-howto-step">
          <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 8h6M7 12h4"/></svg></span>
          <span class="gd-run-howto-lbl">Clear raid → pick reward</span>
        </div>
        <div class="gd-run-howto-step">
          <span class="gd-run-howto-ico"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.8l5-.7L10 2.5z"/></svg></span>
          <span class="gd-run-howto-lbl">Perfect clear → 2 rewards</span>
        </div>
      </div>`;
    const elemsHtml = ELEMENT_INFUSIONS.map((el) =>
      `<div class="gd-guide-row"><span class="gd-guide-dot" style="background:${el.color}"></span><b>${esc(el.name)} (${esc(el.tag)})</b><span>${esc(el.desc)}</span></div>`).join('');
    const combosHtml = DUAL_ELEMENT_COMBOS.map((c) => {
      const pair = c.elements.map((id) => elementById(id)?.name || id).join(' + ');
      return `<div class="gd-guide-row"><span class="gd-guide-dot" style="background:${c.color}"></span><b>${esc(c.name)}</b><span><b>${esc(pair)}</b> — ${esc(c.shortDesc.replace(/^[^:]+:\s*/, ''))}</span></div>`;
    }).join('');
    const roles = [...new Map(WEAPONS.map((w) => [weaponRole(w).tag, weaponRole(w).explain])).entries()]
      .map(([tag, ex]) => `<div class="gd-guide-row"><b class="gd-role-tag">${esc(tag)}</b><span>${esc(ex)}</span></div>`).join('');
    this._showScreen('howto', 'gd-screen-dim', `
      <div class="gd-panel gd-howto-panel">
        <div class="gd-modal-head">
          <h2 class="gd-screen-title gd-panel-title">How to Play</h2>
        </div>
        <div class="gd-modal-body gd-howto-body">
          ${quickSteps}
          <h3 class="gd-guide-head">6 Elements</h3>
          <div class="gd-guide">${elemsHtml}</div>
          <h3 class="gd-guide-head">Dual-Element Combos</h3>
          <div class="gd-guide">${combosHtml}</div>
          <h3 class="gd-guide-head">Weapon Jobs</h3>
          <div class="gd-guide">${roles}</div>
        </div>
        <div class="gd-modal-footer gd-panel-actions">
          ${this._backBtn()}
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="play">${playSvg(13, '#f5eedc')} PLAY</button>
        </div>
      </div>`);
  }

  showShop(save = {}, data = {}) {
    this._save = save || {};
    const gems = Math.floor(Number(this._save.gems) || 0);
    const ownedSet = new Set(this._save.ownedShopWeapons || []);
    const ownedCosmetics = new Set(this._save.ownedCosmetics || []);
    const bundles = Array.isArray(data.bundles) ? data.bundles : [];
    const cosmetics = Array.isArray(data.cosmetics) ? data.cosmetics : [];
    const coinPacks = Array.isArray(data.coinPacks) ? data.coinPacks : [];
    const gemPacks = Array.isArray(data.gemPacks) ? data.gemPacks : [];
    const pendingCoins = Math.floor(Number(this._save.bonusRunCoins) || 0);

    const bundleHtml = bundles.map((b) => {
      const allOwned = b.weaponIds.every((id) => ownedSet.has(id));
      const icons = b.weaponIds.map((wid) => {
        const w = WEAPONS.find((x) => x.id === wid) || WEAPON_BY_ID[wid];
        return `<span class="gd-shop-wico">${weaponIconHtml(w || wid)}</span>`;
      }).join('');
      const affordGems = gems >= b.gemCost;
      return `
        <article class="gd-shop-card gd-shop-bundle ${allOwned ? 'gd-shop-owned' : ''}" data-bundle-id="${esc(b.id)}">
          <div class="gd-shop-card-head">
            <div class="gd-shop-icons">${icons}</div>
            <div class="gd-shop-info">
              <div class="gd-shop-title-row">
                <span class="gd-shop-name">${esc(b.name)}</span>
                <span class="gd-shop-tag">${esc(b.tag || 'BUNDLE')}</span>
              </div>
              <p class="gd-shop-desc">${esc(b.desc)}</p>
            </div>
          </div>
          ${allOwned
            ? `<div class="gd-shop-owned-pill">${uiIcon('check', 12)} OWNED — Equip in runs subject to spots</div>`
            : `<div class="gd-shop-actions">
                <button type="button" class="gd-shop-btn gd-shop-btn-gem" data-act="shop-buy-bundle-gems" data-id="${esc(b.id)}" ${affordGems ? '' : 'disabled'}>
                  ${gemSvg(13)} ${fmt(b.gemCost)} GEMS
                </button>
                <button type="button" class="gd-shop-btn gd-shop-btn-demo" data-act="shop-buy-bundle-demo-prompt" data-id="${esc(b.id)}"
                  data-name="${esc(b.name)}" data-price="${esc(b.bundlePriceLabel)}"
                  data-detail="Simulated demo purchase — no real money charged. Unlocks ${esc(b.name)} + ${fmt(b.bundleBonusGems || 0)} Gems.">
                  ${esc(b.bundlePriceLabel)} <span>+${fmt(b.bundleBonusGems || 0)} Gems</span>
                </button>
              </div>`}
        </article>`;
    }).join('');

    const cosmeticHtml = cosmetics.map((c) => {
      const owned = ownedCosmetics.has(c.id);
      const equipped = c.slot === 'keep'
        ? this._save.equippedKeepSkin === c.id
        : this._save.equippedTurretSkin === c.id;
      const afford = gems >= c.gemCost;
      const slotLbl = c.slot === 'keep' ? 'KEEP SKIN' : 'TURRET SKIN';
      return `
        <article class="gd-shop-mini gd-shop-cosmetic ${equipped ? 'gd-shop-equipped' : owned ? 'gd-shop-owned' : ''}" data-cosmetic-id="${esc(c.id)}">
          <span class="gd-shop-mini-tag">${esc(slotLbl)}</span>
          <span class="gd-cosmetic-swatch" style="background:${esc(c.swatch || '#888')}${c.banner ? `;border-bottom:6px solid ${esc(c.banner)}` : ''}"></span>
          <div class="gd-shop-mini-name">${esc(c.name)}</div>
          ${owned
            ? `<button type="button" class="gd-shop-btn ${equipped ? 'gd-shop-btn-equipped' : 'gd-shop-btn-equip'}" data-act="shop-equip-cosmetic" data-id="${esc(c.id)}">
                ${equipped ? `${uiIcon('check', 12)} EQUIPPED` : 'EQUIP'}
              </button>`
            : `<button type="button" class="gd-shop-btn gd-shop-btn-gem" data-act="shop-buy-cosmetic" data-id="${esc(c.id)}" ${afford ? '' : 'disabled'}>
                ${gemSvg(12)} ${fmt(c.gemCost)}
              </button>`}
        </article>`;
    }).join('');

    const coinHtml = coinPacks.map((c) => {
      const afford = gems >= c.gemCost;
      return `
        <article class="gd-shop-mini" data-coin-pack="${esc(c.id)}">
          <div class="gd-shop-mini-ico">${coinSvg(26)}</div>
          <div class="gd-shop-mini-name">${esc(c.name)}</div>
          <div class="gd-shop-mini-val">+${fmt(c.coins)} Coins</div>
          <button type="button" class="gd-shop-btn gd-shop-btn-gem" data-act="shop-buy-coins" data-id="${esc(c.id)}" ${afford ? '' : 'disabled'}>
            ${gemSvg(12)} ${fmt(c.gemCost)}
          </button>
        </article>`;
    }).join('');

    const gemHtml = gemPacks.map((g) => `
      <article class="gd-shop-mini gd-shop-gem-card" data-gem-pack="${esc(g.id)}">
        <span class="gd-shop-mini-tag">${esc(g.tag || 'DEMO')}</span>
        <div class="gd-shop-mini-ico">${gemSvg(26)}</div>
        <div class="gd-shop-mini-name">${esc(g.name)}</div>
        <div class="gd-shop-mini-val">+${fmt(g.gems)} Gems</div>
        <button type="button" class="gd-shop-btn gd-shop-btn-demo" data-act="shop-buy-gems-prompt" data-id="${esc(g.id)}"
          data-name="${esc(g.name)}" data-price="${esc(g.priceLabel)}"
          data-detail="Simulated demo purchase — no real money will be charged. Grants +${fmt(g.gems)} Gems immediately.">
          ${esc(g.priceLabel)}
        </button>
      </article>`).join('');

    this._showScreen('shop', 'gd-shop-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">Shop</h2>
        </div>
        <div class="gd-spacer"></div>
        ${this._gemsChip(this._save)}
        ${this._skullsChip(this._save)}
      </div>
      <div class="gd-shop-notice">
        Simulated Demo Store — No real payments or external checkout. Earn rare Gems via Boss kills, Daily First Clear, Fun Modes &amp; Achievements.
        ${pendingCoins > 0 ? `<br><b>Banked Bonus Run Coins: +${fmt(pendingCoins)}c</b> (added at next run start)` : ''}
      </div>
      <div class="gd-shop-scroll">
        <h3 class="gd-shop-sec">Specialised Weapon Bundles</h3>
        <div class="gd-shop-bundles">${bundleHtml}</div>
        ${cosmeticHtml ? `<h3 class="gd-shop-sec">Keep &amp; Turret Skins (Cosmetic)</h3><div class="gd-shop-mini-grid">${cosmeticHtml}</div>` : ''}
        <h3 class="gd-shop-sec">Coin Packs (Buy with Gems)</h3>
        <div class="gd-shop-mini-grid">${coinHtml}</div>
        <h3 class="gd-shop-sec">Gem Packs (Simulated Demo Purchase)</h3>
        <div class="gd-shop-mini-grid">${gemHtml}</div>
      </div>
      <div class="gd-screen-footer">
        ${this._backBtn()}
      </div>`);
  }

  _showDemoConfirm({ title, detail, price, confirmAct, confirmId }) {
    if (!this.el.confirmLayer) return;
    this.el.confirmLayer.innerHTML = `
      <div class="gd-panel gd-confirm-modal">
        <div class="gd-modal-head">
          <div class="gd-confirm-kicker">SIMULATED DEMO PURCHASE</div>
          <h3 class="gd-confirm-title">${esc(title)}</h3>
        </div>
        <div class="gd-modal-body">
          <p class="gd-confirm-desc">${esc(detail)}</p>
          <div class="gd-confirm-price">${esc(price)} · $0.00 Real Charge</div>
        </div>
        <div class="gd-modal-footer gd-confirm-actions">
          <button type="button" class="gd-btn gd-btn-small" data-act="demo-confirm-cancel">Cancel</button>
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="${esc(confirmAct)}" data-id="${esc(confirmId)}">Confirm Demo Buy</button>
        </div>
      </div>`;
    this.el.confirmLayer.hidden = false;
  }

  hideDemoConfirm() {
    if (this.el.confirmLayer) {
      this.el.confirmLayer.hidden = true;
      this.el.confirmLayer.innerHTML = '';
    }
  }

  showAchievements(save = {}, achievements = []) {
    this._save = save || {};
    const list = Array.isArray(achievements) ? achievements : [];
    const items = list.map((ach) => ({ ach, st: achievementStatus(ach, this._save) }));
    const claimableCount = items.filter((x) => x.st.claimable).length;
    const completedCount = items.filter((x) => x.st.completed).length;

    const cards = items.map(({ ach, st }) => {
      const rewardBits = [];
      if (ach.gems) rewardBits.push(`<span class="gd-ach-rew gd-ach-gem">${gemSvg(12)}+${fmt(ach.gems)}</span>`);
      if (ach.fangs) rewardBits.push(`<span class="gd-ach-rew gd-ach-fang">${skullSvg(12, '#eab94e')}+${fmt(ach.fangs)}</span>`);
      if (ach.coins) rewardBits.push(`<span class="gd-ach-rew gd-ach-coin">${coinSvg(11)}+${fmt(ach.coins)}c</span>`);
      const btnHtml = st.claimable
        ? `<button type="button" class="gd-ach-claim-btn" data-act="ach-claim" data-id="${esc(ach.id)}">CLAIM</button>`
        : st.claimed
          ? `<span class="gd-ach-done">${uiIcon('check', 12)} CLAIMED</span>`
          : `<span class="gd-ach-pct">${st.pct}%</span>`;
      return `
        <article class="gd-ach-card ${st.claimable ? 'gd-ach-ready' : st.claimed ? 'gd-ach-claimed' : ''}" data-ach-id="${esc(ach.id)}">
          <div class="gd-ach-main">
            <div class="gd-ach-top">
              <span class="gd-ach-name">${esc(ach.name)}</span>
              <div class="gd-ach-rewards">${rewardBits.join('')}</div>
            </div>
            <div class="gd-ach-desc">${esc(ach.desc)}</div>
            <div class="gd-ach-prog-row">
              <div class="gd-ach-prog"><div class="gd-ach-prog-fill" style="width:${st.pct}%"></div></div>
              <span class="gd-ach-count">${fmt(Math.min(st.current, st.target))}/${fmt(st.target)}</span>
            </div>
          </div>
          <div class="gd-ach-side">${btnHtml}</div>
        </article>`;
    }).join('');

    this._showScreen('achievements', 'gd-ach-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">Achievements (${completedCount}/${list.length})</h2>
        </div>
        <div class="gd-spacer"></div>
        ${this._gemsChip(this._save)}
      </div>
      <div class="gd-ach-list">${cards}</div>
      <div class="gd-screen-footer">
        ${this._backBtn()}
        ${claimableCount > 0 ? `<button type="button" class="gd-btn gd-btn-gold gd-btn-small" data-act="ach-claim-all">CLAIM ALL (${claimableCount})</button>` : ''}
      </div>`);
  }

  showFunModes(save = {}, modes = [], daily = null) {
    this._save = save || {};
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const fm = this._save.funModes || {};
    const cards = (Array.isArray(modes) ? modes : []).map((m) => {
      const rec = fm[m.id] || {};
      const bestScore = Math.max(0, Math.floor(Number(rec.bestScore) || 0));
      const wins = Math.max(0, Math.floor(Number(rec.wins) || 0));
      const bestWave = Math.max(0, Math.floor(Number(rec.bestWave) || 0));
      let extraHtml = '';
      if (m.id === 'daily_challenge' && daily) {
        const mods = (daily.modifiers || []).map((x) => `<span class="gd-fun-mod">${esc(x.name)}</span>`).join('');
        const clearedToday = rec.lastDate === daily.dateStr;
        extraHtml = `
          <div class="gd-fun-daily-meta">
            <span class="gd-fun-daily-date">${esc(daily.dateStr)} · ${esc(daily.mapName)}</span>
            <div class="gd-fun-mods">${mods}</div>
            ${clearedToday ? `<span class="gd-fun-done">${uiIcon('check', 12)} PLAYED TODAY</span>` : ''}
          </div>`;
      }
      const statLine = m.id === 'escape'
        ? `Best: ${fmt(bestScore)} pts · Escapes: ${fmt(wins)}`
        : m.id === 'boss_rush'
          ? `Best: ${fmt(bestScore)} pts · Clears: ${fmt(wins)}`
          : m.id === 'endless_night'
            ? `Best: ${fmt(bestScore)} pts · Best Raid: R${fmt(bestWave)}`
            : `Best: ${fmt(bestScore)} pts · Clears: ${fmt(wins)}`;
      return `
        <article class="gd-fun-card" data-fun-id="${esc(m.id)}" style="border-left:4px solid ${esc(m.accent || '#d4a642')}">
          <div class="gd-fun-head">
            <div class="gd-fun-title-wrap">
              ${funModeSvg(m.id, 18)}
              <h3 class="gd-fun-name">${esc(m.name)}</h3>
              <span class="gd-fun-tag">${esc(m.tag || 'MODE')}</span>
            </div>
            <span class="gd-fun-reward">${gemSvg(12)} ${esc(m.rewardText || '')}</span>
          </div>
          <p class="gd-fun-desc">${esc(m.desc || '')}</p>
          ${extraHtml}
          <div class="gd-fun-foot">
            <span class="gd-fun-best">${esc(statLine)}</span>
            <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="fun-mode-start" data-id="${esc(m.id)}">
              ${playSvg(13, '#f5eedc')} PLAY
            </button>
          </div>
        </article>`;
    }).join('');
    this._showScreen('funmodes', 'gd-fun-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">FUN MODES</h2>
        </div>
        <div class="gd-spacer"></div>
        ${this._gemsChip(this._save)}
      </div>
      <div class="gd-fun-list">${cards}</div>
      <div class="gd-screen-footer">
        ${this._backBtn()}
      </div>`);
  }

  showEscapeHUD(snap = {}) {
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    this.hideScreens();
    if (this.el.escapeHud) this.el.escapeHud.hidden = false;
    this.updateEscapeHUD(snap);
  }

  updateEscapeHUD(snap = {}) {
    if (!this.el.escapeHud) return;
    const hp = Math.max(0, Number(snap.hp) || 0);
    const maxHp = Math.max(1, Number(snap.maxHp) || 3);
    if (this.el.escapeHearts) {
      let hearts = '';
      for (let i = 0; i < maxHp; i++) {
        hearts += `<span class="gd-esc-heart ${i < hp ? 'gd-esc-heart-on' : 'gd-esc-heart-off'}">${heartSvg(15)}</span>`;
      }
      this.el.escapeHearts.innerHTML = hearts;
    }
    const pct = Math.max(0, Math.min(100, Math.round(Number(snap.progressPct) || 0)));
    if (this.el.escapeProgFill) this.el.escapeProgFill.style.width = `${pct}%`;
    this._setText(this.el.escapeProgLbl, `${pct}% TO KEEP`);
    this._setText(this.el.escapeScore, fmt(snap.score));
    this._setText(this.el.escapeNear, fmt(snap.nearMisses));
  }

  hideEscapeHUD() {
    if (this.el.escapeHud) this.el.escapeHud.hidden = true;
  }

  showEscapeResult(snap = {}) {
    const won = !!snap.won;
    const rew = snap.rewards || {};
    this._showScreen('escape-result', 'gd-screen-dim', `
      <div class="gd-panel gd-report gd-escape-result">
        <div class="gd-report-crest ${won ? 'gd-crest-win' : 'gd-crest-lose'}">
          <h2 class="gd-report-title">${won ? 'ESCAPED TO KEEP!' : 'SQUASHED!'}</h2>
          <p class="gd-report-sub">Horde Escape Minigame</p>
        </div>
        <div class="gd-modal-body gd-report-body">
          <div class="gd-report-grid">
            <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(snap.score)}</div><div class="gd-report-stat-label">Score</div></div>
            <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(snap.progressPct)}%</div><div class="gd-report-stat-label">Distance</div></div>
            <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(snap.nearMisses)}</div><div class="gd-report-stat-label">Near Misses</div></div>
            <div class="gd-report-stat"><div class="gd-report-stat-value">${fmtNum(snap.survivalSec)}s</div><div class="gd-report-stat-label">Survived</div></div>
          </div>
          <div class="gd-escape-rewards">
            <span class="gd-chip gd-chip-gems">${gemSvg(14)}+${fmt(rew.gems)} Gems</span>
            <span class="gd-chip gd-chip-skulls">${skullSvg(14, '#eab94e')}+${fmt(rew.fangs)} Fangs</span>
            <span class="gd-chip">${coinSvg(14)}+${fmt(rew.bonusCoins)} Next-Run Coins</span>
          </div>
        </div>
        <div class="gd-modal-footer gd-report-footer">
          <div class="gd-report-actions-main">
            <button type="button" class="gd-btn gd-btn-primary" data-act="escape-restart">↻ PLAY AGAIN</button>
            <button type="button" class="gd-btn gd-btn-small" data-act="escape-exit">MENU</button>
          </div>
        </div>
      </div>`);
  }

  hideScreens() {
    this.el.screen.hidden = true;
    this.el.pause.hidden = true;
    this.hideDemoConfirm();
    this._screen = null;
    this.cb.onModalChange?.(false);
  }

  showPause() {
    const rawMech = String(this._hudState.mechanic || '').trim();
    let mechHtml = '';
    if (rawMech) {
      const idx = rawMech.indexOf(':');
      const mName = idx > 0 ? rawMech.slice(0, idx).trim() : 'Map Mechanic';
      const mDesc = idx > 0 ? rawMech.slice(idx + 1).trim() : rawMech;
      mechHtml = `
        <div class="gd-pause-mech">
          <div class="gd-pause-mech-title">${esc(mName)}</div>
          <div class="gd-pause-mech-desc">${esc(mDesc)}</div>
        </div>`;
    }
    this.el.pause.innerHTML = `
      <div class="gd-panel gd-pause-panel">
        <div class="gd-modal-head">
          <h2 class="gd-screen-title gd-panel-title">Paused</h2>
        </div>
        <div class="gd-modal-body gd-pause-body">
          <div class="gd-pause-toggles">
            <button type="button" class="gd-toggle-btn ${!this._muted ? 'gd-toggle-on' : 'gd-ctl-muted'}"
              data-act="mute-toggle" data-ref="pauseMuteBtn" aria-pressed="${!this._muted ? 'true' : 'false'}">
              ${soundSvg(this._muted, 17)}<span>${this._muted ? 'Sound Off' : 'Sound On'}</span>
            </button>
            <button type="button" class="gd-toggle-btn ${this._minimapOpen ? 'gd-toggle-on' : ''}"
              data-act="minimap-toggle" data-ref="pauseMapBtn" aria-pressed="${this._minimapOpen ? 'true' : 'false'}">
              ${mapSvg(17)}<span>${this._minimapOpen ? 'Minimap On' : 'Minimap Off'}</span>
            </button>
          </div>
          ${mechHtml}
          <div class="gd-pause-menu">
            <div class="gd-pause-row2">
              <button type="button" class="gd-btn gd-btn-small" data-act="shop-open">${gemSvg(13)} Shop</button>
              <button type="button" class="gd-btn gd-btn-small" data-act="achievements-open">${trophySvg(13)} Trophies</button>
            </div>
            <div class="gd-pause-row2">
              <button type="button" class="gd-btn gd-btn-small" data-act="howto">How to Play</button>
              <button type="button" class="gd-btn gd-btn-small" data-act="settings-open">Settings</button>
            </div>
          </div>
        </div>
        <div class="gd-modal-footer gd-pause-footer">
          <button type="button" class="gd-btn gd-btn-primary" data-act="resume">${playSvg(15, '#f5eedc')} RESUME</button>
          <div class="gd-pause-row2">
            <button type="button" class="gd-btn gd-btn-small" data-act="restart">↻ Restart</button>
            <button type="button" class="gd-btn gd-btn-danger gd-btn-small" data-act="quit">Quit to Menu</button>
          </div>
        </div>
      </div>`;
    this.el.pause.hidden = false;
    this._screen = this._screen || 'pause';
  }

  hidePause() {
    this.el.pause.hidden = true;
    if (this._screen === 'pause') this._screen = null;
  }

  showReport(report = {}) {
    const r = report || {};
    const raid = Number(r.raid ?? r.waves) || 1;
    const bestRaid = Math.max(raid, Number(r.bestRaid ?? r.raid ?? r.waves) || raid);
    const isNewBest = !!r.isNewBest;
    const totalFangs = Number.isFinite(Number(r.totalFangs)) ? Number(r.totalFangs) : Number(this._save?.meta) || 0;
    const next = r.nextUnlock || null;
    const metaHighlight = r.hasAffordableMeta !== undefined
      ? !!r.hasAffordableMeta
      : !!(next?.affordable);

    const nextHtml = next ? `
      <div class="gd-report-next ${next.affordable ? 'gd-meta-next-ready' : ''}">
        <div class="gd-report-next-row">
          <span>${next.affordable ? '★ READY TO UNLOCK:' : 'NEXT UNLOCK:'} <b>${esc(next.upgrade.name)}</b></span>
          <span>${fmt(next.current)}/${fmt(next.cost)} Fangs</span>
        </div>
        <div class="gd-report-next-desc">${esc(next.upgrade.desc || '')}</div>
        <div class="gd-meta-next-bar"><div class="gd-meta-next-fill" style="width:${next.pct}%"></div></div>
      </div>` : '';

    const fun = r.funMode || null;
    const isWin = !!r.victory;
    const titleText = fun
      ? (isWin ? `${String(fun.name || 'FUN MODE').toUpperCase()} CLEAR!` : `${String(fun.name || 'FUN MODE').toUpperCase()} OVER`)
      : (isWin ? 'VICTORY!' : 'KEEP FALLEN');
    const funBlock = fun ? `
      <div class="gd-fun-report-box">
        <div class="gd-fun-report-row">
          <span><b>SCORE:</b> ${fmt(fun.score)}</span>
          <span><b>BEST:</b> ${fmt(fun.bestScore)} ${fun.isNewBest ? '★' : ''}</span>
        </div>
        <div class="gd-fun-report-row">
          <span>${gemSvg(13)} +${fmt(fun.gems)} Gems</span>
          <span>${coinSvg(13)} +${fmt(fun.bonusCoins)} Next-Run Coins</span>
        </div>
      </div>` : '';

    const dualKeepBlock = r.dualKeep ? `
      <div class="gd-dual-report-box">
        <span class="${(r.health || 0) <= 0 ? 'gd-keep-fell' : ''}">WEST KEEP: <b>${fmt(r.health)}/${fmt(r.maxHealth)}</b></span>
        <span class="${(r.health2 || 0) <= 0 ? 'gd-keep-fell' : ''}">EAST KEEP: <b>${fmt(r.health2)}/${fmt(r.maxHealth2)}</b></span>
        ${r.failedKeepLabel && !isWin ? `<div class="gd-keep-fell-note">${esc(r.failedKeepLabel)} fell — defend both keeps!</div>` : ''}
      </div>` : '';

    this.el.pause.hidden = true;
    this.hideTurretPanel();
    this._clearBanner();
    this.clearToast();
    this._showScreen('report', 'gd-screen-dim', `
      <div class="gd-panel gd-report">
        <div class="gd-report-crest ${isWin ? 'gd-crest-win' : 'gd-crest-lose'}">
          ${(isNewBest || fun?.isNewBest) ? '<div class="gd-new-best-badge">NEW BEST!</div>' : ''}
          <h2 class="gd-report-title">${esc(titleText)}</h2>
          <p class="gd-report-sub">${esc(r.mapName || '')}</p>
        </div>
        <div class="gd-modal-body gd-report-body">
          ${funBlock}
          ${dualKeepBlock}
          <div class="gd-report-grid">
            <div class="gd-report-stat"><div class="gd-report-stat-value">R${fmt(raid)}</div><div class="gd-report-stat-label">Raid</div></div>
            <div class="gd-report-stat ${isNewBest ? 'gd-stat-best' : ''}"><div class="gd-report-stat-value">R${fmt(bestRaid)}</div><div class="gd-report-stat-label">Best</div></div>
            <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.kills)}</div><div class="gd-report-stat-label">Kills</div></div>
            <div class="gd-report-stat gd-stat-skulls"><div class="gd-report-stat-value">${skullSvg(16, '#eab94e')} +${fmt(r.metaEarned)}</div><div class="gd-report-stat-label">${fmt(totalFangs)} Total</div></div>
          </div>
          ${nextHtml}
          <div class="gd-report-highs">
            <div class="gd-report-high"><span class="gd-high-val">${fmt(r.bestStreak || 0)}×</span><span class="gd-high-lbl">Best Streak</span></div>
            <div class="gd-report-high"><span class="gd-high-val">${fmt(r.biggestBlastKills || 0)}</span><span class="gd-high-lbl">Biggest Blast</span></div>
            <div class="gd-report-high"><span class="gd-high-val">${esc(r.closestCall || '—')}</span><span class="gd-high-lbl">Closest Call</span></div>
          </div>
          ${r.defeatSuggestion ? `<p class="gd-report-suggest">${esc(r.defeatSuggestion)}</p>` : ''}
          ${r.leakSource ? `<p class="gd-report-leak">${esc(r.leakSource)}</p>` : ''}
          ${(() => {
            const tags = [];
            if (r.runPatron?.name) tags.push(`<span class="gd-rep-pill" style="border-color:${esc(r.runPatron.color || '#b8764a')}">PATRON: ${esc(r.runPatron.shortName || r.runPatron.name)}</span>`);
            if (r.runKeepsake?.name) tags.push(`<span class="gd-rep-pill" style="border-color:${esc(r.runKeepsake.color || '#c9a24b')}">KEEPSAKE: ${esc(r.runKeepsake.name)}</span>`);
            if ((r.runHeat || 0) > 0) tags.push(`<span class="gd-rep-pill gd-rep-heat">HEAT ${fmt(r.runHeat)} (+${fmt(r.heatCfg?.fangsPct || 0)}% Fangs)</span>`);
            for (const [elId, rank] of Object.entries(r.runElements || {})) {
              if ((Number(rank) || 0) <= 0) continue;
              const el = elementById(elId);
              tags.push(`<span class="gd-rep-pill" style="border-color:${esc(el?.color || '#c45d3b')}">${esc(el?.name || elId)} R${fmt(rank)}</span>`);
            }
            for (const c of r.activeCombos || []) {
              tags.push(`<span class="gd-rep-pill" style="border-color:${esc(c.color || '#93a84a')}">${esc(c.name)}${c.triggers ? ` ×${fmt(c.triggers)}` : ''}</span>`);
            }
            for (const d of r.runDuos || []) {
              tags.push(`<span class="gd-rep-pill gd-rep-duo" style="border-color:${esc(d.color || '#9c6b98')}">DUO: ${esc(d.name)}</span>`);
            }
            return tags.length ? `<div class="gd-report-hades-pills">${tags.join('')}</div>` : '';
          })()}
          ${r.buildRecap ? `<p class="gd-report-build">${esc(r.buildRecap)}</p>` : ''}
          ${r.canDoubleFangs ? `
            <button type="button" class="gd-btn gd-btn-ad-double" data-act="double-skulls">
              <span class="gd-ad-badge">AD</span> 2× FANGS (+${fmt(r.metaEarned)})
            </button>` : r.doubledFangs ? `
            <div class="gd-ad-claimed">✓ 2× FANGS CLAIMED</div>` : ''}
        </div>
        <div class="gd-modal-footer gd-report-footer">
          <div class="gd-report-actions-main">
            <button type="button" class="gd-btn gd-btn-gold gd-report-meta" data-act="meta-open">
              ${skullSvg(17, '#1f1c1a')} UPGRADES
              ${metaHighlight ? '<span class="gd-alert-dot" aria-label="Upgrades available">!</span>' : ''}
            </button>
            <button type="button" class="gd-btn gd-btn-primary" data-act="restart">↻ RUN AGAIN</button>
          </div>
          <div class="gd-report-actions-sub">
            <button type="button" class="gd-btn gd-btn-small" data-act="report-maps">Maps</button>
            <button type="button" class="gd-btn gd-btn-small" data-act="quit">Menu</button>
          </div>
        </div>
      </div>`);
  }

  _affectsTagHtml(affects) {
    if (!affects || !affects.label) return '';
    const icon = String(affects.icon || 'weapons');
    let svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13L13 3M9 3h4v4M3 9l4 4"/></svg>';
    if (icon === 'keep') {
      svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 14V6l2-2V2h2v2h2V2h2v2l2 2v8H3z"/></svg>';
    } else if (icon === 'missile') {
      svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3c-3 0-6 2-8 5l-2 1 2 2 1 2 1-2c3-2 5-5 6-8z"/></svg>';
    } else if (icon === 'new') {
      svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
    } else if (icon === 'run') {
      svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/></svg>';
    } else if (icon !== 'weapons') {
      svg = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12l4-4 3 3 5-7"/><path d="M10 4h4v4"/></svg>';
    }
    return `<span class="gd-card-affects" data-affects="${esc(icon)}">${svg}<span>${esc(affects.label)}</span></span>`;
  }

  _rewardHeaderHtml(opts = {}) {
    const raid = Number(opts.raid) || 1;
    const perfectClear = !!opts.perfectClear;
    const bossCleared = !!opts.bossCleared;
    const pickIndex = Math.max(1, Number(opts.pickIndex) || 1);
    const totalPicks = Math.max(1, Number(opts.totalPicks) || 1);
    let reasonText = `Raid ${fmt(raid)} cleared — choose 1 reward`;
    if (bossCleared && perfectClear) {
      reasonText = `Boss down & 0 leaks — choose ${totalPicks} rewards`;
    } else if (bossCleared) {
      reasonText = 'Boss down — bonus reward';
    } else if (perfectClear) {
      reasonText = `Perfect clear! 0 leaks — choose ${totalPicks} rewards`;
    }
    if (totalPicks > 1) {
      reasonText += ` · Pick ${pickIndex} of ${totalPicks}`;
    }
    const toneClass = perfectClear ? 'gd-perfect-banner gd-reward-reason' : (bossCleared ? 'gd-reward-reason gd-reason-boss' : 'gd-reward-reason');
    const reasonIco = perfectClear ? rewardTypeSvg('perfect', 15) : (bossCleared ? rewardTypeSvg('boss', 15) : uiIcon('check', 14));
    const progHtml = `
      <div class="gd-reward-progress" aria-label="Run progress">
        <span class="gd-prog-step gd-prog-done">${uiIcon('check', 11)} Raid ${fmt(raid)} cleared</span>
        <span class="gd-prog-arrow">→</span>
        <span class="gd-prog-step gd-prog-now">Reward${totalPicks > 1 ? ` ${pickIndex}/${totalPicks}` : ''}</span>
        <span class="gd-prog-arrow">→</span>
        <span class="gd-prog-step">Raid ${fmt(raid + 1)}</span>
      </div>`;
    return `<div class="${toneClass}" data-ref="rewardReason">${reasonIco}<span>${esc(reasonText)}</span></div>${progHtml}`;
  }

  showStartBoons(opts = {}) {
    const patrons = Array.isArray(opts.patrons) ? opts.patrons : [];
    const mapName = opts.mapName || 'Mesa';
    const heatLevel = Number(opts.heatLevel) || 0;
    const heatTag = heatLevel > 0 ? ` · HEAT ${heatLevel}` : '';
    this.hideTurretPanel();
    this.clearToast();
    const cards = patrons.map((raw, idx) => {
      const c = raw || {};
      const color = c.color || '#b8764a';
      const oneLine = String(c.subtitle || c.desc || '').replace(/\s+/g, ' ').trim();
      const diffHtml = c.diff ? `<span class="gd-card-diff">${esc(c.diff)}</span>` : '';
      const affectsHtml = this._affectsTagHtml(c.affects || { icon: 'weapons', label: 'All weapons' });
      return `
        <button type="button" class="gd-draft-card gd-patron-card gd-card-showcase gd-draft-reveal" style="--card-idx:${idx};--card-col:${color}" data-act="start-boon-pick" data-id="${esc(c.id)}" data-rarity="rare">
          <div class="gd-card-art" style="background:${color}22;border-color:${color}">${draftIconHtml(c)}</div>
          <div class="gd-card-meta">
            <div class="gd-card-title-row">
              <span class="gd-draft-title">${esc(c.title || 'Patron')}</span>
              ${affectsHtml}
            </div>
            <span class="gd-card-oneline">${esc(oneLine)}</span>
            ${diffHtml}
          </div>
        </button>`;
    }).join('');
    this._showScreen('start_boon', 'gd-screen-dim gd-draft-screen gd-start-boon-screen', `
      <div class="gd-panel gd-draft-modal gd-start-boon-modal">
        <div class="gd-draft-head gd-modal-head">
          <div class="gd-event-kicker">${esc(mapName.toUpperCase())}${esc(heatTag)}</div>
          <h2 class="gd-draft-heading">CHOOSE PATRON</h2>
          <div class="gd-reward-reason" data-ref="patronReason">Choose your patron — boosts this whole run</div>
        </div>
        <div class="gd-modal-body gd-draft-scroll">
          <div class="gd-draft-grid">${cards}</div>
        </div>
      </div>`);
  }

  showKeepsakeChoice(opts = {}) {
    const keepsakes = Array.isArray(opts.keepsakes) ? opts.keepsakes : [];
    const mapName = opts.mapName || 'Mesa';
    this.hideTurretPanel();
    this.clearToast();
    const cards = keepsakes.map((ks, idx) => {
      const color = ks.color || '#c9a24b';
      const oneLine = String(ks.subtitle || ks.desc || '').replace(/\s+/g, ' ').trim();
      const diffHtml = ks.diff ? `<span class="gd-card-diff">${esc(ks.diff)}</span>` : '';
      const affectsHtml = this._affectsTagHtml(ks.affects || { icon: 'run', label: 'Run' });
      return `
        <button type="button" class="gd-draft-card gd-keepsake-card gd-card-showcase gd-draft-reveal" style="--card-idx:${idx};--card-col:${color}" data-act="keepsake-pick" data-id="${esc(ks.id)}" data-rarity="epic">
          <div class="gd-card-art" style="background:${color}22;border-color:${color}">${draftIconHtml({ iconKey: ks.iconKey, color })}</div>
          <div class="gd-card-meta">
            <div class="gd-card-title-row">
              <span class="gd-draft-title">${esc(ks.name || 'Keepsake')}</span>
              ${affectsHtml}
            </div>
            <span class="gd-card-oneline">${esc(oneLine)}</span>
            ${diffHtml}
          </div>
        </button>`;
    }).join('');
    this._showScreen('keepsake', 'gd-screen-dim gd-draft-screen gd-keepsake-screen', `
      <div class="gd-panel gd-draft-modal gd-start-boon-modal">
        <div class="gd-draft-head gd-modal-head">
          <div class="gd-event-kicker">${esc(mapName.toUpperCase())}</div>
          <h2 class="gd-draft-heading">CHOOSE KEEPSAKE</h2>
          <div class="gd-reward-reason" data-ref="keepsakeReason">Choose a keepsake — passive perk for this whole run</div>
        </div>
        <div class="gd-modal-body gd-draft-scroll">
          <div class="gd-draft-grid">${cards}</div>
        </div>
      </div>`);
  }

  hideStartBoons() {
    if (this._screen === 'start_boon' || this._screen === 'keepsake') this.hideScreens();
  }

  showBuildCombos() {
    const hs = this._hudState || {};
    const runEls = hs.runElements || {};
    const wEls = hs.weaponElements || {};
    const activeCombos = Array.isArray(hs.activeCombos) ? hs.activeCombos : [];
    const activeIds = new Set(activeCombos.map((c) => c.id));
    const duos = Array.isArray(hs.runDuos) ? hs.runDuos : [];
    const elRows = ELEMENT_INFUSIONS.map((el) => {
      const gRank = Math.max(0, Number(runEls[el.id]) || 0);
      const wList = Object.entries(wEls)
        .filter(([, m]) => (Number(m?.[el.id]) || 0) > 0)
        .map(([wid, m]) => `${WEAPON_SHORT[wid] || wid} R${m[el.id]}`);
      const active = gRank > 0 || wList.length > 0;
      const status = gRank > 0 ? `ALL R${gRank}${wList.length ? ` + ${wList.join(', ')}` : ''}` : (wList.length ? wList.join(', ') : 'Inactive');
      return `<div class="gd-combo-el-pill ${active ? 'gd-el-on' : ''}" style="border-color:${el.color}">
        ${elementSvg(el.id, 15)}
        <b>${esc(el.name)}</b><span>${esc(status)}</span>
      </div>`;
    }).join('');
    const comboRows = DUAL_ELEMENT_COMBOS.map((c) => {
      const isOn = activeIds.has(c.id);
      const pair = c.elements.map((id) => elementById(id)?.name || id).join(' + ');
      return `<div class="gd-combo-row ${isOn ? 'gd-combo-active' : ''}" style="border-left-color:${c.color}">
        <div class="gd-combo-row-top">
          <b>${esc(c.name)}</b>
          <span class="gd-combo-pair">${esc(pair)}</span>
          ${isOn ? '<span class="gd-combo-on-tag">ACTIVE</span>' : ''}
        </div>
        <div class="gd-combo-row-desc">${esc(c.shortDesc.replace(/^[^:]+:\s*/, ''))}</div>
      </div>`;
    }).join('');
    const metaBadges = [
      hs.runPatron?.name ? `<span>PATRON: <b>${esc(hs.runPatron.shortName || hs.runPatron.name)}</b></span>` : '',
      hs.runKeepsake?.name ? `<span>KEEPSAKE: <b>${esc(hs.runKeepsake.name)}</b></span>` : '',
      (hs.runHeat || 0) > 0 ? `<span>HEAT: <b>${fmt(hs.runHeat)} (+${fmt(hs.heatCfg?.fangsPct || 0)}% Fangs)</b></span>` : '',
      duos.length ? `<span>DUOS: <b>${esc(duos.map((d) => d.name).join(', '))}</b></span>` : '',
    ].filter(Boolean).join('');

    this._showScreen('combos', 'gd-screen-dim', `
      <div class="gd-panel gd-howto-panel gd-combos-modal">
        <div class="gd-modal-head">
          <h2 class="gd-screen-title gd-panel-title" style="font-size:26px">ELEMENTS &amp; COMBOS</h2>
          ${metaBadges ? `<div class="gd-combos-meta">${metaBadges}</div>` : ''}
        </div>
        <div class="gd-modal-body gd-howto-body">
          <h3 class="gd-guide-head">Your Infused Elements</h3>
          <div class="gd-combo-el-grid">${elRows}</div>
          <h3 class="gd-guide-head">Dual-Element Combos (${activeCombos.length}/${DUAL_ELEMENT_COMBOS.length} Active)</h3>
          <div class="gd-combos-list">${comboRows}</div>
        </div>
        <div class="gd-modal-footer gd-panel-actions">
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="close-combos">CLOSE</button>
        </div>
      </div>`);
  }

  showRewardDoors(opts = {}) {
    const raid = Number(opts.raid) || 1;
    const doors = Array.isArray(opts.doors) ? opts.doors : [];
    this.hideTurretPanel();
    if (!opts.keepToast) this.clearToast();
    this._hudState.nextRaid = raid + 1;
    this._setText(this.el.startWaveSub, `START RAID ${fmt(raid + 1)}`);

    const headerHtml = this._rewardHeaderHtml(opts);
    const unlockedBanner = opts.unlockedNotice
      ? `<div class="gd-draft-unlock-banner">${esc(opts.unlockedNotice)}</div>`
      : '';

    const doorHtml = doors.map((d, idx) => {
      const col = d.color || '#b8764a';
      const iconHtml = d.id === 'weapon'
        ? rewardTypeSvg('weapon', 40)
        : rewardTypeSvg('boon', 40);
      const shortSub = d.id === 'weapon'
        ? 'Pick 1 of 3: new weapon, weapon level-up, or Ballista pierce.'
        : 'Pick 1 of 3: element powers, Keep HP, or Missile upgrades.';
      const affects = d.id === 'weapon'
        ? { icon: 'weapons', label: 'Weapons' }
        : { icon: 'run', label: 'Boons & Keep' };
      return `
        <button type="button" class="gd-draft-card gd-door-showcase gd-card-showcase gd-draft-reveal" style="--card-idx:${idx};--card-col:${col}" data-act="reward-door-pick" data-id="${esc(d.id)}" data-rarity="rare">
          <div class="gd-card-art" style="background:${col}24;border-color:${col}">${iconHtml}</div>
          <div class="gd-card-meta">
            <div class="gd-card-title-row">
              <span class="gd-draft-title">${esc(d.id === 'weapon' ? 'WEAPON REWARD' : `${String(d.patron || 'BOON').split(',')[0].toUpperCase()} BOONS`)}</span>
              ${this._affectsTagHtml(affects)}
            </div>
            <span class="gd-card-oneline">${esc(shortSub)}</span>
          </div>
        </button>`;
    }).join('');

    this._showScreen('doors', 'gd-screen-dim gd-draft-screen gd-doors-screen', `
      <div class="gd-panel gd-draft-modal gd-doors-modal">
        <div class="gd-draft-head gd-modal-head">
          ${headerHtml}
          ${unlockedBanner}
          <h2 class="gd-draft-heading">CHOOSE REWARD TYPE</h2>
        </div>
        <div class="gd-modal-body gd-draft-scroll">
          <div class="gd-doors-grid">${doorHtml}</div>
        </div>
      </div>`);
    if (opts.perfectClear) this._spawnPerfectConfetti();
  }

  hideRewardDoors() {
    if (this._screen === 'doors') this.hideScreens();
  }

  showRewardDraft(opts = {}) {
    const raid = Number(opts.raid ?? opts.wave) || 1;
    const choices = Array.isArray(opts.choices) ? opts.choices : [];
    const rerollsLeft = Math.max(0, Math.floor(Number(opts.rerollsLeft) || 0));
    const gemRerollCost = Math.max(1, Math.floor(Number(opts.gemRerollCost) || 5));
    const gems = Math.max(0, Math.floor(Number(opts.gems ?? this._save?.gems) || 0));
    const skipFangs = Math.max(0, Math.round(Number(opts.skipFangs ?? opts.skipCoins) || 0));
    const roomTitle = opts.rewardType === 'weapon'
      ? 'WEAPON REWARD'
      : (opts.rewardType === 'boon' ? `${String(opts.patron?.shortName || 'BOON').toUpperCase()} BOONS` : `RAID ${fmt(raid)} REWARD`);
    this.hideTurretPanel();
    this.clearToast();
    this._hudState.nextRaid = raid + 1;
    this._setText(this.el.startWaveSub, `START RAID ${fmt(raid + 1)}`);

    const cards = choices.map((raw, idx) => {
      const c = raw || {};
      const cat = String(c.category || 'relic').toLowerCase();
      const meta = DRAFT_CAT_META[cat] || { label: c.tag || 'REWARD', color: '#b8764a' };
      const col = c.color || meta.color;
      const title = c.title || c.name || c.id || 'Reward';
      const rarity = String(c.rarity || 'common').toLowerCase();
      const oneLine = String(c.plainLine || c.subtitle || c.desc || '').replace(/\s+/g, ' ').trim();
      const showRarity = rarity !== 'common';
      const rarityPip = showRarity
        ? `<span class="gd-card-rarity-pip gd-rarity-${esc(rarity)}">${esc(cat === 'duo_boon' ? 'DUO' : rarity.toUpperCase())}</span>`
        : '';
      const affects = c.affects || (
        cat === 'new_weapon' ? { icon: 'new', label: 'New weapon' }
        : cat === 'keep_boon' ? { icon: 'keep', label: 'Keep' }
        : cat === 'ability' ? { icon: 'missile', label: 'Missile' }
        : cat === 'pierce_boon' ? { icon: 'ballista', label: 'Ballista' }
        : cat === 'economy' ? { icon: 'run', label: 'Run' }
        : { icon: 'weapons', label: 'All weapons' }
      );
      const diffHtml = c.diff ? `<span class="gd-card-diff">${esc(c.diff)}</span>` : '';
      return `
        <button type="button" class="gd-draft-card gd-card-showcase ${cat === 'duo_boon' ? 'gd-card-duo' : ''} ${cat === 'pom' ? 'gd-card-pom' : ''} gd-draft-reveal" style="--card-idx:${idx};--card-col:${col}" data-act="draft-pick" data-id="${esc(c.id)}" data-cat="${esc(cat)}" data-rarity="${esc(rarity)}">
          <div class="gd-card-art" style="background:${col}24;border-color:${col}">${draftIconHtml(c)}</div>
          <div class="gd-card-meta">
            <div class="gd-card-title-row">
              <span class="gd-draft-title">${esc(title)}</span>
              ${rarityPip}
            </div>
            <div class="gd-card-sub-row">${this._affectsTagHtml(affects)}${diffHtml}</div>
            <span class="gd-card-oneline">${esc(oneLine)}</span>
          </div>
        </button>`;
    }).join('');

    const headerHtml = this._rewardHeaderHtml(opts);
    const unlockedBanner = opts.unlockedNotice
      ? `<div class="gd-draft-unlock-banner">${esc(opts.unlockedNotice)}</div>`
      : '';

    const rerollBtnHtml = rerollsLeft > 0
      ? `<button type="button" class="gd-btn gd-btn-small gd-draft-reroll" data-act="draft-reroll">
          ${rerollSvg(14, '#f5eedc')} Reroll (${rerollsLeft})
        </button>`
      : `<button type="button" class="gd-btn gd-btn-small gd-draft-reroll gd-draft-gem-reroll" data-act="draft-gem-reroll" ${gems < gemRerollCost ? 'disabled' : ''}>
          ${gemSvg(13)} Reroll (${fmt(gemRerollCost)})
        </button>`;

    this._showScreen('draft', 'gd-screen-dim gd-draft-screen', `
      <div class="gd-panel gd-draft-modal">
        <div class="gd-draft-head gd-modal-head">
          ${headerHtml}
          ${unlockedBanner}
          <h2 class="gd-draft-heading">${esc(roomTitle)}</h2>
        </div>
        <div class="gd-modal-body gd-draft-scroll">
          <div class="gd-draft-grid">${cards}</div>
        </div>
        <div class="gd-modal-footer gd-draft-foot">
          ${rerollBtnHtml}
          <button type="button" class="gd-btn gd-btn-small gd-draft-skip" data-act="draft-skip">
            ${uiIcon('skip', 13)} Skip (+${fmt(skipFangs)} ${skullSvg(12, '#eab94e')})
          </button>
        </div>
      </div>`);
  }

  hideRewardDraft() {
    if (this._screen === 'draft' || this._screen === 'perk' || this._screen === 'doors' || this._screen === 'start_boon') this.hideScreens();
  }

  showEventChoice(ev = {}) {
    if (!ev || !Array.isArray(ev.options)) return;
    this.hideTurretPanel();
    const cards = ev.options.map((opt) => {
      const tag = String(opt.tag || 'CHOICE').toUpperCase();
      const isRisk = tag === 'RISK';
      return `
        <button type="button" class="gd-event-card ${isRisk ? 'gd-event-risk' : 'gd-event-safe'}" data-act="event-pick" data-id="${esc(opt.id)}">
          <span class="gd-event-tag">${esc(tag)}</span>
          <span class="gd-event-title">${esc(opt.title || '')}</span>
          <span class="gd-event-up">+ ${esc(opt.upside || '')}</span>
          <span class="gd-event-down">${isRisk || (opt.downside && opt.downside !== 'No downside') ? uiIcon('warn', 12) + ' ' : ''}${esc(opt.downside || '')}</span>
        </button>`;
    }).join('');
    this._showScreen('event', 'gd-screen-dim gd-event-screen', `
      <div class="gd-panel gd-event-modal">
        <div class="gd-modal-head">
          <div class="gd-event-kicker">BETWEEN-WAVE EVENT</div>
          <h2 class="gd-draft-heading">${esc(ev.title || 'Roadside Encounter')}</h2>
          <p class="gd-draft-sub">${esc(ev.subtitle || 'Choose one or skip.')}</p>
        </div>
        <div class="gd-modal-body gd-draft-scroll">
          <div class="gd-event-grid">${cards}</div>
        </div>
        <div class="gd-modal-footer gd-draft-foot">
          <button type="button" class="gd-btn gd-btn-small gd-draft-skip" data-act="event-skip">SKIP EVENT</button>
        </div>
      </div>`);
  }

  hideEventChoice() {
    if (this._screen === 'event') this.hideScreens();
  }

  showPerkDraft(choices = [], wave = 2) {
    this.showRewardDraft({ raid: wave, choices, rerollsLeft: 0, skipCoins: 0 });
  }

  hidePerkDraft() {
    this.hideRewardDraft();
  }

  showReviveOffer(heal = 8, wave = 1, opts = {}) {
    this.hideTurretPanel();
    const gemCost = Math.max(1, Math.floor(Number(opts?.gemCost) || 12));
    const gems = Math.max(0, Math.floor(Number(opts?.gems ?? this._save?.gems) || 0));
    const snapHp = Math.max(1, Math.round(Number(opts?.startHealth ?? heal) || 1));
    this._showScreen('revive', 'gd-screen-dim', `
      <div class="gd-panel gd-revive-modal">
        <div class="gd-revive-crest gd-modal-head">
          <h2 class="gd-report-title">KEEP BREACHED!</h2>
          <p class="gd-report-sub">Raid ${fmt(wave)} · One-time Revive</p>
        </div>
        <div class="gd-modal-body">
          <p class="gd-revive-desc">Restart <strong>Raid ${fmt(wave)}</strong> from the beginning with your wave-start <strong>${fmt(snapHp)} Keep HP</strong> and wave-start coins restored. All placed weapons &amp; upgrades are kept.</p>
        </div>
        <div class="gd-modal-footer gd-revive-actions">
          <button type="button" class="gd-btn gd-btn-ad-double" data-act="revive-ad">
            <span class="gd-ad-badge">AD</span> Revive: restart Raid ${fmt(wave)}
          </button>
          <button type="button" class="gd-btn gd-btn-gem" data-act="revive-gems" ${gems < gemCost ? 'disabled' : ''}>
            ${gemSvg(14)} Revive: restart Raid ${fmt(wave)} (${fmt(gemCost)} GEMS)
          </button>
          <button type="button" class="gd-btn gd-btn-small" data-act="revive-decline">End Run</button>
        </div>
      </div>`);
  }

  hideReviveOffer() {
    if (this._screen === 'revive') this.hideScreens();
  }

  // ---------- HUD ----------

  showHUD() {
    this.hideScreens();
    this.hideTurretPanel();
    this.hideRunHowto();
    this._clearBanner();
    this.clearToast();
    this.el.hud.hidden = false;
    this.el.hud.classList.remove('gd-low-hp', 'gd-in-battle', 'gd-aim-open');
    this._pendingAim = false;
    this._hudState.raid = null;
    this._hudState.nextRaid = null;
    this._hudState.usedSpots = null;
    this._hudState.maxSpots = null;
    this._hudState.relics = [];
    this._hudState.streak = 0;
    this._relicSig = '';
    if (this.el.relicBar) {
      this.el.relicBar.innerHTML = '';
      this.el.relicBar.hidden = true;
    }
    if (this.el.spotsChip) this.el.spotsChip.classList.remove('gd-spots-full');
    this.el.hud.classList.add('gd-in-build');
    this.el.startWave.hidden = false;
    if (this.el.waveProgress) this.el.waveProgress.hidden = true;
    if (this.el.remainingLine) this.el.remainingLine.hidden = true;
    if (this.el.streakBox) this.el.streakBox.hidden = true;
  }

  // Streak bonus: kept silent in simplified HUD (no gameplay clutter).
  streakBonusTick() {}

  // Leak feedback: aggregated tiny -HP tick by the heart + pill pulse.
  // No center toast, no per-leak spam, never covers counters/map.
  leakTick(dmg) {
    const d = Number(dmg) || 0;
    if (d <= 0) return;
    this._leakAgg = (this._leakAgg || 0) + d;
    if (this.el.hpTick) {
      this._setText(this.el.hpTick, `-${fmtHp(this._leakAgg)}`);
      this.el.hpTick.hidden = false;
      this.el.hpTick.classList.remove('gd-hp-tick-show');
      void this.el.hpTick.offsetWidth;
      this.el.hpTick.classList.add('gd-hp-tick-show');
    }
    if (this.el.healthBox) {
      this.el.healthBox.classList.remove('gd-hp-pulse', 'gd-hp-shake');
      void this.el.healthBox.offsetWidth;
      this.el.healthBox.classList.add('gd-hp-pulse', 'gd-hp-shake');
      clearTimeout(this._hpShakeTimer);
      this._hpShakeTimer = setTimeout(() => this.el.healthBox?.classList.remove('gd-hp-shake'), 320);
    }
    clearTimeout(this._leakTickTimer);
    this._leakTickTimer = setTimeout(() => {
      this._leakAgg = 0;
      if (this.el.hpTick) this.el.hpTick.hidden = true;
    }, 1400);
  }

  pulseEdge(tone = 'surge') {
    const el = this.el?.edgePulse;
    if (!el) return;
    el.dataset.tone = tone;
    el.classList.remove('gd-edge-pulse-on');
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('gd-edge-pulse-on');
    clearTimeout(this._edgePulseTimer);
    this._edgePulseTimer = setTimeout(() => {
      el.classList.remove('gd-edge-pulse-on');
      el.hidden = true;
    }, 760);
  }

  showBanner(title, sub = '', tone = 'wave') {
    const el = this.el.banner;
    if (!el || !title) return;
    const safeTone = ['wave', 'surge', 'boss', 'win'].includes(tone) ? tone : 'wave';
    el.dataset.tone = safeTone;
    if (this.el.bannerIcon) {
      this.el.bannerIcon.innerHTML = safeTone === 'boss'
        ? uiIcon('boss', 28)
        : safeTone === 'surge'
          ? uiIcon('surge', 26)
          : safeTone === 'win'
            ? rewardTypeSvg('perfect', 26)
            : uiIcon('raid', 26);
    }
    this._setText(this.el.bannerTitle, title);
    const hasSub = Boolean(sub);
    this.el.bannerSub.hidden = !hasSub;
    if (hasSub) this._setText(this.el.bannerSub, sub);
    el.classList.remove('gd-banner-show');
    el.hidden = false;
    // Force reflow so back-to-back banners replay the pop animation cleanly
    void el.offsetWidth;
    el.classList.add('gd-banner-show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      el.classList.remove('gd-banner-show');
      el.hidden = true;
    }, 1850);
  }

  _updateSpotsChip(used, max) {
    if (!this.el.spotsChip) return;
    const u = Math.max(0, Number(used) || 0);
    const m = Number(max);
    if (!Number.isFinite(m) || m <= 0) {
      this.el.spotsChip.hidden = true;
      return;
    }
    this.el.spotsChip.hidden = false;
    this._setText(this.el.spotsVal, `${fmt(u)}/${fmt(m)}`);
    this.el.spotsChip.classList.toggle('gd-spots-full', u >= m);
    this.el.spotsChip.setAttribute('aria-label', `${u} of ${m} weapon spots filled`);
  }

  updateHUD(state = {}) {
    const s = state || {};
    this._hudState = { ...this._hudState, ...s };
    if (this.el.hud.hidden && this.el.screen.hidden) this.el.hud.hidden = false;

    if (s.coins != null) {
      const coinsChanged = Number(s.coins) !== this._coins;
      this._coins = Number(s.coins) || 0;
      this._setText(this.el.coins, fmt(this._coins));
      if (coinsChanged) {
        this._refreshHotbarAfford();
        this._refreshTurretAfford();
      }
    }
    if (s.kills != null) {
      if (this.el.kills) this._setText(this.el.kills, fmt(s.kills));
      if (this.el.killsBattle) this._setText(this.el.killsBattle, fmt(s.kills));
    }
    if (s.metaEarned != null && this.el.metaLine) {
      this.el.metaLine.hidden = !(Number(s.metaEarned) > 0);
      if (this.el.metaEarned) this._setText(this.el.metaEarned, fmt(s.metaEarned));
    }
    if (s.usedSpots != null || s.maxSpots != null) {
      this._updateSpotsChip(this._hudState.usedSpots, this._hudState.maxSpots);
    }
    if (Array.isArray(s.relics) && this.el.relicBar) {
      const sig = s.relics.map((r) => `${r.id}:${r.name || ''}`).join('|');
      if (sig !== this._relicSig) {
        this._relicSig = sig;
        this.el.relicBar.innerHTML = s.relics.map((r) => `
          <button type="button" class="gd-relic-badge ${r.cursed ? 'gd-relic-cursed' : ''}" data-act="relic-info" data-id="${esc(r.id)}"
            title="${esc([r.name, r.desc].filter(Boolean).join(' — '))}" aria-label="${esc(r.name || r.id)}">
            ${relicSvg(r.id || r.icon, 15)}
          </button>`).join('');
        this.el.relicBar.hidden = s.relics.length === 0;
      }
    }

    const health = Number(this._hudState.health);
    const maxHealth = Number(this._hudState.maxHealth);
    const dualKeep = !!this._hudState.dualKeep;
    if (Number.isFinite(health) && Number.isFinite(maxHealth) && maxHealth > 0) {
      const frac = Math.max(0, Math.min(1, health / maxHealth));
      this._setText(this.el.healthLabel, dualKeep ? `W ${fmtHp(health)}/${fmtHp(maxHealth)}` : `${fmtHp(health)}/${fmtHp(maxHealth)}`);
      const w = `${Math.round(frac * 1000) / 10}%`;
      if (this.el.healthFill.style.width !== w) this.el.healthFill.style.width = w;
      let low = frac <= 0.3;
      if (this.el.healthBox2) {
        this.el.healthBox2.hidden = !dualKeep;
        if (dualKeep) {
          const h2 = Number(this._hudState.health2 ?? health);
          const m2 = Number(this._hudState.maxHealth2 ?? maxHealth) || maxHealth;
          const frac2 = Math.max(0, Math.min(1, h2 / m2));
          this._setText(this.el.healthLabel2, `E ${fmtHp(h2)}/${fmtHp(m2)}`);
          const w2 = `${Math.round(frac2 * 1000) / 10}%`;
          if (this.el.healthFill2 && this.el.healthFill2.style.width !== w2) this.el.healthFill2.style.width = w2;
          this.el.healthBox2.classList.toggle('gd-health-low', frac2 <= 0.3);
          if (frac2 <= 0.3) low = true;
        }
      }
      this.el.healthBox.classList.toggle('gd-health-low', frac <= 0.3);
      this.el.hud.classList.toggle('gd-low-hp', low && !s.nearBreach);
    }

    if (this.el.objChip) {
      const objTxt = String(this._hudState.objectiveText || '').trim();
      this.el.objChip.hidden = !objTxt;
      if (objTxt) {
        this._setText(this.el.objChip, objTxt);
        this.el.objChip.classList.toggle('gd-obj-done', !!this._hudState.objectiveDone);
      }
    }
    if (this.el.mercyChip) {
      const mercyTxt = String(this._hudState.mercyLabel || '').trim();
      this.el.mercyChip.hidden = !mercyTxt;
      if (mercyTxt) this._setText(this.el.mercyChip, mercyTxt);
    }
    if (this.el.overdriveChip) {
      const odSec = Math.max(0, Math.floor(Number(this._hudState.overdriveSec) || 0));
      this.el.overdriveChip.hidden = odSec <= 0;
      this.el.hud.classList.toggle('gd-overdrive', odSec > 0);
      if (odSec > 0) this._setText(this.el.overdriveChip, `OVERDRIVE ${odSec}s`);
    }
    if (this.el.weatherChip) {
      const wTxt = String(this._hudState.weatherLabel || '').trim();
      this.el.weatherChip.hidden = !wTxt;
      if (wTxt) this._setText(this.el.weatherChip, wTxt);
    }

    if (s.nearBreach != null || s.state != null) {
      const breach = !!(this._hudState.nearBreach) && String(this._hudState.state || '').toLowerCase() === 'battle';
      this.el.hud.classList.toggle('gd-near-breach', breach);
    }

    if (this.el.phaseChip && (s.phaseLabel != null || s.phaseTone != null || s.state != null)) {
      const inBat = String(this._hudState.state || '').toLowerCase() === 'battle';
      const lbl = String(this._hudState.phaseLabel || '').trim();
      const tone = String(this._hudState.phaseTone || 'surge');
      const show = inBat && !!lbl;
      this.el.phaseChip.hidden = !show;
      if (show) {
        this._setText(this.el.phaseChip, lbl);
        if (this.el.phaseChip.dataset.tone !== tone) this.el.phaseChip.dataset.tone = tone;
      }
    }

    if (s.raid != null || s.wave != null || s.nextRaid != null || s.wavesTotal != null || s.mode != null) {
      const raid = s.raid != null
        ? (Number(s.raid) || 1)
        : (s.wave != null ? (Number(s.wave) || 1) : (Number(this._hudState.raid ?? this._hudState.wave) || 1));
      const nextRaid = s.nextRaid != null
        ? (Number(s.nextRaid) || 1)
        : (this._hudState.nextRaid ?? raid);
      this._hudState.raid = raid;
      this._hudState.nextRaid = nextRaid;
      this._setText(this.el.wave, `RAID ${fmt(raid)}`);
      this._setText(this.el.startWaveSub, `START RAID ${fmt(nextRaid)}`);
    }

    const st = String(this._hudState.state || '').toLowerCase();
    const inBattle = st === 'battle';
    if (s.state != null && st !== 'paused' && st !== 'pause') {
      const inBuild = BUILD_STATES.has(st);
      this.el.startWave.hidden = !inBuild;
      this.el.hud.classList.toggle('gd-in-build', inBuild);
      this.el.hud.classList.toggle('gd-in-battle', inBattle);
      const hpNow = Number(this._hudState.health);
      const hpMax = Math.max(1, Number(this._hudState.maxHealth) || 100);
      this.el.hud.classList.toggle('gd-low-hp-edge', inBattle && Number.isFinite(hpNow) && hpNow > 0 && hpNow <= hpMax * 0.30);
      if (this.el.remainingLine) this.el.remainingLine.hidden = !inBattle;
      if (this.el.waveProgress) this.el.waveProgress.hidden = !inBattle;
      if (this.el.rewardPreview) {
        const rp = this._hudState.nextRewardPreview;
        this.el.rewardPreview.hidden = !inBuild || !rp;
        if (rp && this.el.rewardPreviewText) {
          this._setText(this.el.rewardPreviewText, `NEXT: ${rp.label || 'Arsenal / Boons'}`);
        }
        if (rp && this.el.rewardPreviewIcons && Array.isArray(rp.doors)) {
          const d0 = rp.doors[0];
          const d1 = rp.doors[1];
          const icoHtml = `${iconSvg('stream', d0?.color || '#b8764a')}${relicSvg(d1?.iconKey === 'frost' ? 'frost_shatter' : d1?.iconKey === 'acid' ? 'blood_ledger' : 'volatile_burn', 12)}`;
          if (this._lastRpIco !== icoHtml) {
            this._lastRpIco = icoHtml;
            this.el.rewardPreviewIcons.innerHTML = icoHtml;
          }
        }
      }
      this._syncAimBar();
      this._syncHotbarMore();
    }

    if (this.el.keepsakeChip) {
      const ks = this._hudState.runKeepsake;
      this.el.keepsakeChip.hidden = !ks;
      if (ks) {
        this._setText(this.el.keepsakeChip, `KS: ${ks.shortLabel || ks.name}`);
        this.el.keepsakeChip.style.borderColor = ks.color || '#c9a24b';
        this.el.keepsakeChip.title = `${ks.name}: ${ks.subtitle || ks.desc || ''}`;
      }
    }
    if (this.el.heatChip) {
      const h = Number(this._hudState.runHeat) || 0;
      this.el.heatChip.hidden = h <= 0;
      if (h > 0) this._setText(this.el.heatChip, `HEAT ${h}`);
    }
    if (this.el.buildComboBtn) {
      const inBuildNow = BUILD_STATES.has(st);
      const showBtn = inBuildNow || inBattle;
      this.el.buildComboBtn.hidden = !showBtn;
      if (showBtn) {
        const activeCnt = Array.isArray(this._hudState.activeCombos) ? this._hudState.activeCombos.length : 0;
        const elCnt = Object.values(this._hudState.runElements || {}).filter((v) => (Number(v) || 0) > 0).length;
        this._setText(this.el.buildComboBtn, activeCnt > 0 ? `COMBOS (${activeCnt})` : (elCnt > 0 ? `ELEM (${elCnt})` : 'COMBOS'));
      }
    }

    if (s.remaining != null || s.coming != null || s.alive != null) {
      if (this.el.remainingLine) this.el.remainingLine.hidden = true;
      if (this.el.counters) {
        this.el.counters.hidden = true;
      }
    }

    if (s.waveProgress != null) {
      const wp = Math.max(0, Math.min(1, Number(s.waveProgress) || 0));
      const pw = `${Math.round(wp * 1000) / 10}%`;
      if (this.el.waveProgressFill && this.el.waveProgressFill.style.width !== pw) this.el.waveProgressFill.style.width = pw;
      if (this.el.pctBattle) this._setText(this.el.pctBattle, `${Math.round(wp * 100)}%`);
    }

    if (s.streak != null || s.kills != null || s.state != null) {
      const streak = Number(this._hudState.streak) || 0;
      const hot = inBattle && streak >= 25;
      const tier = streakTierFor(streak);
      if (this.el.streakBox) {
        this.el.streakBox.hidden = !hot;
        if (hot) {
          this._setText(this.el.streakNum, `${fmt(streak)}×`);
          if (this.el.streakTier) this._setText(this.el.streakTier, tier > 0 ? ` T${tier}` : '');
        }
      }
      if (this.el.killsBox) this.el.killsBox.hidden = true;
    }

    if (s.speed != null) this._markSpeed(Number(s.speed) || 1);
    if (this.el.supplyBtn) {
      const inBuild = BUILD_STATES.has(st);
      const supplyLeft = Number(this._hudState.supplyLeft) || 0;
      const showSupply = inBuild && supplyLeft > 0;
      this.el.supplyBtn.hidden = !showSupply;
      if (showSupply && this.el.supplyAmt) {
        this._setText(this.el.supplyAmt, `+${fmt(this._hudState.supplyAmount || 110)}c`);
      }
    }
    if (this.el.threatChip) {
      const threat = String(this._hudState.nextWaveThreat || '').trim();
      const showThreat = BUILD_STATES.has(st) && !!threat;
      this.el.threatChip.hidden = !showThreat;
      if (showThreat) this._setText(this.el.threatChip, threat);
    }
    if (this.el.clearLayoutBtn) {
      const inBuild = BUILD_STATES.has(st);
      const hasTurrets = (Number(this._hudState.usedSpots) || 0) > 0;
      this.el.clearLayoutBtn.hidden = !(inBuild && hasTurrets);
    }
    if (s.biome != null) {
      const nextBiome = String(s.biome || '').toLowerCase() || null;
      if (nextBiome !== this._mapBiome) {
        this._mapBiome = nextBiome;
        this._syncHotbarRealmTags();
      }
    }
  }

  killMilestonePop() {
    const el = this.el?.killedWrap;
    if (!el) return;
    el.classList.remove('gd-kill-pop');
    void el.offsetWidth;
    el.classList.add('gd-kill-pop');
    clearTimeout(this._killPopTimer);
    this._killPopTimer = setTimeout(() => el.classList.remove('gd-kill-pop'), 520);
  }

  _isBiomeNative(w) {
    if (!w || isTrapWeapon(w)) return false;
    if (w.biomeBonus) return true;
    const activeBiome = this._mapBiome || this._hudState?.biome || null;
    if (activeBiome && w.biome) {
      return String(w.biome).toLowerCase() === String(activeBiome).toLowerCase();
    }
    return !activeBiome && !!w.biomeNative;
  }

  _syncHotbarRealmTags() {
    if (!this.el.hotbar) return;
    for (const btn of this.el.hotbar.children) {
      const w = this._weapons.find((x) => String(x.id) === String(btn.dataset.id));
      const native = this._isBiomeNative(w);
      btn.classList.toggle('gd-biome-native', native);
      let tag = btn.querySelector('.gd-weapon-realm');
      if (native && !tag) {
        tag = document.createElement('span');
        tag.className = 'gd-weapon-realm';
        tag.textContent = 'MAP';
        btn.appendChild(tag);
      } else if (!native && tag) {
        tag.remove();
      }
    }
  }

  showHotbar(weapons = [], selectedId = null, coins = 0, unlockedIds = null, counts = {}, caps = {}, mapBiome = null, spots = null) {
    this._weapons = Array.isArray(weapons) ? weapons : [];
    this._selectedId = selectedId ?? null;
    this._counts = counts || {};
    this._caps = caps || {};
    if (mapBiome != null) this._mapBiome = String(mapBiome || '').toLowerCase() || null;
    if (coins != null) this._coins = Number(coins) || 0;
    if (spots && typeof spots === 'object') {
      this._hudState.usedSpots = spots.used;
      this._hudState.maxSpots = spots.max;
      this._updateSpotsChip(spots.used, spots.max);
    }
    this._unlockedIds = unlockedIds == null ? null
      : (unlockedIds instanceof Set ? unlockedIds : new Set(unlockedIds));
    // Hotbar removed in Hades-run redesign (weapons come from run-start & reward rooms)
    this._syncAimBar();
  }

  _syncHotbarMore() {
    if (!this.el.hotbarMore || !this.el.hotbar) return;
    this.el.hotbarMore.hidden = true;
  }

  _weaponLocked(w) {
    if (isTrapWeapon(w)) return false;
    if (this._unlockedIds) return !this._unlockedIds.has(w.id);
    return !!w.unlock;
  }

  updateHotbar(coins, selectedId, counts, caps, spots = null) {
    if (coins != null) {
      this._coins = Number(coins) || 0;
      this._setText(this.el.coins, fmt(this._coins));
    }
    if (selectedId !== undefined) this._selectedId = selectedId;
    if (counts) this._counts = counts;
    if (caps) this._caps = caps;
    if (spots && typeof spots === 'object') {
      this._hudState.usedSpots = spots.used;
      this._hudState.maxSpots = spots.max;
      this._updateSpotsChip(spots.used, spots.max);
    }
    this._syncAimBar();
  }

  setPendingAim(on, opts = {}) {
    this._pendingAim = !!on;
    this._pendingOpts = on ? { mode: opts.mode || 'place', cost: opts.cost ?? null, canAim: opts.canAim !== false } : null;
    this._syncAimBar();
  }

  shakeHotbarWeapon(id) {
    if (!this.el?.hotbar || !id) return;
    const btn = this.el.hotbar.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
    if (!btn) return;
    btn.classList.remove('gd-shake');
    void btn.offsetWidth;
    btn.classList.add('gd-shake');
    setTimeout(() => btn.classList.remove('gd-shake'), 360);
  }

  // Placing mode: dock collapses to a slim translucent bar so the bottom
  // of the map (keep + bottom mesas) stays visible and tappable.
  setPlacing(on) {
    this.el.hud.classList.toggle('gd-placing', !!on);
    if (!on && this.el.aimBar) {
      this.el.aimBar.style.left = '';
      this.el.aimBar.style.top = '';
      this.el.aimBar.style.right = '';
      this.el.aimBar.style.bottom = '';
      this.el.aimBar.style.transform = '';
    }
  }

  // Float confirm/aim controls near the ghost (above the finger), clamped
  // inside the viewport, always reachable even for bottom turrets.
  positionAimBar(clientX, clientY) {
    const bar = this.el.aimBar;
    if (!bar || bar.hidden) return;
    const w = bar.offsetWidth || 300;
    const h = bar.offsetHeight || 46;
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const cx = Number.isFinite(clientX) ? clientX : vw / 2;
    const cy = Number.isFinite(clientY) ? clientY : vh * 0.45;
    const x = Math.max(w / 2 + 6, Math.min(vw - w / 2 - 6, cx));
    // When turret/ghost is in the bottom ~44%, lift well above so turret, dial & buttons stay exposed above dock.
    const isBottom = cy >= vh * 0.54;
    let y = isBottom ? cy - 110 : cy - 70;
    if (y < h / 2 + 72) y = cy + 74;
    y = Math.max(h / 2 + 72, Math.min(vh - h / 2 - 96, y));
    bar.style.left = `${Math.round(x)}px`;
    bar.style.top = `${Math.round(y)}px`;
    bar.style.right = 'auto';
    bar.style.bottom = 'auto';
    bar.style.transform = 'translate(-50%, -50%)';
  }

  _syncAimBar() {
    if (!this.el.aimBar) return;
    const inBuild = this.el.hud.classList.contains('gd-in-build') || !this.el.hud.classList.contains('gd-in-battle');
    const selW = this._selectedId
      ? this._weapons.find((w) => String(w.id) === String(this._selectedId))
      : null;
    const mode = selW ? String(selW.aimMode || (isTrapWeapon(selW) ? 'trap' : '')).toLowerCase() : '';
    const canAimSel = !!selW && !isTrapWeapon(selW) && (mode === 'fixed' || mode === 'sweep');
    const pending = !!this._pendingAim && inBuild;
    const pOpts = this._pendingOpts || {};
    const isMove = pending && pOpts.mode === 'move';
    const allowRot = pending ? (pOpts.canAim !== false) : canAimSel;
    const show = !!(inBuild && (canAimSel || pending));
    this.el.aimBar.hidden = !show;
    this.el.aimBar.classList.toggle('gd-aim-confirming', pending);
    this.el.aimBar.classList.toggle('gd-aim-no-rot', !allowRot);
    if (this.el.aimConfirm) {
      this.el.aimConfirm.hidden = !pending;
      if (pending) {
        const placeHtml = isMove
          ? `${uiIcon('check', 13)} PLACE`
          : (pOpts.cost != null ? `${uiIcon('check', 13)} PLACE · ${fmt(pOpts.cost)}c` : `${uiIcon('check', 13)} PLACE`);
        if (this._lastAimConfirmHtml !== placeHtml) {
          this._lastAimConfirmHtml = placeHtml;
          this.el.aimConfirm.innerHTML = placeHtml;
        }
      }
    }
    if (this.el.aimBarLabel) {
      this._setText(this.el.aimBarLabel, isMove ? 'MOVE' : (pending ? 'AIM' : 'AIM'));
    }
    this.el.hud.classList.toggle('gd-aim-open', show);
  }

  _refreshHotbarAfford() {
    if (!this.el?.hotbar) return;
    for (const btn of this.el.hotbar.children) {
      const id = btn.dataset.id;
      const locked = btn.dataset.locked === '1';
      const cap = this._caps?.[id];
      const count = this._counts?.[id] || 0;
      const capped = Number.isFinite(cap) && count >= cap;
      const w = this._weapons.find((x) => String(x.id) === String(id));
      const trap = w ? isTrapWeapon(w) : false;
      const price = (!locked && w) ? (trap ? (Number(w.cost) || 0) : placementCost(w, count)) : Number(btn.dataset.cost) || 0;
      btn.dataset.cost = String(price);
      const unaffordable = !locked && !trap && price > Math.floor(this._coins || 0);
      btn.classList.toggle('gd-selected', id === String(this._selectedId));
      btn.classList.toggle('gd-unaffordable', unaffordable);
      btn.classList.toggle('gd-capped', capped);
      const capEl = btn.querySelector('.gd-weapon-cap');
      if (capEl && Number.isFinite(cap)) this._setText(capEl, `${count}/${cap}`);
      const priceEl = btn.querySelector('.gd-weapon-price');
      if (priceEl && !locked) {
        priceEl.innerHTML = `${coinSvg(9)}${fmt(price)}`;
      }
    }
  }

  _selectWeapon(id) {
    const w = this._weapons.find((x) => String(x.id) === String(id));
    if (w && this._weaponLocked(w)) {
      this.cb.onSelectWeapon?.(id);
      return;
    }
    this._selectedId = id;
    this._refreshHotbarAfford();
    this._syncAimBar();
    this.cb.onSelectWeapon?.(id);
  }

  showAbilities(abilities = [], cooldowns = {}, armedId = null) {
    this._abilities = Array.isArray(abilities) ? abilities : [];
    this._cooldowns = cooldowns || {};
    this._armedId = armedId ?? null;
    const sig = this._abilities.map((a) => a.id).join('|');
    if (sig !== this._abilitySig) {
      this._abilitySig = sig;
      this.el.abilities.innerHTML = this._abilities.map((a) => `
        <button type="button" class="gd-ability gd-ab-${esc(a.kind || 'missile')}" data-act="ability" data-id="${esc(a.id)}"
          title="${esc(a.name || a.id)}" aria-label="${esc(a.name || a.id)}">
          <span class="gd-ability-icon">${iconSvg(a.kind, a.color)}</span>
          <span class="gd-ability-cd"></span>
          <span class="gd-ability-cd-text"></span>
        </button>`).join('');
    }
    for (const btn of this.el.abilities.querySelectorAll('.gd-ability')) {
      const a = this._abilities.find((x) => String(x.id) === btn.dataset.id);
      let ready = Number(this._cooldowns?.[btn.dataset.id]);
      if (!Number.isFinite(ready)) ready = 1;
      ready = Math.max(0, Math.min(1, ready));
      const cooling = ready < 1;
      btn.classList.toggle('gd-cooling', cooling);
      btn.classList.toggle('gd-ready', !cooling && String(this._armedId) !== btn.dataset.id);
      btn.classList.toggle('gd-armed', !cooling && String(this._armedId) === btn.dataset.id);
      const overlay = btn.querySelector('.gd-ability-cd');
      const h = `${Math.round((1 - ready) * 100)}%`;
      if (overlay.style.height !== h) overlay.style.height = h;
      const secs = cooling && a?.cooldown ? Math.ceil((1 - ready) * Number(a.cooldown)) : 0;
      this._setText(btn.querySelector('.gd-ability-cd-text'), secs > 0 ? String(secs) : '');
    }
  }

  _useAbility(id) {
    let ready = Number(this._cooldowns?.[id]);
    if (!Number.isFinite(ready)) ready = 1;
    if (ready < 1) {
      const a = this._abilities.find((x) => String(x.id) === String(id));
      const secs = a?.cooldown ? Math.ceil((1 - ready) * Number(a.cooldown)) : 0;
      this.toast(secs > 0 ? `${a?.name || 'Skill'} recharging… ${secs}s` : 'Skill recharging…');
      return;
    }
    this.cb.onAbility?.(id);
  }

  setTurretPanelAnchor(anchorTop) {
    if (!this.el.turretPanel) return;
    this.el.turretPanel.classList.toggle('gd-turret-panel-top', !!anchorTop);
  }

  showTurretPanel(turret = {}) {
    this._turret = turret || {};
    const t = this._turret;
    const maxLv = Math.max(1, Math.round(Number(t.maxLevel) || MAX_WEAPON_LEVEL));
    const lv = Math.max(1, Math.min(maxLv, Math.round(Number(t.level) || 1)));
    const mTier = Math.floor(lv / 5);
    const mergeTier = Math.max(0, Math.floor(Number(t.mergeTier) || 0));
    const mergeRoman = t.mergeRoman || ['', 'I', 'II', 'III'][mergeTier] || '';
    const wMatch = this._weapons.find((w) => (t.id && w.id === t.id) || w.name === t.name)
      || WEAPON_BY_NAME[t.name]
      || {};
    const id = t.id || wMatch.id || '';
    const kind = t.kind || wMatch.kind || 'stream';
    const color = t.color || wMatch.color;
    const isTrap = isTrapWeapon({ ...wMatch, ...t, id, kind });
    const aimMode = isTrap ? 'trap' : String(t.aimMode || wMatch.aimMode || 'fixed').toLowerCase();
    const aimBadge = AIM_LABELS[aimMode] || 'FIXED';
    const hideAim = isTrap || (aimMode !== 'fixed' && aimMode !== 'sweep');
    // 5 clean mastery milestone pips (Lv5/10/15/20/25)
    const pips = Array.from({ length: 5 }, (_, i) =>
      `<span class="gd-tpip ${i < mTier ? `gd-tpip-m${i + 1}` : ''}" title="Lv ${(i + 1) * 5} Mastery"></span>`
    ).join('');
    const tierBadge = mergeTier > 0
      ? `<span class="gd-merge-tier-badge gd-merge-t${mergeTier}">TIER ${esc(mergeRoman)}</span>`
      : '';
    const hintLine = t.uniqueUnlocked && t.uniqueLabel
      ? `★ ${t.uniqueLabel}`
      : (t.inBuild && lv >= 5 && mergeTier < 3)
        ? 'Drag onto same weapon to merge (max 3)'
        : (t.comboTag || `Level up via Arsenal rewards${hideAim ? '' : ' · Drag dial or tap AIM'}`);
    const aimRowHtml = (!hideAim && t.inBuild)
      ? `<div class="gd-turret-aimrow">
          <span class="gd-turret-aimlbl">AIM</span>
          <button type="button" class="gd-t-aimbtn" data-act="turret-rotate" data-id="-1" aria-label="Rotate aim left">◀</button>
          <button type="button" class="gd-t-aimbtn" data-act="turret-rotate" data-id="1" aria-label="Rotate aim right">▶</button>
          <button type="button" class="gd-t-aimbtn" data-act="turret-flip" aria-label="Flip aim 180">⇄</button>
          <button type="button" class="gd-t-aimbtn" data-act="turret-snap" aria-label="Snap aim to channel">◎</button>
        </div>`
      : '';

    this.el.turretPanel.innerHTML = `
      <div class="gd-turret-head">
        <span class="gd-turret-ico">${weaponIconHtml({ ...wMatch, ...t, id, kind, color }, kind, color)}</span>
        <div class="gd-turret-info">
          <span class="gd-turret-name">${esc(t.name || 'Turret')}</span>
          <span class="gd-turret-level">Lv ${lv}/${maxLv} <span class="gd-tpips">${pips}</span></span>
          <span class="gd-turret-badges">
            ${tierBadge}
            <span class="gd-aim-badge gd-aim-${esc(aimMode)}">${esc(aimBadge)}</span>
            ${t.mergePattern ? `<span class="gd-aim-badge gd-pat-badge">${esc(t.mergePattern)}</span>` : ''}
            ${t.biomeBonus ? '<span class="gd-biome-bonus">+MAP</span>' : ''}
          </span>
        </div>
        <button type="button" class="gd-turret-close" data-act="turret-close" aria-label="Close turret panel">${uiIcon('close', 13)}</button>
      </div>
      <div class="gd-turret-statline">
        <span><b>${fmtNum(t.damage)}</b> DMG</span>
        <span><b>${fmtNum(t.range)}</b> RNG</span>
        <span><b>${fmtNum(t.rate)}/s</b> RATE</span>
        ${t.evoNext ? `<span class="gd-evo-tag">${esc(t.evoNext)}</span>` : ''}
      </div>
      ${aimRowHtml}
      <div class="gd-turret-drafthint">${esc(hintLine)}</div>
      <div class="gd-turret-actions">
        ${t.inBuild ? `<button type="button" class="gd-turret-merge ${t.canMerge ? 'gd-merge-ready' : ''}" data-act="turret-merge">MERGE<span class="gd-turret-btn-sub">${esc(t.mergeSub || 'LV5')}</span></button>` : ''}
        <button type="button" class="gd-turret-sell" data-act="turret-move">
          MOVE<span class="gd-turret-btn-sub">FREE</span>
        </button>
        <button type="button" class="gd-turret-remove" data-act="turret-remove">
          REMOVE<span class="gd-turret-btn-sub">SPOT</span>
        </button>
      </div>`;
    this.el.turretPanel.classList.toggle('gd-turret-panel-top', !!t.anchorTop);
    this.el.turretPanel.hidden = false;
    this.el.hud.classList.add('gd-panel-open');
  }

  _refreshTurretAfford() {}

  hideTurretPanel() {
    this.el.turretPanel.hidden = true;
    this.el.turretPanel.classList.remove('gd-turret-panel-top');
    this.el.hud.classList.remove('gd-panel-open');
    this._turret = null;
  }

  showUndoToast(msg, durationMs = 5500) {
    if (!this.el.undoBar) return;
    this._setText(this.el.undoMsg, msg || 'Removed turret');
    this.el.undoBar.hidden = false;
    clearTimeout(this._undoTimer);
    this._undoTimer = setTimeout(() => this.hideUndoToast(), Math.max(2000, durationMs));
  }

  hideUndoToast() {
    clearTimeout(this._undoTimer);
    if (this.el.undoBar) this.el.undoBar.hidden = true;
  }

  toast(msg) {
    if (!msg) return;
    const text = String(msg).replace(/\d+\.\d{3,}/g, (m) => fmtHp(Number(m)));
    if (this.el.toast.classList.contains('gd-toast-show') && this.el.toast.textContent !== text) {
      this._toastQueue = this._toastQueue || [];
      if (this._toastQueue.length < 3 && !this._toastQueue.includes(text)) {
        this._toastQueue.push(text);
        return;
      }
    }
    this._showToastNow(text);
  }

  _showToastNow(text) {
    this.el.toast.textContent = text;
    this.el.toast.classList.remove('gd-toast-show');
    void this.el.toast.offsetWidth;
    this.el.toast.classList.add('gd-toast-show');
    clearTimeout(this._toastTimer);
    const ms = text.length > 36 ? 2500 : 1550;
    this._toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('gd-toast-show');
      if (this._toastQueue && this._toastQueue.length) {
        const next = this._toastQueue.shift();
        setTimeout(() => this._showToastNow(next), 120);
      }
    }, ms);
  }

  clearToast() {
    clearTimeout(this._toastTimer);
    if (this._toastQueue) this._toastQueue.length = 0;
    if (this.el.toast) this.el.toast.classList.remove('gd-toast-show');
  }

  queueHint(id, msg, durationMs = 4600) {
    if (!msg) return;
    if (id && this._hintSeenIds.has(id)) return;
    if (id) this._hintSeenIds.add(id);
    this._hintQueue.push({ id, msg, durationMs });
    if (this.el.hint.hidden && !this._hintTimer) {
      this._pumpHintQueue();
    }
  }

  _pumpHintQueue() {
    clearTimeout(this._hintTimer);
    this._hintTimer = null;
    if (!this._hintQueue.length) {
      this.el.hint.hidden = true;
      this.el.hint.textContent = '';
      return;
    }
    const next = this._hintQueue.shift();
    this._setText(this.el.hint, String(next.msg));
    this.el.hint.hidden = false;
    this._hintTimer = setTimeout(() => {
      this._hintTimer = null;
      this._pumpHintQueue();
    }, Math.max(1800, Number(next.durationMs) || 4600));
  }

  setHint(msg) {
    clearTimeout(this._hintTimer);
    this._hintTimer = null;
    if (!msg) {
      this.el.hint.hidden = true;
      this.el.hint.textContent = '';
      return;
    }
    this._setText(
      this.el.hint,
      String(msg)
        .replace('Q/E rotates aim.', 'Use AIM ◀ ▶ to rotate.')
        .replace('Q/E rotate', 'AIM ◀ ▶ rotate')
    );
    this.el.hint.hidden = false;
  }
}
