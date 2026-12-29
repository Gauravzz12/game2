# Graveyard Defense — research notes

Reference research for an original Orc Problem-style skeleton horde defense.
Everything in `src/data/gameData.js` is an original implementation: no copied
assets, code, text, names or numbers from any game below. The references were
used for mechanics, structure and lessons only.

## 1. Sir, We Have an Orc Problem (Mumpitz Games, 2026) — primary reference

Sources:
- Steam store page: https://store.steampowered.com/app/4594150/Sir_We_Have_an_Orc_Problem/?snr=1_300_morelikev2__104_3
- Beginner's guide / tower roles: https://nichegameguides.com/games/orc-problem/guide/
- Best turrets & upgrade order: https://www.slashskill.com/sir-we-have-an-orc-problem-best-turrets-upgrade-order-and-tips-to-beat-the-horde/
- Sweep arcs & kill zones: https://gamaloplay.com/sir-we-have-an-orc-problem/
- Review (criticisms): https://game-atlas.de/en/reviews/sir-we-have-an-orc-problem/
- Review (scale/readability): https://bestof.games/en/reviews/sir-we-have-an-orc-problem

Findings:
- **Core loop**: short incremental TD. Place turrets, set each turret's firing
  arc, press start, watch a fluid horde pour along set paths, spend what you
  earned — win or lose — on a large persistent upgrade tree, then retry stronger.
  Losing is farming; failure is progress, not a dead end.
- **Sweep arcs, not lock-on**: turrets strafe fire back and forth across an arc.
  Geometry beats raw damage: a turret whose arc lies along a long lane earns its
  slot, the same turret facing a wall wastes nearly every shot. Re-aiming placed
  turrets is a core, easy-to-miss control. Clustering everything at the base is
  the classic beginner mistake.
- **Turrets are jobs, not DPS totals**: machine gun = cleanup, cannon = piercing
  lane-cutter, mortar = knockback/area at chokes, flamethrower = burn + damage
  amp placed *before* the kill zone, tesla = 360° chaining cleanup behind the
  line, laser = infinite pierce for long sightlines, grenade = slow support.
  Community framing: Power / Support / Cleanup archetypes.
- **Active abilities** are a separate timing layer (missile, strafe, orbital
  laser, cryo, nuke). Firing everything in the first minute is the beginner
  mistake; they exist to correct one collapsing lane.
- **Meta progression**: crystals from every run buy turret unlocks first (new
  towers beat stat nodes early), then stat bumps and perks. ~12 maps in
  world.stage numbering, 4–6 hour campaign, difficulty wall around map 3.2
  that assumes grinding/unlocking lasers.
- **Reviews**: Very Positive (~86–89%). Praised: horde scale (tens of thousands
  of units), readable minimalist presentation under chaos, performance.
  Criticised: upgrade tree is huge but mostly "+1 damage" nodes with little
  choice weight; difficulty grows by raw numbers instead of new problems; no
  endless mode/endgame; spartan UI; bloom/flashing visibility issues.

Design decisions taken:
- Sweep-arc aiming with per-weapon `arc`/`sweep` (contract), placement only in
  build phase, abilities during the wave. Arc width is a real stat: narrow
  high-power lanes (rail 35°, beam 45°) vs 360° cleanup (tesla, nova, holy).
