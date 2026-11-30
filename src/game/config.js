// Humans vs Aliens — central game config
// All balance, rosters and progression live here. No magic numbers in components.

export const GAME = {
  name: 'Humans vs Aliens',
  codename: 'NO TERRA',
  version: '0.1.0',
  appId: 'com.humansvsaliens.game',
  orientation: 'landscape',
  fieldCap: 6,          // max fighters deployed at once
  spinsPerWave: 4,
  startGold: 450,
  startGems: 0,
}

export const RARITIES = [
  { id: 'common',    label: 'Common',    color: '#9ca3af', weight: 68,   statMult: 1.0 },
  { id: 'uncommon',  label: 'Uncommon',  color: '#4ade80', weight: 18,   statMult: 1.35 },
  { id: 'rare',      label: 'Rare',      color: '#38bdf8', weight: 8.5,  statMult: 1.8 },
  { id: 'epic',      label: 'Epic',      color: '#c084fc', weight: 3.5,  statMult: 2.5 },
  { id: 'legendary', label: 'Legendary', color: '#fbbf24', weight: 1.7,  statMult: 3.6 },
  { id: 'unique',    label: 'Unique',    color: '#fb7185', weight: 0.3,  statMult: 5.2 },
]

// 35 human fighters — trait is what the Rift Spin rolls on
export const FIGHTERS = [
  // Common
  { id: 'teenager', name: 'Teenager', trait: 'brawler', rarityFloor: 'common', hp: 90, atk: 12, desc: 'Throws hands, no plan.' },
  { id: 'drunkard', name: 'Drunkard', trait: 'brawler', rarityFloor: 'common', hp: 110, atk: 10, desc: 'Unpredictable. Mostly falls forward.' },
  { id: 'grandma', name: 'Grandma', trait: 'support', rarityFloor: 'common', hp: 70, atk: 9, desc: 'Handbag crits are real.' },
  { id: 'delivery', name: 'Delivery Guy', trait: 'runner', rarityFloor: 'common', hp: 85, atk: 11, desc: 'Fast feet, faster scooter.' },
  { id: 'guard', name: 'Security Guard', trait: 'tank', rarityFloor: 'common', hp: 140, atk: 8, desc: 'Holds the line. Literally.' },
  { id: 'plumber', name: 'Plumber', trait: 'brawler', rarityFloor: 'common', hp: 100, atk: 13, desc: 'Wrench solves most problems.' },
  { id: 'farmer', name: 'Farmer', trait: 'brawler', rarityFloor: 'common', hp: 105, atk: 12, desc: 'Pitchfork diplomacy.' },
  { id: 'punk', name: 'Street Punk', trait: 'runner', rarityFloor: 'common', hp: 80, atk: 14, desc: 'Chain, attitude, zero fear.' },
  // Uncommon
  { id: 'office', name: 'Office Worker', trait: 'gunner', rarityFloor: 'uncommon', hp: 95, atk: 15, desc: 'Stapler at range.' },
  { id: 'trainer', name: 'Gym Trainer', trait: 'brawler', rarityFloor: 'uncommon', hp: 150, atk: 16, desc: 'Protein-powered.' },
  { id: 'firefighter', name: 'Firefighter', trait: 'tank', rarityFloor: 'uncommon', hp: 160, atk: 14, desc: 'Axe + hose combo.' },
  { id: 'nurse', name: 'Nurse', trait: 'support', rarityFloor: 'uncommon', hp: 90, atk: 10, desc: 'Heals the squad.' },
  { id: 'police', name: 'Police Officer', trait: 'gunner', rarityFloor: 'uncommon', hp: 120, atk: 17, desc: 'Stop means stop.' },
  { id: 'chef', name: 'Chef', trait: 'brawler', rarityFloor: 'uncommon', hp: 110, atk: 18, desc: 'Knife skills transfer.' },
  { id: 'builder', name: 'Construction Worker', trait: 'tank', rarityFloor: 'uncommon', hp: 170, atk: 15, desc: 'Built different. Literally builds.' },
  { id: 'boxer', name: 'Boxer Trainee', trait: 'brawler', rarityFloor: 'uncommon', hp: 130, atk: 19, desc: 'Hands rated E for everyone.' },
  // Rare
  { id: 'bodybuilder', name: 'Bodybuilder', trait: 'tank', rarityFloor: 'rare', hp: 220, atk: 22, desc: 'The wall is a person.' },
  { id: 'swat', name: 'SWAT Trooper', trait: 'gunner', rarityFloor: 'rare', hp: 160, atk: 26, desc: 'Breach and clear.' },
  { id: 'sniper', name: 'Sniper Girl', trait: 'gunner', rarityFloor: 'rare', hp: 110, atk: 34, desc: 'One shot from downtown.' },
  { id: 'medic', name: 'Combat Medic', trait: 'support', rarityFloor: 'rare', hp: 130, atk: 16, desc: 'Fights and fixes.' },
  { id: 'marine', name: 'Ex-Marine', trait: 'gunner', rarityFloor: 'rare', hp: 180, atk: 28, desc: 'Seen worse. Won anyway.' },
  { id: 'mma', name: 'MMA Fighter', trait: 'brawler', rarityFloor: 'rare', hp: 175, atk: 30, desc: 'Ground, pound, repeat.' },
  { id: 'engineer', name: 'Robot Engineer', trait: 'support', rarityFloor: 'rare', hp: 120, atk: 20, desc: 'Deploys a turret buddy.' },
  { id: 'pyro', name: 'Pyro Specialist', trait: 'gunner', rarityFloor: 'rare', hp: 140, atk: 29, desc: 'Everything is flammable.' },
  // Epic
  { id: 'samurai', name: 'Cyber Samurai', trait: 'brawler', rarityFloor: 'epic', hp: 210, atk: 42, desc: 'Blade at lightspeed.' },
  { id: 'mech', name: 'Mech Pilot', trait: 'tank', rarityFloor: 'epic', hp: 340, atk: 38, desc: 'Human, but bigger.' },
  { id: 'soldier', name: 'Super Soldier', trait: 'gunner', rarityFloor: 'epic', hp: 260, atk: 44, desc: 'Serum well spent.' },
  { id: 'hunter', name: 'Alien Hunter', trait: 'gunner', rarityFloor: 'epic', hp: 200, atk: 48, desc: 'This is personal.' },
  // Legendary
  { id: 'champion', name: 'The Champion', trait: 'brawler', rarityFloor: 'legendary', hp: 320, atk: 58, desc: 'Never lost. Not starting now.' },
  { id: 'aegis', name: 'War Goddess Aegis', trait: 'tank', rarityFloor: 'legendary', hp: 420, atk: 52, desc: 'Shield of humanity.' },
  { id: 'timecop', name: 'Time Cop', trait: 'gunner', rarityFloor: 'legendary', hp: 280, atk: 62, desc: 'Already won this fight tomorrow.' },
  { id: 'titan', name: 'Titan in a Suit', trait: 'tank', rarityFloor: 'legendary', hp: 480, atk: 55, desc: 'Boardroom to battlefield.' },
  // Unique
  { id: 'noterra', name: 'NO TERRA — The Last Human', trait: 'brawler', rarityFloor: 'unique', hp: 400, atk: 85, desc: 'Jackpot only. Earth ends with him standing.' },
  { id: 'riftchild', name: 'Rift Child', trait: 'support', rarityFloor: 'unique', hp: 300, atk: 70, desc: 'Half here, half in the rift.' },
  { id: 'bartender', name: 'The Bartender Who Never Misses', trait: 'gunner', rarityFloor: 'unique', hp: 310, atk: 88, desc: 'Every bottle lands.' },
]

