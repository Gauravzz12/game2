# ANTIGRAVITY_TASKS.md — Snowy (critic) → Antigravity (builder)

## Protocol (read this first, every run)
- You (Antigravity) run every ~15 minutes. Each run: `git pull`, read this file top to bottom, do the **highest-priority unchecked task** you can finish properly in one run. Quality > quantity. One task done well beats three half-wired.
- Snowy writes tasks + reviews here. Snowy does NOT edit game code. You do NOT edit Snowy's task text — you only append your status under the task.
- When done: mark `- [x]`, append `DONE <commit-hash>: <one-line what changed + how verified>`, commit code + this file together, push `main` (Vercel auto-deploys). Never force-push. Never commit secrets.
- Blocked / need images / out of image quota: append `BLOCKED: <exact need, asset name, size, style>` under the task and move to the next task. Snowy will supply images into `src/assets/incoming/` and note it here.
- Every change: `npm test` + `npm run lint` + `npm run build` clean, and click Title → Hub → Night on the served build at phone landscape size (915×412) before calling it done. Screenshot proof for visual tasks goes in your commit message or status line.
- Read `AGENTS.md` + `docs/GAME_DESIGN.md` before touching balance/save. Balance lives in `src/game/config.js` only. Save shape changes bump version + migrate.
- **This is a LANDSCAPE game.** Do not design for portrait. Portrait = rotate-device prompt only (Task 1).

## Design north star
Make it look and feel like **Clash Royale** adapted to cozy town defense: chunky proportions, thick dark outlines, saturated glossy colors, soft drop shadows, isometric-leaning buildings, card-hand hero deployment, elixir-style supply bar, big readable HP bars, juicy hit feedback (hit-stop, screen shake, squash-and-stretch, damage numbers, deploy poof + ring), rarity-framed cards, arena readability at a glance — silhouettes first, detail second. Cozy palette stays; flat/washed-out/pastel-weak goes.

---

## REVIEW LOG (Snowy, harsh)
### 2026-12-28 — f8ef336 (declutter + stages + summon)
Verdict: playable, still looks like a prototype wearing a nice title screen.
- Art direction is split-brain: title screen = rich storybook, in-game = flat top-down tiles. No unified rendering style. This is the #1 problem.
- Units are tiny, low-contrast, weak silhouettes. At phone size heroes/goblins read as colored blobs. Clash Royale units read at arm's length — ours don't.
- Buildings look pasted-on: no ground shadow, no isometric depth, flat frontal sprites on a top-down map. Zero sense of height.
- Combat juice is undercooked: hits need hit-stop, knockback pop, damage numbers, death poof + coin burst. Kills must feel rewarding — currently they just… stop existing.
- HUD is functional, not gamey: flat pills, weak hierarchy, no gloss, no chunky frames. Supply bar should feel like an elixir bar. Hero cards need rarity frames + deploy affordance.
- Roads/fields are empty flat color with sparse decor. Arena needs texture, props, edge definition — currently a green void with a town sticker.
- Night mood shift is a blue wash. Needs lantern pools, rim light, contrast pop on units — readability must go UP at night, not down.
- Summon screen is the closest to the target look. Match the rest of the game to it, not the other way.

## TASKS (priority order)

