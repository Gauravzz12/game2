// Graveyard Defense — DOM overlay UI (menus + HUD).
// Implements the UI API in CONTRACT.md. Flat earthy styling lives in style.css.
// The engine owns game state and audio; this class only renders and calls cb.*
// callbacks. A few navigations (Settings / How to Play / Back / Pause) fall back
// to internal screens when the engine does not synchronously swap the screen,
// so the UI also works standalone (e.g. in the preview harness).

const BUILD_STATES = new Set(['build', 'building', 'prep', 'prepare', 'idle', 'placement', 'ready']);
const KIND_COLORS = {
  stream: '#c98f4e', shell: '#8c5a3b', zap: '#d9a441', cone: '#c05f36',
  frost: '#7fa8b8', mortar: '#7d8f74', beam: '#b85c48', nova: '#9a7fb8',
  missile: '#b85c48', freeze: '#7fa8b8', meteor: '#c05f36',
  sniper: '#a8b8a0', acid: '#8fae4c', shredder: '#c9c2b4', holy: '#e8c15a', pit: '#6e5638',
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

// Trim trailing zeros: 12 -> "12", 1.5 -> "1.5", 0.25 -> "0.25"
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

function starsHtml(n, cls = '') {
  const filled = Math.max(0, Math.min(3, Math.round(Number(n) || 0)));
  let out = `<span class="gd-stars ${cls}" aria-label="${filled} of 3 stars">`;
  for (let i = 0; i < 3; i++) {
    out += i < filled ? '★' : '<span class="gd-star-off">★</span>';
  }
  return out + '</span>';
}

// Small flat inline-SVG icon per weapon / ability kind. No emoji art.
function iconSvg(kind, color) {
  const c = colorCss(color, KIND_COLORS[kind] || '#c98f4e');
  const ink = '#241a10';
  const shapes = {
    stream: `<path d="M8 38 L34 12" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
      <path d="M8 38 L34 12" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="40,6 30,10 38,18" fill="${c}" stroke="${ink}" stroke-width="2"/>
      <polygon points="6,34 14,36 10,44" fill="#d8cbae" stroke="${ink}" stroke-width="2"/>
      <path d="M14 44 L40 18" stroke="${ink}" stroke-width="4" stroke-linecap="round" opacity="0.45"/>`,
    shell: `<rect x="6" y="26" width="24" height="11" rx="4" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <rect x="26" y="28.5" width="14" height="6" rx="2" fill="#4a3826" stroke="${ink}" stroke-width="2"/>
      <circle cx="15" cy="41" r="6" fill="#4a3826" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="15" cy="41" r="2" fill="#d8cbae"/>
      <circle cx="37" cy="13" r="6" fill="#2e2318" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="35" cy="11" r="1.8" fill="#d8cbae"/>`,
    zap: `<polygon points="27,3 12,27 22,27 18,45 37,19 26,19" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>`,
    cone: `<path d="M24 4 C30 14 38 19 38 30 a14 14 0 1 1 -28 0 C10 19 18 14 24 4 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M24 20 C27 25 31 27 31 33 a7 7 0 1 1 -14 0 C17 27 21 25 24 20 Z" fill="#e8c15a"/>`,
    frost: `<g stroke="${c}" stroke-width="4" stroke-linecap="round">
      <path d="M24 5 V43 M8 14 L40 34 M40 14 L8 34"/></g>
      <g stroke="${ink}" stroke-width="1.6" stroke-linecap="round" opacity="0.55">
      <path d="M24 5 V43 M8 14 L40 34 M40 14 L8 34"/></g>
      <circle cx="24" cy="24" r="5" fill="#eef3ec" stroke="${ink}" stroke-width="2"/>`,
    mortar: `<path d="M12 42 L26 16 L36 21 L24 44 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="31" cy="18" rx="6" ry="3.4" transform="rotate(28 31 18)" fill="#2e2318" stroke="${ink}" stroke-width="2"/>
      <path d="M34 12 Q42 4 44 14" fill="none" stroke="#d8cbae" stroke-width="2.4" stroke-dasharray="1 5" stroke-linecap="round"/>
      <circle cx="44" cy="18" r="3.6" fill="#2e2318" stroke="${ink}" stroke-width="2"/>
      <rect x="6" y="42" width="26" height="4" rx="2" fill="#4a3826" stroke="${ink}" stroke-width="2"/>`,
    beam: `<polygon points="14,10 30,24 14,38" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M30 24 H45" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
      <path d="M30 24 H45" stroke="#f3e9d2" stroke-width="2" stroke-linecap="round"/>
      <circle cx="14" cy="24" r="4" fill="#f3e9d2" stroke="${ink}" stroke-width="2"/>`,
    nova: `<polygon points="24,3 29,17 44,12 34,23 45,31 30,31 34,45 24,35 14,45 18,31 3,31 14,23 4,12 19,17"
      fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="24" cy="24" r="6" fill="#f3e9d2" stroke="${ink}" stroke-width="2"/>`,
    missile: `<path d="M14 34 C20 20 30 10 42 6 C40 18 32 30 20 38 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="31" cy="17" r="4" fill="#f3e9d2" stroke="${ink}" stroke-width="2"/>
      <polygon points="14,34 6,42 16,40" fill="#e8c15a" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="20,38 14,46 24,42" fill="#c05f36" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`,
    freeze: `<circle cx="24" cy="24" r="19" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <g stroke="#eef3ec" stroke-width="3.4" stroke-linecap="round">
      <path d="M24 11 V37 M13 17 L35 31 M35 17 L13 31"/></g>`,
    meteor: `<path d="M6 6 L26 24 M14 4 L30 18 M4 16 L20 30" stroke="#e8c15a" stroke-width="4" stroke-linecap="round"/>
      <circle cx="32" cy="32" r="12" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="28" cy="28" r="3" fill="#8c3b2e"/>
      <circle cx="37" cy="36" r="2.4" fill="#8c3b2e"/>`,
    sniper: `<circle cx="24" cy="24" r="15" fill="none" stroke="${c}" stroke-width="4"/>
      <path d="M24 3 V15 M24 33 V45 M3 24 H15 M33 24 H45" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="24" cy="24" r="3.4" fill="#b03a2e" stroke="${ink}" stroke-width="1.6"/>`,
    acid: `<path d="M20 5 h8 M22 5 v12 L12 36 a5 5 0 0 0 5 7 h14 a5 5 0 0 0 5-7 L26 17 V5" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="21" cy="34" r="3" fill="#eef3ec"/><circle cx="29" cy="28" r="2.2" fill="#eef3ec"/>`,
    shredder: `<circle cx="24" cy="24" r="9" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
      <path d="M24 4 v9 M24 35 v9 M4 24 h9 M35 24 h9 M10 10 l6 6 M32 32 l6 6 M38 10 l-6 6 M16 32 l-6 6" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="24" cy="24" r="3.4" fill="#2e2318"/>`,
    holy: `<path d="M24 5 a13 13 0 0 1 13 13 c0 9 4 12 4 12 H7 s4-3 4-12 A13 13 0 0 1 24 5 Z" fill="${c}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="24" cy="38" r="4.4" fill="#8c5a3b" stroke="${ink}" stroke-width="2"/>
      <path d="M24 12 v10 M19 17 h10" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
    pit: `<ellipse cx="24" cy="30" rx="18" ry="10" fill="#2e2318" stroke="${ink}" stroke-width="2.5"/>
      <ellipse cx="24" cy="28" rx="12" ry="6" fill="#171008"/>
      <path d="M8 18 l6 5 M40 18 l-6 5 M24 12 v7" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`,
  };
  const body = shapes[kind] || `<path d="M10 40 V26 a14 14 0 0 1 28 0 V40 Z" fill="${c}" stroke="${ink}" stroke-width="2.5"/>
    <rect x="26" y="20" width="17" height="6" rx="3" fill="#4a3826" stroke="${ink}" stroke-width="2"/>
    <circle cx="24" cy="27" r="4.5" fill="#f3e9d2" stroke="${ink}" stroke-width="2"/>`;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

const EFFECT_LABELS = {
  startCoins: (v) => `+${fmtNum(v)} starting coins`,
  health: (v) => `+${fmtNum(v)} graveyard health`,
  damagePct: (v) => `+${fmtNum(pct(v))}% turret damage`,
  ratePct: (v) => `+${fmtNum(pct(v))}% fire rate`,
  rangePct: (v) => `+${fmtNum(pct(v))}% turret range`,
  coinPct: (v) => `+${fmtNum(pct(v))}% coins earned`,
  abilityCdPct: (v) => `${v > 0 ? '−' : '+'}${fmtNum(Math.abs(pct(v)))}% ability cooldown`,
  sellPct: (v) => `+${fmtNum(pct(v))}% sell value`,
  interestPct: (v) => `+${fmtNum(pct(v))}% wave interest`,
};
function pct(v) { return Math.abs(v) <= 1 ? v * 100 : v; }

function perLevelText(perLevel) {
  if (perLevel == null) return '';
  if (typeof perLevel === 'string') return perLevel;
  if (typeof perLevel === 'number') return `+${fmtNum(perLevel)} per level`;
  if (typeof perLevel === 'object') {
    return Object.entries(perLevel).map(([key, v]) => {
      if (key.startsWith('unlockWeapon')) return 'Unlocks this turret for every run';
      if (EFFECT_LABELS[key]) return EFFECT_LABELS[key](Number(v) || 0);
      const label = key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      return `+${fmtNum(v)} ${label}`;
    }).join(' · ') + (Object.keys(perLevel).some((k) => !k.startsWith('unlockWeapon')) ? ' per level' : '');
  }
  return '';
}

function muteSvg(muted) {
  return muted
    ? `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="#e2d5b4" stroke="#241a10" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M16 9l5 6M21 9l-5 6" stroke="#d96b52" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`
    : `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="#e8c15a" stroke="#241a10" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="#e2d5b4" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
}

function lockSvg() {
  return `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
    <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#e2d5b4" stroke-width="2"/>
    <rect x="3" y="7" width="10" height="7" rx="2" fill="#8a795c" stroke="#241a10" stroke-width="1.4"/>
  </svg>`;
}

function metaIconSvg(id = '') {
  const key = String(id).toLowerCase();
  if (key.includes('tesla')) return iconSvg('zap', '#7d9bb3');
  if (key.includes('rail')) return iconSvg('sniper', '#a8b8a0');
  if (key.includes('nova')) return iconSvg('nova', '#b39a7d');
  if (key.includes('coin') || key.includes('chest') || key.includes('robber')) return `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="16" fill="#d9a441" stroke="#241a10" stroke-width="3"/><circle cx="24" cy="24" r="10" fill="none" stroke="#8a6524" stroke-width="2.5"/></svg>`;
  if (key.includes('gate') || key.includes('health')) return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 6 L40 12 V24 C40 34 32 41 24 44 C16 41 8 34 8 24 V12 Z" fill="#6d8f56" stroke="#241a10" stroke-width="3"/><path d="M24 14 v18 M15 23 h18" stroke="#f3e9d2" stroke-width="4" stroke-linecap="round"/></svg>`;
  if (key.includes('bone') || key.includes('damage')) return iconSvg('stream', '#c98f4e');
  if (key.includes('hand') || key.includes('rate')) return iconSvg('shredder', '#d9c698');
  if (key.includes('tower') || key.includes('range')) return iconSvg('mortar', '#8fa382');
  if (key.includes('spirit') || key.includes('ability')) return iconSvg('freeze', '#7fa8b8');
  if (key.includes('scrap') || key.includes('sell')) return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 34 L26 10 L36 16 L22 40 Z" fill="#c9973f" stroke="#241a10" stroke-width="3"/><circle cx="15" cy="36" r="5" fill="#6e5638" stroke="#241a10" stroke-width="2.5"/></svg>`;
  return iconSvg('holy', '#e8c15a');
}

function mapSvg() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="#7d8f74" stroke="#241a10" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M9 4v14M15 6v14" stroke="#241a10" stroke-width="1.6"/>
  </svg>`;
}

function infoSvg() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <circle cx="12" cy="12" r="9" fill="#5a4630" stroke="#e2d5b4" stroke-width="1.8"/>
    <path d="M12 10.5v6" stroke="#f3e9d2" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="12" cy="7.2" r="1.4" fill="#e8c15a"/>
  </svg>`;
}

export class UI {
  constructor(rootEl, cb = {}) {
    this.root = rootEl;
    this.cb = cb || {};
    this._save = {};
    this._maps = [];
    this._metaUpgrades = [];
    this._mode = 'campaign';
    this._screen = null;      // 'title' | 'maps' | 'meta' | 'settings' | 'howto' | 'report'
    this._returnTo = 'title';  // where settings/howto back goes internally
    this._weapons = [];
    this._selectedId = null;
    this._coins = 0;
    this._unlockedIds = null;
    this._abilities = [];
    this._abilitySig = '';
    this._cooldowns = {};
    this._armedId = null;
    this._turret = null;
    this._muted = false;
    this._minimapOpen = true;
    this._autoAbilities = false;
    this._speed = 1;
    this._hudState = {};
    this._settings = { music: 0.8, sfx: 0.8, quality: 'high' };
    this._toastTimer = null;
    this._textCache = new WeakMap();

    rootEl.classList.add('gd-ui');
    rootEl.innerHTML = `
      <div class="gd-hud" hidden>
        <div class="gd-hud-top">
          <div class="gd-hud-left">
            <span class="gd-stat-pill gd-coins-pill"><span class="gd-coin-dot"></span><span data-ref="coins">0</span></span>
            <span class="gd-stat-pill gd-kills-pill">K:<span data-ref="kills">0</span></span>
            <span class="gd-stat-pill gd-hud-meta" data-ref="metaLine" hidden>+<span data-ref="metaEarned">0</span>☠</span>
          </div>
          <div class="gd-health" data-ref="healthBox">
            <div class="gd-health-track">
              <div class="gd-health-fill" data-ref="healthFill"></div>
              <span class="gd-health-label" data-ref="healthLabel">20/20</span>
            </div>
          </div>
          <div class="gd-hud-right">
            <span class="gd-stat-pill gd-wave-pill" data-ref="wave">W1/10</span>
            <span class="gd-stat-pill gd-left-pill" data-ref="remainingLine"><span data-ref="remaining">0</span></span>
            <div class="gd-top-btns">
              <button type="button" class="gd-ctl-btn gd-ctl-speed" data-act="speed-cycle" data-ref="speedBtn" aria-label="Cycle game speed">1×</button>
              <button type="button" class="gd-ctl-btn gd-ctl-ico" data-act="info" aria-label="Map info">${infoSvg()}</button>
              <button type="button" class="gd-ctl-btn gd-ctl-ico" data-act="minimap-toggle" data-ref="mapBtn" aria-label="Toggle minimap">${mapSvg()}</button>
              <button type="button" class="gd-ctl-btn gd-ctl-ico gd-ctl-mute" data-act="mute-toggle" data-ref="muteBtn" aria-label="Toggle sound">${muteSvg(false)}</button>
              <button type="button" class="gd-ctl-btn gd-ctl-pause" data-act="pause" aria-label="Pause game">❚❚</button>
            </div>
          </div>
        </div>
        <div class="gd-minimap-box" data-ref="minimapBox" hidden>
          <canvas class="gd-minimap-canvas" data-ref="minimapCanvas" width="192" height="108"></canvas>
        </div>
        <div class="gd-abilities" data-ref="abilities"></div>
        <div class="gd-aim-bar" data-ref="aimBar" hidden>
          <span class="gd-aim-bar-label">AIM</span>
          <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="-1" aria-label="Rotate placement aim left">◀</button>
          <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="1" aria-label="Rotate placement aim right">▶</button>
          <button type="button" class="gd-aim-btn gd-aim-cancel" data-act="weapon-cancel" aria-label="Cancel placement">✕</button>
        </div>
        <div class="gd-turret-panel" data-ref="turretPanel" hidden></div>
        <div class="gd-hint" data-ref="hint" hidden></div>
        <div class="gd-hud-bottom">
          <div class="gd-hotbar-wrap">
            <div class="gd-hotbar" data-ref="hotbar" role="toolbar" aria-label="Turrets"></div>
            <button type="button" class="gd-hotbar-more" data-act="hotbar-more" aria-label="Show more turrets">›</button>
          </div>
          <button type="button" class="gd-start-wave" data-act="start-wave" data-ref="startWave">▶ WAVE 1</button>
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
      wave: q('wave'), remainingLine: q('remainingLine'), remaining: q('remaining'),
      abilities: q('abilities'), aimBar: q('aimBar'), turretPanel: q('turretPanel'), hint: q('hint'),
      hotbar: q('hotbar'), startWave: q('startWave'), muteBtn: q('muteBtn'),
      mapBtn: q('mapBtn'), speedBtn: q('speedBtn'),
      minimapBox: q('minimapBox'), minimapCanvas: q('minimapCanvas'),
    };

    this._onClick = (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.disabled) return;
      this._dispatch(btn.dataset.act, btn.dataset.id, btn);
    };
    rootEl.addEventListener('click', this._onClick);
    this.el.screen.addEventListener('input', (e) => this._onSettingInput(e));

    // DOM minimap pointer jump & drag (pixel-accurate regardless of Phaser camera zoom)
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
    if (this.el.muteBtn) {
      this.el.muteBtn.innerHTML = muteSvg(this._muted);
      this.el.muteBtn.classList.toggle('gd-ctl-muted', this._muted);
      this.el.muteBtn.setAttribute('aria-label', this._muted ? 'Unmute sound' : 'Mute sound');
    }
  }

  setMinimapOpen(open) {
    this._minimapOpen = !!open;
    if (this.el.mapBtn) {
      this.el.mapBtn.classList.toggle('gd-ctl-on', this._minimapOpen);
    }
    if (this.el.minimapBox) {
      this.el.minimapBox.hidden = !this._minimapOpen;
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
    clearTimeout(this._toastTimer);
    this.root.innerHTML = '';
  }

  // ---------- internal helpers ----------

  _setText(el, value) {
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

  _bonesChip(save) {
    return `<span class="gd-chip"><span class="gd-bones">☠ ${fmt(save?.meta)}</span><span class="gd-chip-label">BONES</span></span>`;
  }

  _backBtn() {
    return `<button type="button" class="gd-btn gd-btn-small" data-act="back">◀ Back</button>`;
  }

  _dispatch(act, id, btn) {
    const cb = this.cb;
    switch (act) {
      case 'play': cb.onPlay?.(); break;
      case 'meta-open': cb.onMetaOpen?.(); break;
      case 'howto':
        this._returnTo = this._screen === 'pause' || !this.el.pause.hidden ? 'pause' : 'title';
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
      case 'info':
        cb.onInfo?.();
        break;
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
      case 'hotbar-more': this.el.hotbar.scrollBy({ left: 300, behavior: 'smooth' }); break;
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
    if (this._screen !== from || this.el.screen.hidden) return; // engine navigated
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
      this.el.speedBtn.textContent = `${n}×`;
      this.el.speedBtn.classList.toggle('gd-ctl-on', n > 1);
      this.el.speedBtn.setAttribute('aria-label', `Game speed ${n}x, tap to cycle`);
    }
  }

  // ---------- screens ----------

  showTitle(save = {}) {
    this._save = save || {};
    this._settings = { ...this._settings, ...(this._save.settings || {}) };
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const totalStars = Object.values(this._save.stars || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    this._showScreen('title', 'gd-title-screen', `
      <div class="gd-title-moon" aria-hidden="true"></div>
      <div class="gd-title-box">
        <p class="gd-tagline">The dead are coming for the gate</p>
        <h1 class="gd-game-name">Graveyard<br><span class="gd-name-accent">Defense</span></h1>
        <div class="gd-title-stats">
          ${this._bonesChip(this._save)}
          ${totalStars > 0 ? `<span class="gd-chip"><span class="gd-stars">★</span> ${fmt(totalStars)}<span class="gd-chip-label">STARS</span></span>` : ''}
        </div>
        <div class="gd-title-menu">
          <button type="button" class="gd-btn gd-btn-primary gd-title-play" data-act="play">▶ PLAY</button>
          <div class="gd-title-row">
            <button type="button" class="gd-btn gd-btn-gold" data-act="meta-open">☠ Meta Upgrades</button>
            <button type="button" class="gd-btn" data-act="howto">How to Play</button>
            <button type="button" class="gd-btn" data-act="settings-open">Settings</button>
          </div>
        </div>
      </div>
      <div class="gd-title-ground" aria-hidden="true">${titleGroundSvg()}</div>
      <p class="gd-title-foot">Build turrets beside the path · Rotate their aim · Hold the gate</p>`);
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
        <div>
          <h2 class="gd-screen-title">Choose a Graveyard</h2>
          <p class="gd-screen-sub">${this._mode === 'endless'
            ? 'Endless: survive as many waves as you can.'
            : 'Campaign: clear every wave to earn stars.'}</p>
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
    const lockMsg = prevName ? `Clear ${prevName} to unlock.` : 'Locked — clear the earlier map first.';
    const mech = map.mechanic ? `<span class="gd-map-mech">${esc(map.mechanic.name || map.mechanic.type)}</span>` : '';
    return `
      <article class="gd-map-card ${unlocked ? '' : 'gd-locked'}"
        ${unlocked ? `data-act="map" data-id="${esc(map.id)}" role="button" tabindex="0" aria-label="Play ${esc(map.name)}"`
                   : `data-act="map-locked" data-msg="${esc(lockMsg)}"`}>
        <div class="gd-map-preview">${mapPreviewSvg(map)}${mech}</div>
        <div class="gd-map-name">${esc(map.name || map.id)}</div>
        <div class="gd-map-desc">${esc(map.desc || '')}</div>
        <div class="gd-map-meta">
          <span>${starsHtml(stars)}</span>
          <span><span class="gd-map-meta-label">WAVES</span> ${this._mode === 'endless' ? '∞' : fmt(map.waves)}</span>
          ${best > 0 ? `<span><span class="gd-map-meta-label">BEST</span> W${fmt(best)}</span>` : ''}
          ${map.startCoins != null ? `<span><span class="gd-map-meta-label">START</span> ${fmt(map.startCoins)}c</span>` : ''}
          ${map.health != null ? `<span><span class="gd-map-meta-label">HP</span> ${fmt(map.health)}</span>` : ''}
        </div>
        ${unlocked
          ? `<button type="button" class="gd-map-play" data-act="map" data-id="${esc(map.id)}">▶ ${this._mode === 'endless' ? 'ENDLESS' : 'PLAY'}</button>`
          : `<div class="gd-map-lock">${lockSvg()} ${esc(lockMsg)}</div>`}
      </article>`;
  }

  showMeta(save = {}, metaUpgrades = []) {
    this._save = save || {};
    this._metaUpgrades = Array.isArray(metaUpgrades) ? metaUpgrades : [];
    this.el.hud.hidden = true;
    this.el.pause.hidden = true;
    const cards = this._metaUpgrades.map((u) => this._metaCard(u)).join('');
    this._showScreen('meta', 'gd-meta-screen', `
      <div class="gd-screen-head">
        ${this._backBtn()}
        <div>
          <h2 class="gd-screen-title">Meta Upgrades</h2>
          <p class="gd-screen-sub">Permanent upgrades, bought with bones from every run.</p>
        </div>
        <div class="gd-spacer"></div>
        ${this._bonesChip(this._save)}
      </div>
      <div class="gd-meta-grid">${cards || '<p class="gd-screen-sub">No upgrades available.</p>'}</div>`);
  }

  _metaCard(u) {
    const save = this._save || {};
    const level = Math.max(0, Number(save.metaLevels?.[u.id]) || 0);
    const max = Math.max(1, Number(u.max) || 1);
    const maxed = level >= max;
    const cost = Number.isFinite(Number(u.cost))
      ? Number(u.cost)
      : Math.round((Number(u.baseCost) || 0) * Math.pow(Number(u.growth) || 1, level));
    const afford = (Number(save.meta) || 0) >= cost;
    const effect = perLevelText(u.perLevel);
    const isUnlock = /unlock/i.test(u.desc || '') || String(u.id || '').startsWith('unlock_');
    let pips = '';
    if (max <= 12) {
      pips = '<span class="gd-pips">' +
        Array.from({ length: max }, (_, i) => `<span class="gd-pip ${i < level ? 'gd-pip-on' : ''}"></span>`).join('') +
        '</span>';
    }
    return `
      <article class="gd-meta-card ${maxed ? 'gd-meta-maxed' : afford ? 'gd-meta-afford' : ''}">
        <div class="gd-meta-head">
          <span class="gd-meta-icon">${metaIconSvg(u.id)}</span>
          <div class="gd-meta-title-wrap">
            <div class="gd-meta-name">${esc(u.name || u.id)}</div>
            <div class="gd-meta-level"><span>Lv ${level}/${max}</span>${pips}</div>
          </div>
        </div>
        <div class="gd-meta-desc">${esc(u.desc || (isUnlock ? '' : effect))}</div>
        <button type="button" class="gd-meta-buy ${maxed ? 'gd-maxed' : ''}" data-act="meta-buy" data-id="${esc(u.id)}"
          ${maxed || !afford ? 'disabled' : ''}>
          ${maxed ? '★ MAXED' : `Buy · ☠ ${fmt(cost)}`}
        </button>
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
        <h2 class="gd-screen-title">Settings</h2>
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
        <p class="gd-panel-note">Changes apply and save right away.</p>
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
        <h2 class="gd-screen-title">How to Play</h2>
        <div class="gd-howto">
          <section><h3>Hold the gate</h3>
            <p>Skeleton hordes follow the dirt path to your gate. Every one that gets through costs health — at zero, the graveyard falls.</p></section>
          <section><h3>Build first</h3>
            <p>Before each wave, pick a turret from the hotbar, then tap a highlighted build spot beside the path. Spend wisely: you cannot build mid-wave.</p></section>
          <section><h3>Aim matters</h3>
            <p>Turrets cover a firing arc, not a full circle. Tap a placed turret and use ◀ ▶ to rotate its aim onto the path, upgrade it, or sell it.</p></section>
          <section><h3>Abilities</h3>
            <p>During a wave, tap an ability on the right, then tap where it should land. Big damage, long cooldown — save them for brutes and bosses.</p></section>
          <section><h3>Coins &amp; bones</h3>
            <p>Kills earn coins for more turrets. Finishing runs earns bones (☠) for permanent Meta Upgrades on the title screen.</p></section>
          <section><h3>Controls</h3>
            <p>Drag to scroll the battlefield, pinch to zoom. Tap a turret card, tap a build spot, use the AIM ◀ ▶ buttons to rotate. Use 1× / 2× / 3× for speed, ❚❚ to pause. (Desktop: keys 1–8, Q/E.)</p></section>
        </div>
        <div class="gd-panel-actions">
          ${this._backBtn()}
          <button type="button" class="gd-btn gd-btn-primary gd-btn-small" data-act="play">▶ Play</button>
        </div>
      </div>`);
  }

  hideScreens() {
    this.el.screen.hidden = true;
    this.el.pause.hidden = true;
    this._screen = null;
  }

  showPause() {
    this.el.pause.innerHTML = `
      <div class="gd-panel">
        <h2 class="gd-screen-title">Paused</h2>
        <div class="gd-pause-menu">
          <button type="button" class="gd-btn gd-btn-primary" data-act="resume">▶ Resume</button>
          <button type="button" class="gd-btn" data-act="restart">↻ Restart Map</button>
          <button type="button" class="gd-btn" data-act="howto">How to Play</button>
          <button type="button" class="gd-btn" data-act="settings-open">Settings</button>
          <button type="button" class="gd-btn gd-btn-danger" data-act="quit">Quit to Title</button>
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
      starsRow += `<span class="gd-star-pop" style="${i < stars ? '' : 'color:#6e5f49'}">★</span>`;
    }
    this.el.pause.hidden = true;
    this.hideTurretPanel();
    this._showScreen('report', 'gd-screen-dim', `
      <div class="gd-panel gd-report">
        <h2 class="gd-report-title ${victory ? 'gd-win' : 'gd-lose'}">${victory ? 'Victory!' : 'The Gate Has Fallen'}</h2>
        <p class="gd-report-sub">${esc(r.mapName || '')}${r.mode ? ` · ${r.mode === 'endless' ? 'Endless' : 'Campaign'}` : ''}</p>
        <div class="gd-report-stars gd-stars" aria-label="${stars} of 3 stars">${starsRow}</div>
        <div class="gd-report-grid">
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.waves)}</div><div class="gd-report-stat-label">Waves</div></div>
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.kills)}</div><div class="gd-report-stat-label">Kills</div></div>
          <div class="gd-report-stat"><div class="gd-report-stat-value">${fmt(r.coinsEarned)}</div><div class="gd-report-stat-label">Coins earned</div></div>
          <div class="gd-report-stat"><div class="gd-report-stat-value">☠ +${fmt(r.metaEarned)}</div><div class="gd-report-stat-label">Bones</div></div>
        </div>
        <div class="gd-panel-actions">
          <button type="button" class="gd-btn gd-btn-primary" data-act="restart">↻ Play Again</button>
          <button type="button" class="gd-btn" data-act="report-maps">Maps</button>
          <button type="button" class="gd-btn" data-act="quit">Main Menu</button>
        </div>
      </div>`);
  }

  // ---------- HUD ----------

  showHUD() {
    this.hideScreens();
    this.hideTurretPanel();
    this.el.hud.hidden = false;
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
    if (s.kills != null) this._setText(this.el.kills, fmt(s.kills));
    if (s.metaEarned != null) {
      this.el.metaLine.hidden = !(Number(s.metaEarned) > 0);
      this._setText(this.el.metaEarned, fmt(s.metaEarned));
    }

    const health = Number(this._hudState.health);
    const maxHealth = Number(this._hudState.maxHealth);
    if (Number.isFinite(health) && Number.isFinite(maxHealth) && maxHealth > 0) {
      const frac = Math.max(0, Math.min(1, health / maxHealth));
      this._setText(this.el.healthLabel, `♥ ${fmt(Math.max(0, health))}/${fmt(maxHealth)}`);
      const w = `${Math.round(frac * 1000) / 10}%`;
      if (this.el.healthFill.style.width !== w) this.el.healthFill.style.width = w;
      this.el.healthBox.classList.toggle('gd-health-low', frac <= 0.3);
    }

    if (s.wave != null || s.wavesTotal != null || s.mode != null) {
      const wave = Number(this._hudState.wave) || 1;
      const total = Number(this._hudState.wavesTotal);
      const endless = this._hudState.mode === 'endless' || !Number.isFinite(total) || total <= 0;
      this._setText(this.el.wave, endless ? `W${fmt(wave)} ∞` : `W${fmt(wave)}/${fmt(total)}`);
      this._setText(this.el.startWave, `▶ WAVE ${fmt(wave)}`);
    }
    if (s.remaining != null) {
      const inBattle = String(this._hudState.state || '').toLowerCase() === 'battle';
      this.el.remainingLine.hidden = !inBattle;
      this._setText(this.el.remaining, `${fmt(s.remaining)} left`);
    }
    if (s.speed != null) this._markSpeed(Number(s.speed) || 1);
    if (s.state != null && s.state !== 'paused' && s.state !== 'pause') {
      const st = String(s.state).toLowerCase();
      this.el.startWave.hidden = !BUILD_STATES.has(st);
      this.el.hud.classList.toggle('gd-in-build', BUILD_STATES.has(st));
      this.el.hud.classList.toggle('gd-in-battle', st === 'battle');
      this.el.remainingLine.hidden = st !== 'battle';
      this._syncAimBar();
    }
  }

  showHotbar(weapons = [], selectedId = null, coins = 0, unlockedIds = null) {
    this._weapons = Array.isArray(weapons) ? weapons : [];
    this._selectedId = selectedId ?? null;
    if (coins != null) this._coins = Number(coins) || 0;
    this._unlockedIds = unlockedIds == null ? null
      : (unlockedIds instanceof Set ? unlockedIds : new Set(unlockedIds));
    this.el.hotbar.innerHTML = this._weapons.map((w, i) => {
      const locked = this._weaponLocked(w);
      const costLine = locked
        ? (w.unlock?.meta ? 'SHOP' : 'LOCKED')
        : `${fmt(w.cost)}c`;
      const tip = [w.name, w.desc].filter(Boolean).join(' — ');
      return `
        <button type="button" class="gd-weapon ${locked ? 'gd-weapon-locked' : ''}"
          data-act="weapon" data-id="${esc(w.id)}" data-cost="${Number(w.cost) || 0}" data-locked="${locked ? 1 : 0}"
          title="${esc(tip)}" aria-label="${esc(w.name || w.id)}${locked ? ', locked' : `, ${fmt(w.cost)} coins`}">
          ${i < 8 ? `<span class="gd-weapon-key">${i + 1}</span>` : ''}
          ${locked ? `<span class="gd-weapon-lock">${lockSvg()}</span>` : ''}
          <span class="gd-weapon-icon">${iconSvg(w.kind, w.color)}</span>
          <span class="gd-weapon-name">${esc(WEAPON_SHORT[w.id] || w.name || w.id)}</span>
          <span class="gd-weapon-cost">${costLine}</span>
        </button>`;
    }).join('');
    this.updateHotbar(this._coins, this._selectedId);
  }

  _weaponLocked(w) {
    if (!w.unlock) return false;
    if (this._unlockedIds) return !this._unlockedIds.has(w.id);
    return true;
  }

  updateHotbar(coins, selectedId) {
    if (coins != null) {
      this._coins = Number(coins) || 0;
      this._setText(this.el.coins, fmt(this._coins));
    }
    if (selectedId !== undefined) this._selectedId = selectedId;
    this._refreshHotbarAfford();
    this._syncAimBar();
    const sel = this.el.hotbar.querySelector('.gd-selected');
    if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  _syncAimBar() {
    if (!this.el.aimBar) return;
    const inBuild = this.el.hud.classList.contains('gd-in-build') || !this.el.hud.classList.contains('gd-in-battle');
    this.el.aimBar.hidden = !(inBuild && this._selectedId && this._selectedId !== 'burrow-pit');
  }

  _refreshHotbarAfford() {
    for (const btn of this.el.hotbar.children) {
      const locked = btn.dataset.locked === '1';
      btn.classList.toggle('gd-selected', !locked && btn.dataset.id === String(this._selectedId));
      btn.classList.toggle('gd-unaffordable', !locked && Number(btn.dataset.cost) > this._coins);
    }
  }

  _selectWeapon(id) {
    const w = this._weapons.find((x) => String(x.id) === String(id));
    if (w && this._weaponLocked(w)) {
      this.toast(w.unlock?.meta
        ? `${w.name} is unlocked in Meta Upgrades (☠).`
        : `${w.name} is locked — clear more maps to unlock it.`);
      return;
    }
    this._selectedId = id;
    this._refreshHotbarAfford();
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
        `<button type="button" class="gd-auto-btn ${this._autoAbilities ? 'gd-auto-on' : ''}" data-act="auto-toggle" aria-pressed="${this._autoAbilities ? 'true' : 'false'}" title="Auto-cast ready abilities at the densest horde cluster">AUTO</button>` +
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
      this.toast(secs > 0 ? `${a?.name || 'Ability'} recharging… ${secs}s` : 'Ability recharging…');
      return;
    }
    this.cb.onAbility?.(id);
  }

  showTurretPanel(turret = {}) {
    this._turret = turret || {};
    const t = this._turret;
    const maxed = !!t.maxed || t.upgradeCost == null;
    this.el.turretPanel.innerHTML = `
      <div class="gd-turret-head">
        <div class="gd-turret-name">${esc(t.name || 'Turret')}</div>
        <div class="gd-turret-level">Lv ${fmt(t.level || 1)}${maxed ? ' ★' : ''}</div>
        <button type="button" class="gd-turret-close" data-act="turret-close" aria-label="Close turret panel">✕</button>
      </div>
      <div class="gd-turret-stats">
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.damage)}</div><div class="gd-turret-stat-label">Damage</div></div>
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.range)}</div><div class="gd-turret-stat-label">Range</div></div>
        <div class="gd-turret-stat"><div class="gd-turret-stat-value">${fmtNum(t.rate)}/s</div><div class="gd-turret-stat-label">Rate</div></div>
      </div>
      <div class="gd-turret-aim">
        <span class="gd-turret-aim-label">Rotate aim</span>
        <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="-1" aria-label="Rotate aim left">◀</button>
        <button type="button" class="gd-aim-btn" data-act="turret-rotate" data-id="1" aria-label="Rotate aim right">▶</button>
      </div>
      <div class="gd-turret-actions">
        <button type="button" class="gd-turret-upgrade" data-act="turret-upgrade" data-ref="turretUpgrade">
          ${maxed ? '★ MAX LEVEL' : `▲ Upgrade<span class="gd-turret-btn-sub">${fmt(t.upgradeCost)}c</span>`}
        </button>
        <button type="button" class="gd-turret-sell" data-act="turret-sell">
          Sell<span class="gd-turret-btn-sub">+${fmt(t.sellValue)}c</span>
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
    this._toastTimer = setTimeout(() => this.el.toast.classList.remove('gd-toast-show'), 2400);
  }

  setHint(msg) {
    if (!msg) {
      this.el.hint.hidden = true;
      this.el.hint.textContent = '';
      return;
    }
    this._setText(this.el.hint, String(msg).replace('Q/E rotates aim.', 'Use AIM ◀ ▶ to rotate.').replace('Q/E rotate', 'AIM ◀ ▶ rotate'));
    this.el.hint.hidden = false;
  }
}

// Flat layered graveyard skyline for the title screen (inline SVG, no gradients).
function titleGroundSvg() {
  const pines = [
    [15, 76, 26], [85, 86, 22], [268, 72, 28], [690, 74, 28], [868, 78, 26], [938, 86, 22],
  ].map(([x, y, w]) =>
    `<polygon points="${x},${y - 36} ${x - w / 2},${y + 6} ${x + w / 2},${y + 6}" fill="#4c5b46" stroke="#364232" stroke-width="2"/>
     <polygon points="${x},${y - 20} ${x - w * 0.65},${y + 28} ${x + w * 0.65},${y + 28}" fill="#455340" stroke="#364232" stroke-width="2"/>`).join('');
  const fence = Array.from({ length: 18 }, (_, i) => {
    const x = 350 + i * 16;
    return `<path d="M${x} 130 V96 L${x + 2} 90 L${x + 4} 96 V130" fill="#32281c"/>`;
  }).join('') + `<rect x="348" y="102" width="276" height="4" fill="#32281c"/><rect x="348" y="114" width="276" height="4" fill="#32281c"/>`;
  const stones = [
    [42, 62, 32], [118, 78, 24], [198, 54, 36], [298, 84, 24],
    [640, 68, 30], [728, 50, 38], [820, 78, 26], [902, 62, 32],
  ].map(([x, y, w]) =>
    `<path d="M${x} 130 V${y + 14} a${w / 2} ${w / 2} 0 0 1 ${w} 0 V130 Z" fill="#93a487" stroke="#3e4b3a" stroke-width="3"/>
     <path d="M${x + w / 2} ${y + 14} v20 M${x + w / 2 - 7} ${y + 22} h14" stroke="#3e4b3a" stroke-width="2.8" stroke-linecap="round"/>`).join('');
  return `<svg viewBox="0 0 960 130" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 64 Q180 28 380 54 T760 44 T960 58 V130 H0 Z" fill="#5d6d56"/>
    ${pines}
    <path d="M0 78 Q240 48 480 68 T960 62 V130 H0 Z" fill="#66755f"/>
    <g transform="translate(154,32)">
      <polygon points="0,26 24,2 48,26" fill="#4f5a4a" stroke="#323b2f" stroke-width="2.5"/>
      <rect x="4" y="26" width="40" height="46" fill="#77826f" stroke="#323b2f" stroke-width="2.5"/>
      <path d="M18 72 V48 a6 6 0 0 1 12 0 V72 Z" fill="#2c2419"/>
    </g>
    ${fence}
    ${stones}
    <path d="M0 108 Q300 94 560 105 T960 100 V130 H0 Z" fill="#43503e"/>
  </svg>`;
}

// Route preview for a map card, drawn from the map's own polylines.
function mapPreviewSvg(map) {
  const p = map.palette || {};
  const bg = colorCss(p.wall, '#7d8f74');
  const path = colorCss(p.path, '#b08d5a');
  const edge = colorCss(p.pathEdge, '#6e5638');
  const accent = colorCss(p.accent, '#5f705c');
  const routes = Array.isArray(map.routes) ? map.routes : [];
  const lines = routes.map((route) => {
    if (!Array.isArray(route) || route.length < 2) return '';
    const pts = route.map(([x, y]) => `${(Number(x) / 10).toFixed(1)},${(Number(y) / 10).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${edge}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/>
            <polyline points="${pts}" fill="none" stroke="${path}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  const islands = (Array.isArray(map.islands) ? map.islands : []).map(([x, y, r]) =>
    `<circle cx="${Number(x) / 10}" cy="${Number(y) / 10}" r="${Math.max(4, Number(r) / 10)}" fill="${accent}" stroke="${edge}" stroke-width="2"/>`).join('');
  const first = routes[0]?.[0];
  const last = routes[0]?.[routes[0].length - 1];
  const dots = (first && last)
    ? `<circle cx="${first[0] / 10}" cy="${first[1] / 10}" r="5" fill="#b03a2e" stroke="#241a10" stroke-width="2"/>
       <circle cx="${last[0] / 10}" cy="${last[1] / 10}" r="5" fill="#4e7d3a" stroke="#241a10" stroke-width="2"/>`
    : '';
  return `<svg viewBox="0 0 192 108" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="192" height="108" fill="${bg}"/>${lines}${islands}${dots}</svg>`;
}