- 12 turrets mapped to Power/Support/Cleanup jobs with counters (below), and
  unlock order teaches roles gradually: stream/shell/frost starters, then
  cone/mortar, acid/beam, shredder, holy by campaign progress; tesla/rail/nova
  as meta purchases (unlocks first, per the reference's own lesson).
- Meta currency pays out win or lose (engine/save concern); meta tree kept
  compact (12 nodes) with chunky effects (+6% damage, +25 start coins, new
  turrets) instead of hundreds of +1 nodes — directly answering the main
  review criticism.
- Difficulty grows by *new problems*, not only numbers: armored, shield,
  bomber, necro, ghost and boss enemies each demand a different answer, and
  each of the 5 maps adds a unique mechanic (pit traps, floodgate surge,
  stunning bell, moonlight pools, grave portals + collapsing bridge).
- Endless mode included from the start (the reference's missing endgame):
  count caps at 2,400/wave for phone performance, HP multiplier and boss count
  keep compounding.
- Flat muted earthy palette, no neon/bloom/gradients: readability under a
  1,000+ skeleton horde on a phone screen.

## 2. Kingdom Rush — counters and readable roles

Sources:
- Tower guide: https://kingdomrush.org/guides/towers
- Overview: https://www.retroplayonline.com/game/kingdom-rush/

Findings: only four tower families, one per job (cheap single-target, blockers
that buy time, magic that ignores armor, slow area artillery), and every enemy
is designed so at least one tower answers it cleanly. Armor reduces physical
damage; area damage is worth several times single-target only when it catches
a group. Two cooldown spells (burst + emergency plug) sit on top. Stars from
cleared stages feed a global upgrade tree; lives left decide star rating.

Decisions taken: flat `armor` on enemies blunts fast small hits (ballista,
tesla) and is answered by big hits (cannon, rail), burn/acid DoT and holy;
shield enemies block frontal fire and want crossfire/nova/bell; ghosts phase
through physical shots and want zap/beam/frost/holy. Frost/acid/bell are the
"time-buying" support layer in place of blocker units. Four active abilities
with distinct jobs (missile = plug, freeze = time, nova = surround clear,
meteor = dense-clump delete).

## 3. They Are Billions — horde pressure and chokepoints

Sources:
- Review: https://www.playstationlifestyle.net/review/789257-they-are-billions-review-mosh-pit
- Review: https://ninjutsugaming.com/en/reviews/they-are-billions/

Findings: tens of thousands of infected flow like fluid toward the centre;
timed waves arrive with a warning and a direction; one breach can cascade;
the game is won/lost at chokepoints and weakest-side defence. Enemy catalogue
is small but each type changes the problem (walkers, fast runners, tanky
chubbies, wall-jumping harpies, rare giants).

Decisions taken: routes are the pressure system — S-curves, merging tunnels,
a full loop, crossing roads and three converging roads each create different
weakest sides; boss ("giant") waves are telegraphed milestones (campaign
waves 5 and 10, every 5 in endless). Small enemy roster (11) with distinct
behaviours over a large roster of stat variants. No infection cascade — too
punishing for short phone runs; leaks cost gate health by enemy `damage`.

## 4. Vampire Survivors — meta progression that respects failure

Sources:
- Progression systems: https://teemo.dev/game-design/vampire-survivors/systems/progression-systems/
- Retention systems: https://teemo.dev/game-design/vampire-survivors/systems/retention-and-engagement-systems/

Findings: two clocks — in-run growth resets, between-run gold/unlocks persist,
so even a failed run banks permanent progress. PowerUp ranks cost more each
time; unlocks (characters, weapons, stages) are long-term goals layered over
stat ranks; sessions are short and starting a run is cheap.

Decisions taken: meta upgrades use `baseCost` × `growth^level` pricing;
weapon unlocks are the headline purchases, stat ranks compound underneath;
campaign maps unlock in a chain and endless is the long-term sink. In-run
economy (coins from kills) fully resets each map, meta persists.

## 5. Bloons TD 6 — placement geometry and economy pacing

Sources:
- Targeting priorities: https://bloons.fandom.com/wiki/Targeting_Priority
- Walkthrough/economy: https://www.iosgames.net/bloons-td-6-1584423325/pages/walkthrough.html

Findings: a tower covering a bend/loop (two stretches of track) out-performs a
stronger tower on a straight; immunities force composition, not just spending;
early rounds fund roughly one meaningful purchase at a time, and greedy farming
loses to the first big threat.

Decisions taken: islands are placed at bends/loops/crossings where one turret
covers two stretches of road (validated: every island 95–340px from a route);
economy is tuned so wave 1 (~300 skeletons, 75 coins of rewards) funds 2–4
cheap turrets, growing to ~680 coins by wave 10 — upgrades vs new turrets is a
real choice every wave, and the wave-5 boss punishes pure greed.

## Balance summary (from `src/data/gameData.js`, validated by script)

- Wave 1, map 1: 300 skeletons over ~40s, 3,600 total HP; 175 start coins =
  7 ballistas (25c). Kill rewards fund ~3 ballistas after wave 1.
- Campaign wave 10: 1,141–1,506 enemies by map, hpMul 3.16–6.45, 2 bosses,
  ~680–860 coins of rewards. Spawn interval tightens 0.132s → ~0.05s.
- Enemy speeds 55–142 px/s on a 1920-wide world; turret range 250–420.
- Turret levels 1–5: damage ×1.45/level, rate ×1.12, range ×1.06; upgrade
  cost = 0.9 × base × 1.55^(level-1) (ballista 23/35/54/84).
- Endless: count caps at 2,400, hpMul compounds ×1.17/wave past 10, bosses
  every 5 waves in growing numbers.