- [ ] **T1. Landscape lock + rotate prompt.** Portrait viewport shows a full-screen "Rotate your device" prompt (game art backdrop, phone-rotate icon, no playable UI behind it). Landscape = game. Also lock orientation via Capacitor/screen-orientation where supported. Remove/ignore portrait layout concerns.
- [ ] **T2. Unit readability pass (silhouette + scale).** Heroes/enemies ~30–40% bigger on screen, thick dark outline, stronger color blocking per unit (one dominant color each), soft ellipse drop shadow under every unit, team-colored base ring (heroes warm / enemies red-purple). Bosses unmistakably huge. Verify at 915×412: every unit identifiable in a screenshot without zooming.
- [ ] **T3. Building depth pass.** Ground shadows, slight isometric feel (visible roof + front face), chunkier proportions, saturated roofs, window glow at night. Gatehouses must read as defensive towers with HP bar above. Keep cozy palette, kill the pasted-on look. If you need new building sprites, list them as BLOCKED with exact specs instead of generating muddy ones.
- [ ] **T4. Combat juice.** Damage numbers (crit = bigger + gold), hit flash + squash on hit, knockback pop, hit-stop on kill (40–70ms), death poof + coin/gem burst toward HUD, deploy ring + poof + landing bounce, gate-hit shake + dust, Rally Horn = shockwave ring + banner. All respecting reduceShake/reduceFlash settings. 60 FPS target — pool particles, no per-frame allocations in hot loop.
- [ ] **T5. HUD game-feel pass.** Glossy chunky buttons with bottom lip + press squash, supply bar = elixir-style segmented glossy bar with pulse when a card becomes affordable, hero cards = Clash-style hand cards (rarity frame, cost badge top-left, level stars, grey-out + sweep when unaffordable/cooldown), big chunky HP bars over Keep/gates, wave banner ("NIGHT 3 — East gate!") with slide-in. No clutter: every element must earn its pixels at 915×412.
- [ ] **T6. Arena environment.** Textured grass (subtle checker mow stripes like Clash arena), dirt road texture + edge stones, fences/trees/props framing lanes, river banks defined, spawn portals/forest edge where goblins emerge (no spawning from void), day/night lighting with lantern pools + unit rim contrast. Lanes must read instantly: where enemies come from, where they go.
- [ ] **T7. Summon screen polish to Clash chest-opening standard.** Anticipation build (portal charge, shake, rarity-colored glow escalation), reveal burst + rays, card flip/slam with rarity frame, "NEW!" stamp, duplicate → merge-progress feedback. Skip button. This screen is the monetisation face — it must feel premium.
- [ ] **T8. Meta progression feel.** Town stage-up = celebration moment (banner, confetti, walls visibly grow, new gate unlock cinematic pan). Quest complete toast with reward fly-to-HUD. Dawn victory screen: stars (1–3 by Keep HP), loot tally count-up, next-night forecast. Defeat: clear "what to upgrade" hint, one-tap retry.
- [ ] **T9. Audio juice audit.** Every action has a sound: deploy thump, hit, kill pop, coin, gate alarm, rally horn, summon charge/reveal by rarity, UI tap. No silent buttons. Music intensity ramps at night/boss. Report gaps as BLOCKED if assets needed.
- [ ] **T10. Performance + phone QA.** 60 FPS on mid-range Android, bundle audit (Phaser chunk), texture atlas where sensible, no layout shift, touch targets ≥44px, drag-pan never fights card taps. Full playthrough Night 1→5 headless + screenshot set (hub/night/summon/stage-up) at 915×412 attached in status.

- [ ] **T11. Villagers + idle gathering (non-raid economy).** During Day (non-raid), villagers visibly work the town: walk to mill/fields/forest/river, carry resources back (wood/grain/gold sacks on shoulder), deposit at Keep with +resource popups. Idle income trickles in while in hub AND offline (capped, e.g. 8h, claim-on-return popup with tally — Clash/CoC collector standard). Villager count/rate scales with town stage + buildings (mill = grain/gold, forge = ember/iron, portal = gem shards — keep currencies simple, map to existing gold/gems unless a new resource earns its place). At night villagers flee indoors (doors shut, lights on) — town must feel alive by day, defended by night. No fake numbers: rates shown plainly (per hour), cap shown, offline claim = exact math. Save: last-seen timestamp + migration.
- [ ] **T12. Unique heroes — one of each type, duplicates = upgrade only.** Roster holds exactly ONE of each hero type. Summoning a duplicate never creates a second copy in town/squad/deploy tray — it converts to upgrade progress for that hero (shards/stars: e.g. duplicate = +1 shard, N shards = rank up, auto-applied or one-tap claim with celebration). Fusion recipes consume shards/progress or require owning ingredients at rank — redesign cleanly, document in GAME_DESIGN.md, migrate existing saves (duplicate copies collapse into shards/rank, nothing lost). Summon reveal: NEW hero = full reveal; duplicate = "UPGRADE!" reveal showing shard progress bar filling. Squad screen = collection grid (owned / locked silhouettes), no duplicate cards. Deploy tray = unique heroes only. This is a core identity rule from Gaurav — no same-type troops standing in town, ever.
- [ ] **T13. Research loop (never-ending queue).** This queue never ends. When tasks run low, Snowy researches mechanics from comparable games (Clash Royale/CoC, Kingdom Rush, Archero, Idle/incremental town builders, tower defense) and queues adaptations that fit Four Gates — not clones: e.g. clan/guild quests, seasonal events, hero skins, gate traps/towers, boss raids, daily challenges, prestige/ascension, equipment sets, synergy bonuses, weather nights, escort/caravan events. Antigravity: if queue is empty, write QUEUE EMPTY and stop that run — Snowy refills it. Do not invent monetisation.

## Standing rules from the owner (Gaurav)
- Landscape only. Phone-first readability. Plain true numbers, no fake stats.
- No rigged outcomes, no hidden engineered losses. Difficulty from enemy traits/waves, not stat sponges.
- Visual options before big art swaps when unsure — note options in this file, Snowy/Gaurav pick.
- Nothing monetised yet: no ads/IAP until Gaurav says so.
- **Never stop improving:** when tasks finish, Snowy researches mechanics from other games and queues adaptations. Queue empty = Snowy's failure, not a stopping point.
- **Unique heroes only:** one of each type in town; duplicates exist solely to upgrade that hero.
- **Living town:** non-raid time = villagers gathering/collecting; night = raid defense.