// 25 alien types
export const ALIENS = [
  { id: 'grey', name: 'Grey Scout', hp: 60, atk: 8, speed: 'fast' },
  { id: 'crawler', name: 'Crawler', hp: 45, atk: 10, speed: 'fast' },
  { id: 'spitter', name: 'Spitter', hp: 70, atk: 12, speed: 'slow', ranged: true },
  { id: 'drone', name: 'Stinger Drone', hp: 40, atk: 11, speed: 'fast', flying: true },
  { id: 'brute', name: 'Brute', hp: 180, atk: 16, speed: 'slow' },
  { id: 'leech', name: 'Mind Leech', hp: 55, atk: 9, speed: 'med' },
  { id: 'charger', name: 'Charger', hp: 90, atk: 18, speed: 'fast' },
  { id: 'bomber', name: 'Bomber', hp: 65, atk: 26, speed: 'med', explodes: true },
  { id: 'shieldbearer', name: 'Shield Bearer', hp: 160, atk: 10, speed: 'slow', shielded: true },
  { id: 'wraith', name: 'Void Wraith', hp: 80, atk: 20, speed: 'med', phases: true },
  { id: 'trooper', name: 'Plasma Trooper', hp: 110, atk: 18, speed: 'med', ranged: true },
  { id: 'hulk', name: 'Acid Hulk', hp: 260, atk: 22, speed: 'slow' },
  { id: 'stalker', name: 'Stalker', hp: 75, atk: 22, speed: 'fast' },
  { id: 'spawner', name: 'Spawner', hp: 140, atk: 6, speed: 'slow', spawns: true },
  { id: 'orbiter', name: 'Orbiter', hp: 95, atk: 15, speed: 'med', flying: true },
  { id: 'ravager', name: 'Ravager', hp: 150, atk: 24, speed: 'med' },
  { id: 'cryo', name: 'Cryo Lurker', hp: 100, atk: 14, speed: 'med', slows: true },
  { id: 'volt', name: 'Volt Serpent', hp: 85, atk: 21, speed: 'fast', chain: true },
  { id: 'titanling', name: 'Titanling', hp: 300, atk: 26, speed: 'slow' },
  { id: 'mimic', name: 'Mimic', hp: 120, atk: 19, speed: 'med' },
  { id: 'broodlord', name: 'Broodlord', hp: 900, atk: 30, speed: 'slow', boss: true, sector: 1 },
  { id: 'hivetyrant', name: 'Hive Tyrant', hp: 1600, atk: 38, speed: 'slow', boss: true, sector: 2 },
  { id: 'overmind', name: 'Overmind Avatar', hp: 2800, atk: 48, speed: 'slow', boss: true, sector: 3 },
  { id: 'eye', name: 'Alien Eye', hp: 30, atk: 0, speed: 'fast', special: 'contamination' },
  { id: 'defector', name: 'Rift Defector', hp: 130, atk: 20, speed: 'med', special: 'joins-player-on-invasion-spin' },
]

export const SECTORS = [
  { id: 1, name: 'Sector 1 — First Contact', waves: 10, boss: 'broodlord', theme: 'city-ruins' },
  { id: 2, name: 'Sector 2 — Hive Grounds', waves: 10, boss: 'hivetyrant', theme: 'hive' },
  { id: 3, name: 'Sector 3 — No Terra', waves: 10, boss: 'overmind', theme: 'void' },
]

export const MECHANICS = {
  riftSpin: '3x3 grid, 8 paylines. A full trait line summons that class with a separately rolled rarity.',
  riftTouched: '2x same trait + 1 Alien Eye on a line = Rift-Touched hybrid (+30% stats).',
  contamination: 'Alien Eyes fill Contamination. At 100% a forced Invasion Spin summons a defector alien to your side.',
  signalHold: 'Lock a column before spinning (+25g). Locked columns keep their symbols.',
  signalBoost: 'Free nudge — reroll one column once per wave.',
  absorb: 'Tap-tap two same fighters to Absorb: +1 level, +35% stats, passive imprint. Evolution choice at Lv3 and Lv5.',
  jackpot: 'All 9 cells same trait = guaranteed Unique.',
}
