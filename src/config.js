// Horde Defense — all balance/data lives here (repo rule).
export const W = 480, H = 800;
export const CELL = 30, COLS = 16, ROWS = 24, GY = 40;

export const LANDSCAPES = [
  { name: "Green Meadows", emoji: "🌳", ground: "#63913f", alt: "#6a9a46", patch: "#57853a", dirt: "#8a6b42", decor: "#4c7434", obstacle: "tree", accent: "#ffd23e" },
  { name: "Scorched Desert", emoji: "🏜️", ground: "#c8a45e", alt: "#d0ae6a", patch: "#bb9752", dirt: "#a8843f", decor: "#b08d4a", obstacle: "rock", accent: "#e07b39" },
  { name: "Frozen Fields", emoji: "❄️", ground: "#b4c8d6", alt: "#bfd2df", patch: "#a6bccf", dirt: "#8fa6ba", decor: "#9db6c9", obstacle: "pine", accent: "#7fb8d8" },
  { name: "Swamp Crossing", emoji: "🌊", ground: "#52734a", alt: "#597c50", patch: "#496843", dirt: "#6e5a38", decor: "#3f5c3e", obstacle: "water", accent: "#a8c256" },
];

// foot = footprint in cells. unlock = wave it becomes available (1 = start).
export const TOOLS = {
  archer:    { icon: "🏹", name: "Archer",    cost: 50,  range: 140, dmg: 4,  rate: 3,    foot: 2, unlock: 1, desc: "Fast arrows, reliable." },
  cannon:    { icon: "💣", name: "Cannon",    cost: 90,  range: 152, dmg: 16, rate: 0.65, foot: 2, unlock: 1, splash: 58, desc: "Splash damage vs crowds." },
  frost:     { icon: "❄️", name: "Frost",     cost: 70,  range: 118, dmg: 2,  rate: 1,    foot: 2, unlock: 1, slow: 0.45, desc: "Slows everything nearby." },
  barricade: { icon: "🪵", name: "Barricade", cost: 20,  foot: 1, unlock: 1, desc: "Blocks the horde. Maze them!" },
  ballista:  { icon: "🎯", name: "Ballista",  cost: 110, range: 215, dmg: 26, rate: 0.8,  foot: 2, unlock: 3, pierce: 3, desc: "Huge bolt pierces a line." },
  oil:       { icon: "🛢️", name: "Oil Slick", cost: 40,  foot: 2, unlock: 4, slow: 0.35, desc: "Horde crawls through oil." },
  lightning: { icon: "⚡", name: "Lightning", cost: 120, range: 132, dmg: 8,  rate: 1.2,  foot: 2, unlock: 5, chain: 5, desc: "Zaps chain between orcs." },
  mage:      { icon: "🔥", name: "Fire Mage", cost: 150, range: 146, dmg: 12, rate: 0.9,  foot: 2, unlock: 6, splash: 46, burn: 6, desc: "Fireballs that keep burning." },
  catapult:  { icon: "🪨", name: "Catapult",  cost: 140, range: 190, dmg: 38, rate: 0.32, foot: 2, unlock: 7, splash: 80, desc: "Massive rock, massive boom." },
  mine:      { icon: "⛏️", name: "Gold Mine", cost: 100, foot: 2, unlock: 8, income: 45, desc: "+45 gold every wave." },
};
export const TOOL_ORDER = ["archer", "cannon", "frost", "barricade", "ballista", "oil", "lightning", "mage", "catapult", "mine"];

export const TYPES = {
  goblin:    { hp: 7,    speed: 64, r: 10, leak: 1,  gold: 1,   size: 29 },
  grunt:     { hp: 16,   speed: 45, r: 12, leak: 1,  gold: 1,   size: 35 },
  bomber:    { hp: 12,   speed: 74, r: 11, leak: 4,  gold: 2,   size: 33 },
  shield:    { hp: 55,   speed: 37, r: 13, leak: 3,  gold: 4,   size: 39, armor: 0.55 },
  orcarcher: { hp: 18,   speed: 50, r: 11, leak: 2,  gold: 3,   size: 35 },
  shaman:    { hp: 30,   speed: 41, r: 12, leak: 2,  gold: 7,   size: 37 },
  warg:      { hp: 26,   speed: 98, r: 13, leak: 3,  gold: 5,   size: 43 },
  ogre:      { hp: 210,  speed: 28, r: 18, leak: 9,  gold: 16,  size: 58 },
  chief:     { hp: 1400, speed: 22, r: 26, leak: 25, gold: 160, size: 82 },
};
export const UNLOCK = { goblin: 1, grunt: 1, bomber: 2, shield: 3, orcarcher: 3, shaman: 4, warg: 5, ogre: 6 };
export const WEIGHT = { goblin: 38, grunt: 34, bomber: 9, shield: 7, orcarcher: 8, shaman: 3, warg: 6, ogre: 2.5 };

export const ECON = {
  startGold: 260, startLives: 50,
  waveBonusBase: 40, waveBonusPerWave: 12,
  sellRefund: 0.7, maxMines: 3,
  upgradeCostMult: 0.9, // × base cost × current level
  upgradeDmgMult: 1.7, upgradeRangeAdd: 9, maxLevel: 4,
};
export const waveCount = (wave) => Math.min(540, 70 + wave * 55);
export const waveHpScale = (wave) => 1 + (wave - 1) * 0.28 + Math.pow(wave, 1.45) * 0.008;
export const spawnInterval = (wave) => Math.max(0.038, 0.16 - wave * 0.01);
