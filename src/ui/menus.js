// Graveyard Defense — DOM overlay UI (menus + Horde Rush–inspired HUD).
// Implements the UI API in CONTRACT.md. Flat dark-slate & warm-timber styling lives in style.css.
// No CSS gradients, no neon, no emojis as game art — all icons are crisp inline SVGs.

const BUILD_STATES = new Set(['build', 'building', 'prep', 'prepare', 'idle', 'placement', 'ready']);
const KIND_COLORS = {
  stream: '#c98f4e', shell: '#9d6b47', zap: '#eab94e', cone: '#c95c32',
  frost: '#73afc4', mortar: '#889c78', beam: '#d9c589', nova: '#9b74c2',
  missile: '#c4533e', freeze: '#63a9c4', meteor: '#d46b34',
  sniper: '#a8b8a0', acid: '#8fae4c', shredder: '#c9c2b4', holy: '#eab94e', pit: '#7d6242',
};
const ABILITY_SHORT = { missile: 'Missile', soul_nova: 'Nova', deep_freeze: 'Freeze', meteor: 'Meteor' };
const WEAPON_SHORT = {
  'burrow-pit': 'Pit Trap',
  ballista: 'Ballista',
  cannon: 'Cannon',
  frost: 'Frost',
  flamer: 'Flamer',
  mortar: 'Mortar',
  tesla: 'Tesla',
  rail: 'Railgun',
  acid: 'Acid',
  beam: 'Sunbeam',
  shredder: 'Shredder',
  nova: 'Nova',
  holy: 'Bell',
};
const WEAPON_BY_NAME = {
  'Burrow Pit': { kind: 'pit', color: '#7d6242' },
  'Bone Ballista': { kind: 'stream', color: '#b08954' },
  'Grave Cannon': { kind: 'shell', color: '#9d6b47' },
  'Frost Crypt': { kind: 'frost', color: '#73afc4' },
  'Pyre Thrower': { kind: 'cone', color: '#c95c32' },
  'Tomb Mortar': { kind: 'mortar', color: '#889c78' },
  'Tesla Spire': { kind: 'zap', color: '#7d9bb3' },
  'Widow Rail': { kind: 'sniper', color: '#a8b8a0' },
  'Bile Lobber': { kind: 'acid', color: '#8fae4c' },
  'Sunbeam Reliquary': { kind: 'beam', color: '#d9c589' },
  'Bone Shredder': { kind: 'shredder', color: '#c9c2b4' },
  'Soul Nova': { kind: 'nova', color: '#9b74c2' },
  'Chapel Bell': { kind: 'holy', color: '#eab94e' },
};
const META_TABS = [
  { id: 'all', label: 'ALL' },
  { id: 'turrets', label: 'TURRETS' },
  { id: 'combat', label: 'COMBAT' },
  { id: 'economy', label: 'ECONOMY' },
];
const META_CAT_LABELS = {
  turrets: 'TURRET',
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

// ---------- Flat inline SVG icons (zero emoji art) ----------

function coinSvg(size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" fill="#eab94e" stroke="#120e0a" stroke-width="2.4"/>
    <circle cx="12" cy="12" r="5.5" fill="#c98e26" stroke="#855a12" stroke-width="1.4"/>
    <path d="M10 9.5h4M12 8v8" stroke="#fff3c4" stroke-width="1.8" stroke-linecap="round"/>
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

function starsHtml(n, cls = '', size = 16) {
  const filled = Math.max(0, Math.min(3, Math.round(Number(n) || 0)));
  let out = `<span class="gd-stars ${cls}" aria-label="${filled} of 3 stars">`;
  for (let i = 0; i < 3; i++) out += `<span class="gd-star-item">${starSvg(i < filled, size)}</span>`;
  return out + '</span>';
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
    pit: `<ellipse cx="24" cy="30" rx="18" ry="10" fill="#3a2f24" stroke="${ink}" stroke-width="2.5"/>
      <ellipse cx="24" cy="28" rx="12" ry="6" fill="#140f0a"/>
      <path d="M9 18 l6 5 M39 18 l-6 5 M24 11 v8" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`,
  };
  const body = shapes[kind] || `<path d="M10 40 V26 a14 14 0 0 1 28 0 V40 Z" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
    <rect x="26" y="20" width="17" height="6" rx="3" fill="#4f4030" stroke="${ink}" stroke-width="2"/>
    <circle cx="24" cy="27" r="4.5" fill="#f5eedc" stroke="${ink}" stroke-width="2"/>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

function metaCategory(u) {
  const id = String(u?.id || '').toLowerCase();
  const keys = u?.perLevel && typeof u.perLevel === 'object' ? Object.keys(u.perLevel) : [];
  if (id.startsWith('unlock_') || id.includes('garrison') || id.includes('tower')
    || keys.some((k) => k.startsWith('unlockWeapon') || k === 'turretCap' || k === 'rangePct')) {
    return 'turrets';
  }
  if (id.includes('coin') || id.includes('chest') || id.includes('robber') || id.includes('scrap') || id.includes('soul')
    || keys.some((k) => k === 'startCoins' || k === 'coinPct' || k === 'sellPct' || k === 'interestPct' || k === 'metaPct')) {
    return 'economy';
  }
  return 'combat';
}

function metaIconSvg(id = '') {
  const key = String(id).toLowerCase();
  if (key.includes('tesla')) return iconSvg('zap', '#73afc4');
  if (key.includes('rail')) return iconSvg('sniper', '#b8c4ae');
  if (key.includes('nova')) return iconSvg('nova', '#9b74c2');
  if (key.includes('garrison')) return iconSvg('mortar', '#889c78');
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
  health: (v) => `+${fmtNum(v)} gate health`,
  damagePct: (v) => `+${fmtNum(pct(v))}% turret damage`,
  ratePct: (v) => `+${fmtNum(pct(v))}% fire rate`,
  rangePct: (v) => `+${fmtNum(pct(v))}% turret range`,
  coinPct: (v) => `+${fmtNum(pct(v))}% coins earned`,
  abilityCdPct: (v) => `${v > 0 ? '−' : '+'}${fmtNum(Math.abs(pct(v)))}% skill cooldown`,
  sellPct: (v) => `+${fmtNum(pct(v))}% sell value`,
  interestPct: (v) => `+${fmtNum(pct(v))}% wave interest`,
  turretCap: (v) => `+${fmtNum(v)} turret cap`,
  metaPct: (v) => `+${fmtNum(pct(v))}% bones earned`,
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
  const edge = colorCss(p.pathEdge, '#4f3a25');
  const accent = colorCss(p.accent, '#5f705c');
  const routes = Array.isArray(map.routes) ? map.routes : [];
  const lines = routes.map((route) => {
    if (!Array.isArray(route) || route.length < 2) return '';
    const pts = route.map(([x, y]) => `${(Number(x) / 10).toFixed(1)},${(Number(y) / 10).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${edge}" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
            <polyline points="${pts}" fill="none" stroke="${path}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  const islands = (Array.isArray(map.islands) ? map.islands : []).map(([x, y, r]) =>
    `<circle cx="${Number(x) / 10}" cy="${Number(y) / 10}" r="${Math.max(4, Number(r) / 10)}" fill="${accent}" stroke="${edge}" stroke-width="2"/>`).join('');
  const first = routes[0]?.[0];
  const last = routes[0]?.[routes[0].length - 1];
  const dots = (first && last)
    ? `<circle cx="${first[0] / 10}" cy="${first[1] / 10}" r="5.5" fill="#bf4132" stroke="#120e0a" stroke-width="2"/>
       <circle cx="${last[0] / 10}" cy="${last[1] / 10}" r="5.5" fill="#4d8c3e" stroke="#120e0a" stroke-width="2"/>`
    : '';
  return `<svg viewBox="0 0 192 108" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="192" height="108" fill="${bg}"/>${lines}${islands}${dots}</svg>`;
}

export class UI {
  constructor(rootEl, cb = {}) {
    this.root = rootEl;
    this.cb = cb || {};
    this._save = {};
    this._maps = [];
    this._metaUpgrades = [];
    this._metaTab = 'all';
    this._mode = 'campaign';
    this._screen = null;      // 'title' | 'maps' | 'meta' | 'settings' | 'howto' | 'report' | 'pause'
    this._returnTo = 'title';
    this._weapons = [];
    this._selectedId = null;
    this._counts = {};
    this._caps = {};
    this._coins = 0;
    this._unlockedIds = null;
    this._abilities = [];
    this._abilitySig = '';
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
    this._bannerTimer = null;
    this._textCache = new WeakMap();

    rootEl.classList.add('gd-ui');
    rootEl.innerHTML = `
      <div class="gd-hud" hidden>
        <div class="gd-hud-top">
          <div class="gd-hud-left">
            <div class="gd-float-chip gd-coins-chip">
              <span class="gd-coin-ico">${coinSvg(18)}</span>
              <span class="gd-coins-val" data-ref="coins">0</span>
            </div>
            <button type="button" class="gd-ctl-btn gd-ctl-gear" data-act="pause" aria-label="Pause and menu">${gearSvg(20)}</button>
            <div class="gd-float-chip gd-meta-chip" data-ref="metaLine" hidden>
              ${skullSvg(13, '#eab94e')}+<span data-ref="metaEarned">0</span>
            </div>
          </div>
          <div class="gd-hud-right">
            <div class="gd-wave-row">
              <span class="gd-float-chip gd-wave-chip" data-ref="wave">W1/10</span>
              <button type="button" class="gd-ctl-btn gd-ctl-speed" data-act="speed-cycle" data-ref="speedBtn" aria-label="Cycle game speed">1×</button>
            </div>
            <div class="gd-sub-row">
              <span class="gd-float-chip gd-rem-chip" data-ref="remainingLine" hidden>${skullSvg(12, '#ef9c88')}<span data-ref="remaining">0</span></span>
              <span class="gd-float-chip gd-kills-chip">K:<span data-ref="kills">0</span></span>
            </div>
          </div>
        </div>

        <div class="gd-banner" data-ref="banner" data-tone="wave" role="status" aria-live="polite" hidden>
          <div class="gd-banner-title" data-ref="bannerTitle"></div>
          <div class="gd-banner-sub" data-ref="bannerSub" hidden></div>
        </div>

        <div class="gd-minimap-box" data-ref="minimapBox" hidden>
          <canvas class="gd-minimap-canvas" data-ref="minimapCanvas" width="192" height="108"></canvas>
        </div>

        <div class="gd-aim-bar" data-ref="aimBar" hidden>
          <span class="gd-aim-bar-label">AIM</span>
          <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="-1" aria-label="Rotate placement aim left">◀</button>
          <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="1" aria-label="Rotate placement aim right">▶</button>
          <button type="button" class="gd-aim-btn gd-aim-cancel" data-act="weapon-cancel" aria-label="Cancel placement">✕</button>
        </div>

        <div class="gd-turret-panel" data-ref="turretPanel" hidden></div>
        <div class="gd-hint" data-ref="hint" hidden></div>

        <div class="gd-dock">
          <div class="gd-dock-seam">
            <div class="gd-health" data-ref="healthBox">
              <div class="gd-health-track">
                <div class="gd-health-fill" data-ref="healthFill"></div>
                <span class="gd-health-text">${heartSvg(13)}<span data-ref="healthLabel">16 / 16</span></span>
              </div>
            </div>
            <div class="gd-wave-progress" data-ref="waveProgress" hidden>
              <div class="gd-wave-progress-fill" data-ref="waveProgressFill"></div>
            </div>
          </div>

          <div class="gd-dock-build">
            <div class="gd-hotbar-wrap">
              <div class="gd-hotbar" data-ref="hotbar" role="toolbar" aria-label="Turrets"></div>
              <button type="button" class="gd-hotbar-more" data-act="hotbar-more" data-ref="hotbarMore" aria-label="Show more turrets" hidden>›</button>
            </div>
            <button type="button" class="gd-start-wave" data-act="start-wave" data-ref="startWave">
              <span class="gd-fight-main">${playSvg(16, '#f5eedc')} FIGHT</span>
              <span class="gd-fight-sub" data-ref="startWaveSub">WAVE 1</span>
            </button>
          </div>

          <div class="gd-dock-battle">
            <div class="gd-battle-stats" data-ref="battleStats">
              <div class="gd-carnage" data-ref="streakBox" hidden>
                <span class="gd-carnage-num" data-ref="streakNum">0×</span>
                <span class="gd-carnage-label">STREAK</span>
              </div>
              <div class="gd-kills-readout" data-ref="killsBox">
                <span class="gd-kills-label">KILLS</span>
                <span class="gd-kills-row">
                  <span class="gd-kills-num" data-ref="killsBattle">0</span>
                  <span class="gd-kills-pct" data-ref="pctBattle">0%</span>
                </span>
              </div>
            </div>
            <div class="gd-abilities" data-ref="abilities"></div>
          </div>
        </div>
      </div>
      <div class="gd-screen" data-ref="screen" hidden></div>
      <div class="gd-pause" data-ref="pause" hidden></div>
      <div class="gd-toast" data-ref="toast" role="status" aria-live="polite"></div>`;

    const q = (name) => rootEl.querySelector(`[data-ref="${name}"]`);
    this.el = {
      hud: rootEl.querySelector('.gd-hud'),
      screen: q('screen'), pause: q('pause'), toast: q('toast'),
      coins: q('coins'), kills: q('kills'), metaLine: q('metaLine'), metaEarned: q('metaEarned'),
      healthBox: q('healthBox'), healthLabel: q('healthLabel'), healthFill: q('healthFill'),
      waveProgress: q('waveProgress'), waveProgressFill: q('waveProgressFill'),
      wave: q('wave'), remainingLine: q('remainingLine'), remaining: q('remaining'),
      streakBox: q('streakBox'), streakNum: q('streakNum'),
      killsBox: q('killsBox'), killsBattle: q('killsBattle'), pctBattle: q('pctBattle'),
      banner: q('banner'), bannerTitle: q('bannerTitle'), bannerSub: q('bannerSub'),
      abilities: q('abilities'), aimBar: q('aimBar'), turretPanel: q('turretPanel'), hint: q('hint'),
      hotbar: q('hotbar'), hotbarMore: q('hotbarMore'),
      startWave: q('startWave'), startWaveSub: q('startWaveSub'),
      speedBtn: q('speedBtn'),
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
    this._screen = name;
    this.el.screen.className = `gd-screen ${className}`;
    this.el.screen.innerHTML = html;
    this.el.screen.hidden = false;
    this.el.screen.scrollTop = 0;
  }

  _clearBanner() {
    clearTimeout(this._bannerTimer);
    if (this.el.banner) {
      this.el.banner.classList.remove('gd-banner-show');
      this.el.banner.hidden = true;
    }
  }

  _bonesChip(save) {
    return `<span class="gd-chip gd-chip-bones">${skullSvg(15, '#eab94e')}<span>${fmt(save?.meta)}</span><span class="gd-chip-label">BONES</span></span>`;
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
        this._mode = id === 'endless' ? 'endless' : 'campaign';
        if (this._screen === 'maps') this.showMapSelect(this._save, this._maps);
        break;
      case 'map': cb.onMap?.(id, this._mode); break;
      case 'map-locked': this.toast(btn.dataset.msg || 'Locked — clear the earlier map first.'); break;
      case 'meta-buy': cb.onMetaBuy?.(id); break;
      case 'weapon': this._selectWeapon(id); break;
      case 'ability': this._useAbility(id); break;
      case 'start-wave': cb.onStartWave?.(); break;
      case 'speed': {
        const n = Number(id) || 1;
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
      case 'hotbar-more': this.el.hotbar.scrollBy({ left: 240, behavior: 'smooth' }); break;
      case 'turret-upgrade': cb.onUpgradeTurret?.(); break;
      case 'turret-sell': cb.onSellTurret?.(); break;
      case 'turret-rotate': cb.onRotateAim?.(Number(id) || 0); break;
      case 'turret-close':
        cb.onClosePanel?.();
        if (!this.el.turretPanel.hidden) this.hideTurretPanel();
        break;
      default: break;
    }
  }

  _back() {
    const from = this._screen;
    this.cb.onBack?.();
    if (this._screen !== from || this.el.screen.hidden) return;
    if ((from === 'settings' || from === 'howto') && this._returnTo === 'pause') {
      this.hideScreens();
      this.showPause();
    } else if (from === 'meta' || from === 'maps' || from === 'settings' || from === 'howto') {
      this.showTitle(this._save);
    }
  }

  _markSpeed(n) {
    this._speed = n;
    if (this.el.speedBtn) {
      this._setText(this.el.speedBtn, `${n}×`);
      this.el.speedBtn.classList.toggle('gd-ctl-on', n > 1);
      this.el.speedBtn.setAttribute('aria-label', `Game speed ${n}x, tap to cycle`);
    }
  }

  // ---------- screens ----------

  showTitle(save = {}, opts = {}) {
    this._save = save || {};
    this._settings = { ...this._settings, ...(this._save.settings || {}) };
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    this._clearBanner();
    const totalStars = Object.values(this._save.stars || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const hasAffordable = opts?.hasAffordableMeta !== undefined
      ? !!opts.hasAffordableMeta
      : (Number(this._save.meta) || 0) >= 35;

    this._showScreen('title', 'gd-title-screen', `
      <div class="gd-title-topbar">
        <div class="gd-title-stats">
          ${this._bonesChip(this._save)}
          ${totalStars > 0 ? `<span class="gd-chip gd-chip-stars">${starSvg(true, 15)}<span>${fmt(totalStars)}</span><span class="gd-chip-label">STARS</span></span>` : ''}
        </div>
        <div class="gd-title-utils">
          <button type="button" class="gd-util-btn" data-act="howto" aria-label="How to Play" title="How to Play">?</button>
          <button type="button" class="gd-util-btn" data-act="settings-open" aria-label="Settings" title="Settings">${gearSvg(20)}</button>
        </div>
      </div>
      <div class="gd-title-hero">
        <p class="gd-tagline">HOLD THE CANYON</p>
        <h1 class="gd-game-name">
          <span class="gd-name-top">GRAVEYARD</span>
          <span class="gd-name-accent">DEFENSE</span>
        </h1>
      </div>
      <div class="gd-title-dock">
        <button type="button" class="gd-btn gd-btn-primary gd-title-play" data-act="play">${playSvg(22, '#f5eedc')} PLAY</button>
        <button type="button" class="gd-btn gd-btn-gold gd-title-meta" data-act="meta-open">
          ${skullSvg(19, '#1f1c1a')} UPGRADES
          ${hasAffordable ? '<span class="gd-alert-dot" aria-label="Upgrades available">!</span>' : ''}
        </button>
      </div>`);
  }

  showMapSelect(save = {}, maps = []) {
    this._save = save || {};
    this._maps = Array.isArray(maps) ? maps : [];
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const cards = this._maps.map((m) => this._mapCard(m)).join('');
    this._showScreen('maps', 'gd-map-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">Choose a Graveyard</h2>
        </div>
        <div class="gd-spacer"></div>
        <div class="gd-segmented" role="group" aria-label="Game mode">
          <button type="button" data-act="mode" data-id="campaign" class="${this._mode === 'campaign' ? 'gd-seg-on' : ''}">Campaign</button>
          <button type="button" data-act="mode" data-id="endless" class="${this._mode === 'endless' ? 'gd-seg-on' : ''}">Endless</button>
        </div>
        ${this._bonesChip(this._save)}
      </div>
      <div class="gd-map-grid">${cards || '<p class="gd-screen-sub">No maps available.</p>'}</div>`);
  }

  _mapUnlocked(map) {
    const save = this._save || {};
    if (!map.unlockAfter) return true;
    if (Array.isArray(save.unlockedMaps) && save.unlockedMaps.includes(map.id)) return true;
    if ((save.stars?.[map.id] || 0) > 0 || (save.bestWave?.[map.id] || 0) > 0) return true;
    return false;
  }

  _mapCard(map) {
    const save = this._save || {};
    const unlocked = this._mapUnlocked(map);
    const stars = save.stars?.[map.id] || 0;
    const best = save.bestWave?.[map.id] || 0;
    const prevName = this._maps.find((m) => m.id === map.unlockAfter)?.name;
    const lockMsg = prevName ? `Clear ${prevName} to unlock` : 'Clear earlier map to unlock';
    const mech = map.mechanic ? `<span class="gd-map-mech">${esc(map.mechanic.name || map.mechanic.type)}</span>` : '';
    const diffRaw = map.difficulty ? String(map.difficulty).trim() : '';
    const diffCls = diffRaw.toLowerCase().replace(/[^a-z]/g, '');
    const diffBadge = diffRaw ? `<span class="gd-map-diff gd-diff-${esc(diffCls)}">${esc(diffRaw.toUpperCase())}</span>` : '';

    return `
      <article class="gd-map-card ${unlocked ? '' : 'gd-locked'}"
        ${unlocked ? `data-act="map" data-id="${esc(map.id)}" role="button" tabindex="0" aria-label="Defend ${esc(map.name)}"`
                   : `data-act="map-locked" data-msg="${esc(lockMsg)}"`}>
        <div class="gd-map-preview">${mapPreviewSvg(map)}${diffBadge}${mech}</div>
        <div class="gd-map-body">
          <div class="gd-map-top-row">
            <div class="gd-map-name">${esc(map.name || map.id)}</div>
            <div class="gd-map-stars">${starsHtml(stars, '', 14)}</div>
          </div>
          <div class="gd-map-desc">${esc(map.desc || '')}</div>
          <div class="gd-map-meta">
            <span><span class="gd-map-meta-label">WAVES</span> ${this._mode === 'endless' ? '∞' : fmt(map.waves)}</span>
            ${best > 0 ? `<span><span class="gd-map-meta-label">BEST</span> W${fmt(best)}</span>` : ''}
            ${map.startCoins != null ? `<span><span class="gd-map-meta-label">COINS</span> ${fmt(map.startCoins)}</span>` : ''}
            ${map.health != null ? `<span><span class="gd-map-meta-label">HP</span> ${fmt(map.health)}</span>` : ''}
          </div>
          ${unlocked
            ? `<button type="button" class="gd-map-play" data-act="map" data-id="${esc(map.id)}">${playSvg(14, '#f5eedc')} ${this._mode === 'endless' ? 'ENDLESS' : 'DEFEND'}</button>`
            : `<div class="gd-map-lock">${lockSvg(13)} ${esc(lockMsg)}</div>`}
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
    const cards = filtered.map((u) => this._metaCard(u)).join('');

    this._showScreen('meta', 'gd-meta-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div class="gd-head-text">
          <h2 class="gd-screen-title">Upgrades</h2>
        </div>
        <div class="gd-spacer"></div>
        ${this._bonesChip(this._save)}
      </div>
      <div class="gd-meta-tabs" role="tablist" aria-label="Upgrade categories">${tabsHtml}</div>
      <div class="gd-meta-grid">${cards || '<p class="gd-screen-sub">No upgrades in this category.</p>'}</div>`);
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

    return `
      <article class="gd-meta-card gd-cat-${cat} ${maxed ? 'gd-meta-maxed' : afford ? 'gd-meta-afford' : ''}">
        <div class="gd-meta-banner">${META_CAT_LABELS[cat] || 'UPGRADE'}</div>
        <div class="gd-meta-body">
          <div class="gd-meta-icon">${metaIconSvg(u.id)}</div>
          <div class="gd-meta-name">${esc(u.name || u.id)}</div>
          <div class="gd-meta-prog-wrap">
            <div class="gd-meta-prog"><div class="gd-meta-prog-fill" style="width:${fillPct}%"></div></div>
            <span class="gd-meta-lvl">${level}/${max}</span>
          </div>
          <div class="gd-meta-desc">${esc(statLine)}</div>
          <button type="button" class="gd-meta-buy ${maxed ? 'gd-maxed' : isUnlock && afford ? 'gd-buy-gold' : ''}"
            data-act="meta-buy" data-id="${esc(u.id)}" ${maxed || !afford ? 'disabled' : ''}>
            ${maxed ? `${starSvg(true, 13)} MAXED` : `BUY ${skullSvg(13, afford ? (isUnlock ? '#1f1c1a' : '#f5eedc') : '#9d9382')} ${fmt(cost)}`}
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
        <h2 class="gd-screen-title gd-panel-title">Settings</h2>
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
          <label class="gd-setting-label" for="gd-set-quality">Quality</label>
          <select id="gd-set-quality" data-setting="quality">
            ${qualities.map((q) => `<option value="${esc(q)}" ${q === s.quality ? 'selected' : ''}>${esc(label(q))}</option>`).join('')}
          </select>
        </div>
        <p class="gd-panel-note">Changes save automatically.</p>
        <div class="gd-panel-actions">${this._backBtn()}</div>
      </div>`);
  }

  _onSettingInput(e) {
    const input = e.target.closest('[data-setting]');
    if (!input) return;
    const key = input.dataset.setting;
    if (key === 'quality') {
      this._settings.quality = input.value;
    } else {
      const pctVal = Number(input.value) || 0;
      this._settings[key] = this._settingsScale === 1 ? pctVal / 100 : pctVal;
      const out = this.el.screen.querySelector(`[data-setting-value="${key}"]`);
      if (out) out.textContent = `${pctVal}%`;
    }
    if (this._save) this._save.settings = { ...this._settings };
    this.cb.onSettings?.({ ...this._settings });
  }

  showHowTo() {
    this._showScreen('howto', 'gd-screen-dim', `
      <div class="gd-panel">
        <h2 class="gd-screen-title gd-panel-title">How to Play</h2>
        <div class="gd-howto">
          <section><h3>Hold the gate</h3>
            <p>Skeleton hordes rush the canyon roads. Every leak damages the gate — hit zero and you are overrun.</p></section>
          <section><h3>Build between waves</h3>
            <p>Pick a turret from the dock and tap a stone bastion pad beside the road. You can only build before a wave starts.</p></section>
          <section><h3>Aim your arcs</h3>
            <p>Turrets sweep firing arcs. Use AIM ◀ ▶ while placing or tap any turret to rotate, upgrade, or sell it.</p></section>
          <section><h3>Active skills</h3>
            <p>During battle, tap a skill card then tap the horde — or switch AUTO on to unleash skills automatically.</p></section>
          <section><h3>Coins &amp; bones</h3>
            <p>Kills pay coins for turrets and upgrades. Every run earns Bones for permanent Upgrades on the title screen.</p></section>
          <section><h3>Controls</h3>
            <p>Drag to pan, pinch to zoom. Pause (gear) holds Sound, Minimap, and the current map mechanic.</p></section>
        </div>
        <div class="gd-panel-actions">
          ${this._backBtn()}
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="play">${playSvg(13, '#f5eedc')} PLAY</button>
        </div>
      </div>`);
  }

  hideScreens() {
    this.el.screen.hidden = true;
    this.el.pause.hidden = true;
    this._screen = null;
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
        <h2 class="gd-screen-title gd-panel-title">Paused</h2>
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
          <button type="button" class="gd-btn gd-btn-primary" data-act="resume">${playSvg(15, '#f5eedc')} RESUME</button>
          <div class="gd-pause-row2">
            <button type="button" class="gd-btn gd-btn-small" data-act="howto">How to Play</button>
            <button type="button" class="gd-btn gd-btn-small" data-act="settings-open">Settings</button>
          </div>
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
    const victory = !!r.victory;
    const stars = Math.max(0, Math.min(3, Math.round(Number(r.stars) || 0)));
    let starsRow = '';
    for (let i = 0; i < 3; i++) {
      starsRow += `<span class="gd-star-pop">${starSvg(i < stars, 36)}</span>`;
    }
    const metaHighlight = r.hasAffordableMeta !== undefined
      ? !!r.hasAffordableMeta
      : (Number(r.metaEarned) || 0) >= 35;

    this.el.pause.hidden = true;
    this.hideTurretPanel();
    this._clearBanner();
    this._showScreen('report', 'gd-screen-dim', `
      <div class="gd-panel gd-report">
        <div class="gd-report-crest ${victory ? 'gd-crest-win' : 'gd-crest-lose'}">
          <h2 class="gd-report-title">${victory ? 'VICTORY!' : 'OVERRUN!'}</h2>
          <p class="gd-report-sub">${esc(r.mapName || '')}${r.mode ? ` · ${r.mode === 'endless' ? 'ENDLESS' : 'CAMPAIGN'}` : ''}</p>
        </div>
        <div class="gd-report-stars" aria-label="${stars} of 3 stars">${starsRow}</div>
        <div class="gd-report-grid">
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.waves)}</div><div class="gd-report-stat-label">Waves</div></div>
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.kills)}</div><div class="gd-report-stat-label">Kills</div></div>
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.coinsEarned)}</div><div class="gd-report-stat-label">Coins</div></div>
          <div class="gd-report-stat gd-stat-bones"><div class="gd-report-stat-value">${skullSvg(16, '#eab94e')} +${fmt(r.metaEarned)}</div><div class="gd-report-stat-label">Bones</div></div>
        </div>
        <div class="gd-report-actions-main">
          <button type="button" class="gd-btn gd-btn-gold gd-report-meta" data-act="meta-open">
            ${skullSvg(17, '#1f1c1a')} UPGRADES
            ${metaHighlight ? '<span class="gd-alert-dot" aria-label="Upgrades available">!</span>' : ''}
          </button>
          <button type="button" class="gd-btn gd-btn-primary" data-act="restart">↻ PLAY AGAIN</button>
        </div>
        <div class="gd-report-actions-sub">
          <button type="button" class="gd-btn gd-btn-small" data-act="report-maps">Maps</button>
          <button type="button" class="gd-btn gd-btn-small" data-act="quit">Menu</button>
        </div>
      </div>`);
  }

  // ---------- HUD ----------

  showHUD() {
    this.hideScreens();
    this.hideTurretPanel();
    this._clearBanner();
    this.clearToast();
    this.el.hud.hidden = false;
    this.el.hud.classList.remove('gd-low-hp', 'gd-in-battle', 'gd-aim-open');
    this.el.hud.classList.add('gd-in-build');
    this.el.startWave.hidden = false;
    this.el.waveProgress.hidden = true;
    this.el.remainingLine.hidden = true;
  }

  showBanner(title, sub = '', tone = 'wave') {
    const el = this.el.banner;
    if (!el || !title) return;
    const safeTone = ['wave', 'boss', 'streak', 'win'].includes(tone) ? tone : 'wave';
    el.dataset.tone = safeTone;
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
    }, 1450);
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
      this._setText(this.el.kills, fmt(s.kills));
      this._setText(this.el.killsBattle, fmt(s.kills));
    }
    if (s.metaEarned != null) {
      this.el.metaLine.hidden = !(Number(s.metaEarned) > 0);
      this._setText(this.el.metaEarned, fmt(s.metaEarned));
    }

    const health = Number(this._hudState.health);
    const maxHealth = Number(this._hudState.maxHealth);
    if (Number.isFinite(health) && Number.isFinite(maxHealth) && maxHealth > 0) {
      const frac = Math.max(0, Math.min(1, health / maxHealth));
      this._setText(this.el.healthLabel, `${fmt(Math.max(0, health))} / ${fmt(maxHealth)}`);
      const w = `${Math.round(frac * 1000) / 10}%`;
      if (this.el.healthFill.style.width !== w) this.el.healthFill.style.width = w;
      const low = frac <= 0.3;
      this.el.healthBox.classList.toggle('gd-health-low', low);
      this.el.hud.classList.toggle('gd-low-hp', low);
    }

    if (s.wave != null || s.wavesTotal != null || s.mode != null) {
      const wave = Number(this._hudState.wave) || 1;
      const total = Number(this._hudState.wavesTotal);
      const endless = this._hudState.mode === 'endless' || !Number.isFinite(total) || total <= 0;
      this._setText(this.el.wave, endless ? `W${fmt(wave)} ∞` : `W${fmt(wave)}/${fmt(total)}`);
      this._setText(this.el.startWaveSub, `WAVE ${fmt(wave)}`);
    }

    const st = String(this._hudState.state || '').toLowerCase();
    const inBattle = st === 'battle';
    if (s.state != null && st !== 'paused' && st !== 'pause') {
      const inBuild = BUILD_STATES.has(st);
      this.el.startWave.hidden = !inBuild;
      this.el.hud.classList.toggle('gd-in-build', inBuild);
      this.el.hud.classList.toggle('gd-in-battle', inBattle);
      this.el.remainingLine.hidden = !inBattle;
      this.el.waveProgress.hidden = !inBattle;
      this._syncAimBar();
      this._syncHotbarMore();
    }

    if (s.remaining != null) {
      this.el.remainingLine.hidden = !inBattle;
      this._setText(this.el.remaining, fmt(s.remaining));
    }

    if (s.waveProgress != null) {
      const wp = Math.max(0, Math.min(1, Number(s.waveProgress) || 0));
      const pw = `${Math.round(wp * 1000) / 10}%`;
      if (this.el.waveProgressFill.style.width !== pw) this.el.waveProgressFill.style.width = pw;
      this._setText(this.el.pctBattle, `${Math.round(wp * 100)}%`);
    }

    if (s.streak != null || s.kills != null) {
      const streak = Number(this._hudState.streak) || 0;
      const hot = streak >= 5;
      this.el.streakBox.hidden = !hot;
      this.el.killsBox.hidden = hot;
      if (hot) this._setText(this.el.streakNum, `${fmt(streak)}×`);
    }

    if (s.speed != null) this._markSpeed(Number(s.speed) || 1);
  }

  showHotbar(weapons = [], selectedId = null, coins = 0, unlockedIds = null, counts = {}, caps = {}) {
    this._weapons = Array.isArray(weapons) ? weapons : [];
    this._selectedId = selectedId ?? null;
    this._counts = counts || {};
    this._caps = caps || {};
    if (coins != null) this._coins = Number(coins) || 0;
    this._unlockedIds = unlockedIds == null ? null
      : (unlockedIds instanceof Set ? unlockedIds : new Set(unlockedIds));

    // Only render unlocked weapons so the dock stays clean and thumb-friendly
    const visible = this._weapons.filter((w) => !this._weaponLocked(w));
    this.el.hotbar.innerHTML = visible.map((w, i) => {
      const cap = this._caps[w.id];
      const count = this._counts[w.id] || 0;
      const tip = [w.name, w.desc].filter(Boolean).join(' — ');
      return `
        <button type="button" class="gd-weapon"
          data-act="weapon" data-id="${esc(w.id)}" data-cost="${Number(w.cost) || 0}"
          title="${esc(tip)}" aria-label="${esc(w.name || w.id)}, ${fmt(w.cost)} coins">
          ${i < 8 ? `<span class="gd-weapon-key">${i + 1}</span>` : ''}
          ${Number.isFinite(cap) ? `<span class="gd-weapon-cap" data-cap-for="${esc(w.id)}">${count}/${cap}</span>` : ''}
          <span class="gd-weapon-icon">${iconSvg(w.kind, w.color)}</span>
          <span class="gd-weapon-name">${esc(WEAPON_SHORT[w.id] || w.name || w.id)}</span>
          <span class="gd-weapon-cost">${coinSvg(11)}${fmt(w.cost)}</span>
        </button>`;
    }).join('');
    this.updateHotbar(this._coins, this._selectedId, this._counts, this._caps);
    this._syncHotbarMore();
  }

  _syncHotbarMore() {
    if (!this.el.hotbarMore || !this.el.hotbar) return;
    requestAnimationFrame(() => {
      const hb = this.el.hotbar;
      const hasOverflow = hb.children.length > 0 && hb.scrollWidth > hb.clientWidth + 4;
      this.el.hotbarMore.hidden = !hasOverflow;
    });
  }

  _weaponLocked(w) {
    if (!w.unlock) return false;
    if (this._unlockedIds) return !this._unlockedIds.has(w.id);
    return true;
  }

  updateHotbar(coins, selectedId, counts, caps) {
    if (coins != null) {
      this._coins = Number(coins) || 0;
      this._setText(this.el.coins, fmt(this._coins));
    }
    if (selectedId !== undefined) this._selectedId = selectedId;
    if (counts) this._counts = counts;
    if (caps) this._caps = caps;
    this._refreshHotbarAfford();
    this._syncAimBar();
    const sel = this.el.hotbar.querySelector('.gd-selected');
    if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  _syncAimBar() {
    if (!this.el.aimBar) return;
    const inBuild = this.el.hud.classList.contains('gd-in-build') || !this.el.hud.classList.contains('gd-in-battle');
    const show = !!(inBuild && this._selectedId && this._selectedId !== 'burrow-pit');
    this.el.aimBar.hidden = !show;
    this.el.hud.classList.toggle('gd-aim-open', show);
  }

  _refreshHotbarAfford() {
    for (const btn of this.el.hotbar.children) {
      const id = btn.dataset.id;
      const cap = this._caps?.[id];
      const count = this._counts?.[id] || 0;
      const capped = Number.isFinite(cap) && count >= cap;
      btn.classList.toggle('gd-selected', id === String(this._selectedId));
      btn.classList.toggle('gd-unaffordable', Number(btn.dataset.cost) > this._coins);
      btn.classList.toggle('gd-capped', capped);
      const capEl = btn.querySelector('.gd-weapon-cap');
      if (capEl && Number.isFinite(cap)) this._setText(capEl, `${count}/${cap}`);
    }
  }

  _selectWeapon(id) {
    const w = this._weapons.find((x) => String(x.id) === String(id));
    if (w && this._weaponLocked(w)) return;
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
      this.el.abilities.innerHTML =
        `<button type="button" class="gd-auto-btn ${this._autoAbilities ? 'gd-auto-on' : ''}" data-act="auto-toggle" aria-pressed="${this._autoAbilities ? 'true' : 'false'}" title="Auto-cast ready skills">AUTO</button>` +
        this._abilities.map((a) => `
        <button type="button" class="gd-ability gd-ab-${esc(a.kind || 'missile')}" data-act="ability" data-id="${esc(a.id)}"
          title="${esc([a.name, a.desc].filter(Boolean).join(' — '))}" aria-label="${esc(a.name || a.id)}">
          <span class="gd-ability-icon">${iconSvg(a.kind, a.color)}</span>
          <span class="gd-ability-name">${esc(ABILITY_SHORT[a.id] || (a.name || a.id).split(' ').pop())}</span>
          <span class="gd-ability-cd"></span>
          <span class="gd-ability-cd-text"></span>
        </button>`).join('');
    }
    const autoBtn = this.el.abilities.querySelector('.gd-auto-btn');
    if (autoBtn) {
      autoBtn.classList.toggle('gd-auto-on', this._autoAbilities);
      autoBtn.setAttribute('aria-pressed', this._autoAbilities ? 'true' : 'false');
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

  showTurretPanel(turret = {}) {
    this._turret = turret || {};
    const t = this._turret;
    const maxed = !!t.maxed || t.upgradeCost == null;
    const lv = Math.max(1, Math.min(5, Math.round(Number(t.level) || 1)));
    const wMatch = this._weapons.find((w) => (t.id && w.id === t.id) || w.name === t.name)
      || WEAPON_BY_NAME[t.name]
      || {};
    const kind = t.kind || wMatch.kind || 'stream';
    const color = t.color || wMatch.color;
    const pips = Array.from({ length: 5 }, (_, i) =>
      `<span class="gd-tpip ${i < lv ? 'gd-tpip-on' : ''}"></span>`
    ).join('');
    const hideAim = kind === 'pit' || t.id === 'burrow-pit';

    this.el.turretPanel.innerHTML = `
      <div class="gd-turret-head">
        <span class="gd-turret-ico">${iconSvg(kind, color)}</span>
        <div class="gd-turret-info">
          <div class="gd-turret-name">${esc(t.name || 'Turret')}</div>
          <div class="gd-turret-level">Lv ${lv}/5 <span class="gd-tpips">${pips}</span></div>
        </div>
        <button type="button" class="gd-turret-close" data-act="turret-close" aria-label="Close turret panel">✕</button>
      </div>
      <div class="gd-turret-stats">
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.damage)}</div><div class="gd-turret-stat-label">DMG</div></div>
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.range)}</div><div class="gd-turret-stat-label">RNG</div></div>
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.rate)}/s</div><div class="gd-turret-stat-label">RATE</div></div>
      </div>
      ${hideAim ? '' : `
      <div class="gd-turret-aim">
        <span class="gd-turret-aim-label">AIM</span>
        <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="-1" aria-label="Rotate aim left">◀</button>
        <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="1" aria-label="Rotate aim right">▶</button>
      </div>`}
      <div class="gd-turret-actions">
        <button type="button" class="gd-turret-upgrade" data-act="turret-upgrade" data-ref="turretUpgrade">
          ${maxed ? `${starSvg(true, 13)} MAX` : `▲ UPGRADE<span class="gd-turret-btn-sub">${coinSvg(12)}${fmt(t.upgradeCost)}</span>`}
        </button>
        <button type="button" class="gd-turret-sell" data-act="turret-sell">
          SELL<span class="gd-turret-btn-sub">+${fmt(t.sellValue)}</span>
        </button>
      </div>`;
    this.el.turretPanel.hidden = false;
    this.el.hud.classList.add('gd-panel-open');
    this._refreshTurretAfford();
  }

  _refreshTurretAfford() {
    const btn = this.el.turretPanel.querySelector('[data-ref="turretUpgrade"]');
    if (!btn || !this._turret) return;
    const maxed = !!this._turret.maxed || this._turret.upgradeCost == null;
    btn.disabled = maxed || Number(this._turret.upgradeCost) > this._coins;
  }

  hideTurretPanel() {
    this.el.turretPanel.hidden = true;
    this.el.hud.classList.remove('gd-panel-open');
    this._turret = null;
  }

  toast(msg) {
    if (!msg) return;
    this.el.toast.textContent = String(msg);
    this.el.toast.classList.add('gd-toast-show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.remove('gd-toast-show'), 2200);
  }

  clearToast() {
    clearTimeout(this._toastTimer);
    if (this.el.toast) this.el.toast.classList.remove('gd-toast-show');
  }

  setHint(msg) {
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
