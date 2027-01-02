// Unified flat-ink inline SVG icon set for Graveyard Defense.
// Single visual style: 24x24 viewBox, thick #120e0a outline, muted earthy fills,
// zero gradients, zero emoji. Used across HUD, cards, menus, banners, and controls.

const INK = '#120e0a';

function wrap(size, body, cls = '') {
  const s = Math.max(10, Math.round(Number(size) || 16));
  const c = cls ? ` class="gd-ico ${cls}"` : ' class="gd-ico"';
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}"${c} aria-hidden="true">${body}</svg>`;
}

const ICONS = {
  // HUD & core controls
  raid: `<path d="M5 19L17 7M13 5h6v6" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5 19L17 7M13 5h6v6" fill="none" stroke="#eab94e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M19 19L7 7" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M19 19L7 7" stroke="#d8cebb" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="2.2" fill="#c95c32" stroke="${INK}" stroke-width="1.3"/>`,
  keep: `<path d="M4 20V9l2-2V4h3v3h6V4h3v3l2 2v11H4z" fill="#c6c1aa" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M9.5 20v-5.5a2.5 2.5 0 0 1 5 0V20z" fill="#4a3220" stroke="${INK}" stroke-width="1.6"/>
    <rect x="7" y="10" width="2.2" height="3" rx="0.6" fill="#f2cb68"/>
    <rect x="14.8" y="10" width="2.2" height="3" rx="0.6" fill="#f2cb68"/>`,
  heart: `<path d="M12 20.5S3.5 15 3.5 8.8A4.8 4.8 0 0 1 12 5.9a4.8 4.8 0 0 1 8.5 2.9C20.5 15 12 20.5 12 20.5z" fill="#ef6b58" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
    <circle cx="8.5" cy="8.8" r="1.4" fill="#ffd9d2"/>`,
  pause: `<rect x="5" y="4" width="5" height="16" rx="1.4" fill="#f5eedc" stroke="${INK}" stroke-width="1.8"/>
    <rect x="14" y="4" width="5" height="16" rx="1.4" fill="#f5eedc" stroke="${INK}" stroke-width="1.8"/>`,
  speed: `<polygon points="4,5 12,12 4,19" fill="#eab94e" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="12,5 20,12 12,19" fill="#f5eedc" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`,
  missile: `<path d="M6 17C9 10 14 5.5 20.5 3.5 19.5 9.5 15.5 15.5 9 19z" fill="#f5eedc" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M15 6.5c2-1.5 3.8-2.5 5.5-3-0.5 1.8-1.5 3.6-3 5.5z" fill="#ef6b58" stroke="${INK}" stroke-width="1.4"/>
    <polygon points="6,17 2.5,21 8,20" fill="#eab94e" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`,
  check: `<path d="M4.5 12.5l4.8 4.8L19.5 7" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M4.5 12.5l4.8 4.8L19.5 7" fill="none" stroke="#8ce07c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="#f5eedc" stroke-width="2.3" stroke-linecap="round"/>`,
  warn: `<polygon points="12,3 21.5,20 2.5,20" fill="#eab94e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 9.5v5" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"/>
    <circle cx="12" cy="17.2" r="1.3" fill="${INK}"/>`,
  star: `<polygon points="12,2.4 14.9,8.4 21.5,9.4 16.7,14.1 17.9,20.7 12,17.6 6.1,20.7 7.3,14.1 2.5,9.4 9.1,8.4" fill="#eab94e" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>`,
  reroll: `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="#f5eedc" stroke-width="2.3" stroke-linecap="round"/>
    <polygon points="18.2,2.8 20.4,8.6 14.2,7.6" fill="#eab94e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`,
  skip: `<polygon points="4,5.5 13.5,12 4,18.5" fill="#d8cebb" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
    <rect x="15.5" y="5.5" width="3.8" height="13" rx="1" fill="#eab94e" stroke="${INK}" stroke-width="1.8"/>`,
  help: `<circle cx="12" cy="12" r="9.5" fill="#383029" stroke="${INK}" stroke-width="2"/>
    <path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.1-2.6 3.8" fill="none" stroke="#f5eedc" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="12" cy="17.2" r="1.3" fill="#eab94e"/>`,

  // 6 Elements
  ember: `<path d="M12 2.5C15.8 7.2 19.2 10.2 19.2 14.6a7.2 7.2 0 1 1-14.4 0C4.8 10.2 8.2 7.2 12 2.5z" fill="#d96432" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 9.8c1.7 2.2 3.2 3.6 3.2 5.4a3.2 3.2 0 1 1-6.4 0c0-1.8 1.5-3.2 3.2-5.4z" fill="#f2cf6c"/>`,
  rime: `<g stroke="${INK}" stroke-width="4.4" stroke-linecap="round">
      <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>
    </g>
    <g stroke="#8cc8dc" stroke-width="2.2" stroke-linecap="round">
      <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>
    </g>
    <polygon points="12,8.5 15,12 12,15.5 9,12" fill="#eaf6fa" stroke="${INK}" stroke-width="1.5"/>`,
  storm: `<polygon points="13.8,2.2 5.2,13.2 11.4,13.2 9.4,21.8 18.8,10.2 12.6,10.2" fill="#eab94e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M13 6l-3 5h3" fill="none" stroke="#fff4cc" stroke-width="1.4" stroke-linecap="round"/>`,
  blight: `<path d="M12 2.8C15.5 7.8 18.5 11.2 18.5 15a6.5 6.5 0 1 1-13 0c0-3.8 3-7.2 6.5-12.2z" fill="#739c3e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="9.8" cy="14.6" r="1.6" fill="#d8ee9c"/>
    <circle cx="14.4" cy="16.4" r="1.1" fill="#d8ee9c"/>`,
  holy: `<circle cx="12" cy="12" r="5.5" fill="#f2cf6c" stroke="${INK}" stroke-width="2"/>
    <path d="M12 2.2v3.2M12 18.6v3.2M2.2 12h3.2M18.6 12h3.2M5.2 5.2l2.3 2.3M16.5 16.5l2.3 2.3M18.8 5.2l-2.3 2.3M7.5 16.5l-2.3 2.3" stroke="#eab94e" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="2.2" fill="#fff8dc"/>`,
  void: `<circle cx="12" cy="12" r="8.6" fill="#3a284e" stroke="${INK}" stroke-width="2"/>
    <path d="M14.5 5.6a6.6 6.6 0 1 0 3.9 10.6 5.6 5.6 0 1 1-3.9-10.6z" fill="#a87cd0" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="14.8" cy="10.2" r="1.5" fill="#e6d4f7"/>`,

  // Reward types & announcements
  reward_weapon: `<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="#3c4c56" stroke="${INK}" stroke-width="2"/>
    <path d="M7.5 16.5L16.5 7.5M12.5 7.5h4v4" fill="none" stroke="#eab94e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M7.5 7.5l9 9" stroke="#e2d9c4" stroke-width="2.2" stroke-linecap="round"/>`,
  reward_boon: `<polygon points="12,2.5 19.5,8.5 16.8,19.5 7.2,19.5 4.5,8.5" fill="#b8764a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="12,6.5 15.2,11 12,15.8 8.8,11" fill="#f2cf6c" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`,
  reward_perfect: `<polygon points="12,2.2 14.9,8.4 21.5,9.4 16.7,14.1 17.9,20.7 12,17.6 6.1,20.7 7.3,14.1 2.5,9.4 9.1,8.4" fill="#f2cf6c" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="12" cy="12.2" r="2.6" fill="#fff6d6" stroke="${INK}" stroke-width="1.2"/>`,
  boss: `<path d="M4.5 10.5L2.5 5.5 7.8 8.2C9.1 7.4 10.5 7 12 7s2.9.4 4.2 1.2l5.3-2.7-2 5c.9 1.4 1.3 3 1.1 4.8-.4 3.4-3.7 5.7-8.6 5.7s-8.2-2.3-8.6-5.7c-.2-1.8.2-3.4 1.1-4.8z" fill="#3b262a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="7.5,12.5 10.8,13.6 8.2,15.2" fill="#ef6b58"/>
    <polygon points="16.5,12.5 13.2,13.6 15.8,15.2" fill="#ef6b58"/>
    <path d="M8.5 17.6h7" stroke="#eab94e" stroke-width="1.8" stroke-linecap="round"/>`,
  surge: `<path d="M3 16c3-4 6-4 9 0s6 4 9 0" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M3 16c3-4 6-4 9 0s6 4 9 0" fill="none" stroke="#ef6b58" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M5 10.5c2.5-3.5 5-3.5 7.5 0s5 3.5 7.5 0" fill="none" stroke="#eab94e" stroke-width="2.2" stroke-linecap="round"/>`,

  // Navigation / Meta / Shop / Achievements / Fun Modes
  meta: `<path d="M4 11h14l3-3h-8V6H7v3H4z" fill="#8b949a" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M8 11v5l-3 3.5h12l-3-3.5v-5z" fill="#545c62" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
    <circle cx="12" cy="8.5" r="1.4" fill="#eab94e"/>`,
  shop: `<polygon points="7,4 17,4 21,9.5 12,20.5 3,9.5" fill="#5ec8e5" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="7,4 17,4 15,9.5 9,9.5" fill="#9ce6f8"/>
    <path d="M3 9.5h18" stroke="${INK}" stroke-width="1.5"/>`,
  trophy: `<path d="M6 4h12v5a6 6 0 0 1-12 0V4z" fill="#eab94e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M6 6H3.5a2 2 0 0 0 0 4H6M18 6h2.5a2 2 0 0 1 0 4H18" fill="none" stroke="#eab94e" stroke-width="2"/>
    <path d="M12 15v4M8.5 19.5h7" stroke="#c98e26" stroke-width="2.4" stroke-linecap="round"/>`,
  modes: `<circle cx="12" cy="12" r="9.2" fill="#2e4456" stroke="${INK}" stroke-width="2"/>
    <polygon points="12,5 14.4,10.8 12,19 9.6,10.8" fill="#eab94e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="1.8" fill="#f5eedc"/>`,
  daily: `<rect x="4" y="5" width="16" height="15" rx="2.4" fill="#473c32" stroke="${INK}" stroke-width="2"/>
    <rect x="4" y="5" width="16" height="5" rx="1.5" fill="#c95c32" stroke="${INK}" stroke-width="1.8"/>
    <path d="M8.5 3v3.5M15.5 3v3.5" stroke="#eab94e" stroke-width="2.2" stroke-linecap="round"/>
    <polygon points="12,11.5 13.1,13.9 15.7,14.2 13.8,16 14.3,18.5 12,17.2 9.7,18.5 10.2,16 8.3,14.2 10.9,13.9" fill="#eab94e"/>`,
  endless: `<path d="M7.2 15.5c-2 0-3.7-1.6-3.7-3.5s1.7-3.5 3.7-3.5c2.5 0 3.8 2.2 4.8 3.5 1 1.3 2.3 3.5 4.8 3.5 2 0 3.7-1.6 3.7-3.5s-1.7-3.5-3.7-3.5c-2.5 0-3.8 2.2-4.8 3.5-1 1.3-2.3 3.5-4.8 3.5z" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M7.2 15.5c-2 0-3.7-1.6-3.7-3.5s1.7-3.5 3.7-3.5c2.5 0 3.8 2.2 4.8 3.5 1 1.3 2.3 3.5 4.8 3.5 2 0 3.7-1.6 3.7-3.5s-1.7-3.5-3.7-3.5c-2.5 0-3.8 2.2-4.8 3.5-1 1.3-2.3 3.5-4.8 3.5z" fill="none" stroke="#a884d4" stroke-width="2.3" stroke-linecap="round"/>`,
  escape: `<circle cx="14.5" cy="5.5" r="2.6" fill="#f2cf6c" stroke="${INK}" stroke-width="1.8"/>
    <path d="M5 18l5-4 3 1.5 2.5-5-4-1.5-3.5 2.5M14 13l4.5 5" fill="none" stroke="#f5eedc" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
};

export function uiIcon(name, size = 16, cls = '') {
  const key = String(name || '').toLowerCase();
  const body = ICONS[key] || ICONS.star;
  return wrap(size, body, cls);
}

export function elementSvg(elId, size = 20, cls = '') {
  const key = String(elId || '').toLowerCase();
  const map = {
    ember: 'ember', flame: 'ember', fire: 'ember',
    rime: 'rime', frost: 'rime', ice: 'rime',
    storm: 'storm', lightning: 'storm', zap: 'storm',
    blight: 'blight', acid: 'blight', poison: 'blight', venom: 'blight',
    holy: 'holy', radiant: 'holy', light: 'holy',
    void: 'void', shadow: 'void', dark: 'void',
  };
  return uiIcon(map[key] || 'ember', size, cls);
}

export function rewardTypeSvg(type, size = 24, cls = '') {
  const key = String(type || '').toLowerCase();
  if (key === 'weapon' || key === 'arsenal') return uiIcon('reward_weapon', size, cls);
  if (key === 'perfect') return uiIcon('reward_perfect', size, cls);
  if (key === 'boss') return uiIcon('boss', size, cls);
  return uiIcon('reward_boon', size, cls);
}

export function funModeSvg(modeId, size = 20, cls = '') {
  const key = String(modeId || '').toLowerCase();
  if (key === 'daily_challenge') return uiIcon('daily', size, cls);
  if (key === 'boss_rush') return uiIcon('boss', size, cls);
  if (key === 'endless_night') return uiIcon('endless', size, cls);
  if (key === 'escape') return uiIcon('escape', size, cls);
  return uiIcon('modes', size, cls);
}
