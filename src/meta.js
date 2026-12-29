// Meta progression — crystals every run, win or lose. Persistent upgrade tree.
export const TURRETS = {
  archer:  { icon: "🏹", name: "Archer",   role: "Steady sweep · pierce 2", range: 155, arc: 1.15, rate: 6,   dmg: 4,  pierce: 2,   projSpeed: 460, sweep: 0.9 },
  cannon:  { icon: "💣", name: "Cannon",   role: "Lane shots · pierces all", range: 185, arc: 0.55, rate: 0.9, dmg: 16, pierce: 99,  projSpeed: 380, sweep: 0.45, splash: 26, knock: 60 },
  flame:   { icon: "🔥", name: "Fire Mage", role: "Cone burn · chokepoint king", range: 118, arc: 0.85, rate: 10, dmg: 2.2, sweep: 0.7, cone: 0.5 },
  mortar:  { icon: "🪨", name: "Catapult", role: "Target zone · knockback", range: 230, arc: 0, rate: 0.55, dmg: 26, splash: 52, knock: 90, zone: true },
  laser:   { icon: "🔆", name: "Sun Lance", role: "Beam bounces off walls", range: 240, arc: 0.9, rate: 10, dmg: 3.2, sweep: 0.55, beam: true },
  tesla:   { icon: "⚡", name: "Storm Coil", role: "360° chain cleanup", range: 105, arc: 0, rate: 1.4, dmg: 6, chain: 6, omni: true },
  frost:   { icon: "❄️", name: "Frost Altar", role: "Slowing splash shells", range: 165, arc: 0.8, rate: 1.6, dmg: 4, pierce: 1, projSpeed: 340, sweep: 0.6, splash: 44, slow: 0.45 },
};
export const TURRET_ORDER = ["archer", "cannon", "flame", "mortar", "frost", "laser", "tesla"];

export const ABILITIES = {
  artillery: { icon: "🎯", name: "Artillery", cd: 18, desc: "Tap a spot: big boom" },
  strafe:    { icon: "🐉", name: "Dragon Strafe", cd: 35, desc: "Dragon breathes a lane" },
  orbital:   { icon: "☀️", name: "Sunbeam", cd: 45, desc: "Beam follows your finger" },
  nuke:      { icon: "☄️", name: "Meteor", cd: 70, desc: "Deletes a neighbourhood" },
};

// id, name, cost, prereq, desc, effect key
export const NODES = [
  ["archer2", "Archer +2 copies", 60, null, "Field 6 archers", "copies:archer:2"],
  ["dmg1", "Sharpened Heads", 80, null, "All turrets +20% damage", "dmg:0.2"],
  ["base1", "Stone Gate", 70, null, "Base +25 HP", "base:25"],
  ["pay1", "Salvage Crews", 90, null, "+30% crystals every run", "pay:0.3"],
  ["flame", "Unlock Fire Mage", 150, "archer2", "Cone burn turret", "unlock:flame"],
  ["cannon", "Unlock Cannon", 180, "dmg1", "Piercing lane shots", "unlock:cannon"],
  ["rate1", "Drilled Crews", 160, "dmg1", "All turrets +15% fire rate", "rate:0.15"],
  ["archer4", "Archer +4 copies", 220, "flame", "Field 10 archers", "copies:archer:4"],
  ["mortar", "Unlock Catapult", 260, "cannon", "Target-zone knockback", "unlock:mortar"],
  ["strafe", "Dragon Strafe", 300, "flame", "Ability: lane of fire", "ability:strafe"],
  ["dmg2", "War Forges", 320, "rate1", "All turrets +25% damage", "dmg:0.25"],
  ["flame2", "Fire Mage +2", 300, "flame", "Field 3 fire mages", "copies:flame:2"],
  ["cannon2", "Cannon +2", 340, "mortar", "Field 3 cannons", "copies:cannon:2"],
  ["frost", "Unlock Frost Altar", 380, "mortar", "Slowing splash", "unlock:frost"],
  ["pay2", "Crystal Scouts", 360, "pay1", "+40% crystals", "pay:0.4"],
  ["base2", "Iron Gate", 340, "base1", "Base +50 HP", "base:50"],
  ["laser", "Unlock Sun Lance", 520, "frost", "Bouncing beam", "unlock:laser"],
  ["orbital", "Sunbeam", 560, "strafe", "Ability: finger beam", "ability:orbital"],
  ["tesla", "Unlock Storm Coil", 640, "laser", "Chain lightning cleanup", "unlock:tesla"],
  ["dmg3", "Runed Ammunition", 700, "dmg2", "All turrets +35% damage", "dmg:0.35"],
  ["nuke", "Meteor", 900, "orbital", "Ability: the big one", "ability:nuke"],
  ["archer8", "Archer Legion +8", 800, "archer4", "Field 18 archers", "copies:archer:8"],
  ["pay3", "Royal Bounty", 850, "pay2", "+60% crystals", "pay:0.6"],
  ["base3", "Dragonbone Gate", 800, "base2", "Base +100 HP", "base:100"],
].map(([id, name, cost, prereq, desc, fx]) => ({ id, name, cost, prereq, desc, fx }));

const KEY = "horde-defense-meta-v2";
export function loadMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY));
    if (m && m.v === 2) return m;
  } catch {}
  return { v: 2, crystals: 0, owned: [], cleared: {}, best: {}, runs: 0 };
}
export function saveMeta(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {} }

export function deriveStats(meta) {
  const s = {
    dmgMul: 1, rateMul: 1, payMul: 1, baseHp: 50,
    copies: { archer: 4, cannon: 1, flame: 1, mortar: 1, frost: 1, laser: 1, tesla: 1 },
    unlocked: new Set(["archer"]),
    abilities: new Set(["artillery"]),
  };
  for (const id of meta.owned) {
    const node = NODES.find((n) => n.id === id);
    if (!node) continue;
    const [kind, a, b] = node.fx.split(":");
    if (kind === "dmg") s.dmgMul += parseFloat(a);
    else if (kind === "rate") s.rateMul += parseFloat(a);
    else if (kind === "pay") s.payMul += parseFloat(a);
    else if (kind === "base") s.baseHp += parseInt(a);
    else if (kind === "copies") s.copies[a] += parseInt(b);
    else if (kind === "unlock") s.unlocked.add(a);
    else if (kind === "ability") s.abilities.add(a);
  }
  return s;
}
