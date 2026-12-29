# Horde Defense Phase 1 — UI/UX Spec

Phone portrait, canvas board + DOM HUD. Orc-Problem-style top-down fantasy horde TD.
Grounded in prototype `~/workspace/your_files/graveyard-shift/` (`game.js`, `test.html`, `README.md`).

**User demands this spec exists to satisfy**

1. UI perfect and pleasing.
2. "I should be able to see where I can place."
3. Upgrade / unlock more items as I go.

**Prototype facts kept as-is** (do not re-decide here): logical canvas 480×800, grid 16×24,
`CELL=30`, spawn strip `GY=40`, gate cells cols 7–8 row 23, towers 2×2 footprint, barricade 1×1,
BFS flow field, sealing the path rejected, build allowed mid-wave, landscapes rotate every
5 waves with full refund + rebuild, start gold 260, lives 50, speed 1×/2×/3×,
wave size `min(520, 70 + 55·wave)` (W1=125, W2=180, W3=235, W5=345 + chief).

| Item | Cost | DMG | Rate/s | Range (px / tiles) | Special | Foot |
|---|---|---|---|---|---|---|
| 🏹 Archer | 50 | 4 | 3.0 | 138 / 4.6 | — | 2×2 |
| 💣 Cannon | 90 | 15 | 0.65 | 150 / 5.0 | splash 56 | 2×2 |
| ❄️ Frost | 70 | 1.5 | 1.0 tick | 116 / 3.9 | slow 45% aura | 2×2 |
| ⚡ Lightning | 120 | 7 | 1.2 | 130 / 4.3 | chain 5 | 2×2 |
| 🪨 Catapult | 140 | 34 | 0.32 | 185 / 6.2 | splash 78 | 2×2 |
| 🪵 Barricade | 20 | — | — | — | blocks path | 1×1 |

Upgrade (existing formulas, keep): max Lv3; DMG ×1.65 per level; range +10 px/level;
cost L1→L2 = `floor(0.8·base)`, L2→L3 = `floor(1.6·base)`.

**What the prototype gets wrong (this spec fixes)**

- Placement is instant on `pointerdown` (`game.js:557`) — no ghost, no validity, no range,
  no path preview, finger covers the target cell. This is the #1 fix.
- Upgrade is a hidden gesture (tap an existing tower with any tool selected); no stats,
  no next-level preview, no sell button. Demolish is a build-bar card refunding only
  50% of *base* cost (upgrade gold is lost).
- No locked/unlock states, no pause, errors ("NEED 🪙90") use the big centre banner.
- HUD/build bar are slate-blue (`#2c3646`) — off-theme vs parchment/wood/brass (§7).
- Build cards show emoji; use the generated tower sprites as card icons instead.

---

## 1. Placement flow — state machine (touch-first)

### 1.1 States

```
                 tap unlocked+affordable card
        ┌──────────────────────────────────────────┐
        ▼                                          │
     IDLE ──tap card──► ARMED ──tap/drag board──► GHOST (positioning)
        ▲                  │  ▲                        │  │
        │   tap card again │  │ tap other card         │  │ release finger
        │   / ✕ / HUD tap  │  └────────────────────────┘  ▼
        └──────────────────┴──────────────────── CONFIRM (ghost parked,
        ▲                                            ✓/✕ bar visible)
        │                                                 │ tap ✓ or tap ghost
        └──────────── can't afford next ──── PLACED ◄─────┘
                          (stay ARMED/GHOST if still affordable → chain-place)
     IDLE ──tap placed tower──► TOWER_PANEL (§3) ──✕ / tap board / tap other tower──► IDLE / switch
```

- **IDLE** — no tool selected. Board taps only select placed towers. Grid overlay off
  (faint checkerboard terrain only). This is the resting state; *no card is pre-selected*
  (prototype pre-selects Archer — remove; pre-selection causes accidental placements).
- **ARMED** — card selected, no ghost yet. Buildable-area overlay ON (§1.3). Hint chip
  above dock: "Tap the field to position · tap card again to cancel".
- **GHOST** — finger down on board, ghost follows (§1.2). Live validity + range + path preview.
- **CONFIRM** — finger released, ghost parked where dropped. ✓ BUILD / ✕ bar visible.
  Player may tap another board cell to move the ghost there, or drag the ghost to reposition.
  **Release never places.** Placement only on explicit ✓ (or tapping the parked ghost itself).
- **PLACED** — transient (≤300 ms build pop + dust). If gold still ≥ cost, return to GHOST
  with ghost parked on the same cell (chain-place barricades/walls fast: drag → ✓ → drag → ✓).
  If no longer affordable: toast "Out of gold for Cannon", return to IDLE, card dims (§2).
- **TOWER_PANEL** — §3. Entering it cancels any ARMED/GHOST state.

### 1.2 Ghost behaviour

- **Offset above finger:** ghost *centre* renders **64 CSS px above** the fingertip
  (≈80 logical px at scale 0.8, ≈2.7 cells) so the 2×2 footprint (≈48 CSS px) and its
  validity colours are never under the finger. A small brass dot marks the true touch
  point; a 1.5 px dotted connector joins dot → ghost centre.
- **Top-edge flip:** when the offset would push the footprint above row 1, offset flips to
  64 px *below* the finger (connector still drawn). Ghost anchor cell is always clamped
  inside the legal anchor range so it never leaves the board.
- **Snapping:** ghost anchor = cell under the *offset point*, snapped to whole cells.
  2×2 anchor is the top-left cell; the footprint is drawn around the offset point as
  centre-ish (anchor = `floor((x/CELL)) - 0` … implement as: anchor cell = cell containing
  offset point, shifted so footprint centre is nearest the offset point; exact rounding is
  an implementation detail, but it must be stable — no jitter between two anchors when the
  finger is still; add 4 px hysteresis).
- **Ghost art:** tower sprite at 65% opacity, 1.04× scale "lifted" with soft ellipse shadow;
  barricade same. On invalid: sprite desaturates to 40% opacity + red tint.
- **Drag-from-card:** pointerdown on a card and dragging up onto the board enters GHOST
  directly (pointer capture on the card, coordinates mapped to board). Releasing over the
  board → CONFIRM. Releasing over the dock/HUD → back to ARMED (no placement, no cancel).
  This is the fast path for experienced players; tap-card → tap-board is the taught path.
- **Desktop/mouse:** hover (no button) moves ghost with **zero offset**; click board →
  CONFIRM; click ✓ / press Enter / click ghost → place; Esc / right-click → cancel.
  Same states, no separate code path beyond offset=0 and hover.

### 1.3 "See where I can place" — the buildable overlay (core requirement)

While ARMED/GHOST/CONFIRM, draw on canvas above terrain, below sprites:

1. **Grid lines** on every cell: `rgba(44,33,24,0.18)`, 1 px logical.
2. **Free cells** (not blocked, not obstacle, rows 1–22): fill `rgba(87,200,74,0.10)`.
3. **Unbuildable cells**: obstacles (tree/rock/pine/water), existing structures, spawn row 0,
   gate row 23: fill `rgba(224,72,62,0.16)` + diagonal hatch `rgba(224,72,62,0.35)` 2 px
   (hatch matters — colour alone fails colour-blind players and bright sunlight).
4. **Ghost footprint cells** (strongest layer, per-cell, not whole-footprint):
   - cell free → fill `rgba(87,200,74,0.55)`, border `#3f9e33` 2.5 px;
   - cell blocked/obstacle/out-of-bounds → fill `rgba(224,72,62,0.60)`, border `#b02a20`
     2.5 px, plus a ✕ glyph centred in the cell (14 px, `#fff` 80%).
   Per-cell colouring tells the player *which* corner is the problem.
5. **Footprint outline:** rounded rect around whole footprint, 3 px, green `#57c84a` if fully
   valid, red `#e0483e` if any cell invalid or path would seal; subtle 1 Hz pulse
   (alpha 0.75↔1.0; disabled under `prefers-reduced-motion`).
6. **Reason chip:** small parchment pill floating 10 px above the footprint (flips below near
   top edge), 12 px bold ink text, only when invalid:
   `Blocked by tree` / `Occupied` / `Too close to the gate` / `Can't seal the path!` /
   `Need 30 more 🪙`. When valid: chip shows `🪙50` cost instead (confirms price at point of action).
7. **Range circle** (towers only): centre = footprint centre; fill `rgba(255,244,220,0.13)`,
   dashed border `#fff4dc` 2 px, dash 8/6, slow rotation of dash offset; centre dot 4 px brass.
   Red-tinted (`rgba(224,72,62,…)`) when placement invalid. Barricade: no circle; chip reads
   `Blocks the horde` when valid.
8. **Path preview (dashed reroute):** recompute BFS flow with the ghost footprint
   hypothetically blocked; trace steepest-descent from each spawn entry (cols 2, 7–8, 13,
   row 0) to the gate; draw as animated marching-ants polyline: 3 px, `#ffe9a8`, dash 10/8,
   offset animating −40 px/s, with chevron arrowheads every 3 cells pointing gate-ward.
   - Only while GHOST/CONFIRM (not merely ARMED — too noisy), and only recomputed when the
     anchor cell changes (BFS over 384 cells is trivial; cache by anchor+tool).
   - If the ghost would **seal the path**: no polyline; instead a red ✕ over the gate,
     footprint outline red, chip `Can't seal the path!`, ✓ button disabled. This teaches
     the mazing rule visually instead of by error message after the fact.
   - If valid and the route *changed* vs current flow, the new segment flashes brighter
     (alpha 1.0 vs 0.55 for unchanged) so the player sees the reroute they caused.

### 1.4 Confirm / cancel

- **Confirm bar** (DOM, absolute inside `#stage`, bottom-centre, 12 px above dock edge;
  flips to top of stage if ghost footprint is in rows 18–22 so it never covers the ghost):
  parchment pill, height 56, padding 6, gap 8, shadow `0 4px 0 rgba(0,0,0,.35)`:
  - `✓ BUILD · 🪙50` — min-width 148, height 44 (bar 56 incl. padding), green `#4c8439`,
    cream text 16 px bold, radius 10,
    border 2 px `#2f5523`. Disabled state (invalid/no gold): grey-brown `#8a7a5f`, 55% opacity,
    label becomes the reason (`✕ Can't seal path`) — never a dead button with no explanation.
  - `✕` cancel — 44×44, wood `#7a4a21`, cream ✕ 20 px.
- **Tap parked ghost** = confirm (same validity checks). **Tap elsewhere on board** = move
  ghost there (stays CONFIRM). **Drag ghost** = GHOST again.
- **Cancel paths (all equivalent, all return to IDLE, ghost+overlay fade 120 ms):**
  tap selected card again · ✕ button · tap HUD bar · Esc / right-click · open tower panel ·
  game over. Selecting a *different* card switches tool in place (ghost keeps position,
  footprint/range/chip update) — does not cancel.
- **Start-wave while ARMED/GHOST:** allowed (building mid-wave is core). Wave starts,
  ghost parks to CONFIRM if it was mid-drag; placement continues during the wave.
- **Feedback on place:** sprite scales 1.15→1.0 (140 ms), dust ring, `−🪙50` floating text
  from footprint, thunk sound, `navigator.vibrate(12)` where available. On invalid ✓ tap
  (button disabled so this is ghost-tap only): footprint shakes 3 px ×2, chip pulses,
  low buzz, `vibrate(30)`. Gold counter ticks down with a 200 ms scale pop.

### 1.5 No accidental placement

- Placement requires the explicit ✓/ghost tap. **No board tap, drag, release, or scroll
  ever places anything.** This single rule kills the whole accident class.
- HUD, dock, confirm bar, tower panel are DOM siblings above canvas; their pointer events
  `stopPropagation` and never reach the stage handler (prototype already does this for
  buttons — extend to whole bars, including gaps between cards).
- `#stage { touch-action: none }`, body `overscroll-behavior: none`, no page scroll at all
  (fixed `100dvh` column, §7). Build-bar horizontal scroll (§2) uses `touch-action: pan-x`;
  a card tap only fires if pointerup is within 10 px and 400 ms of pointerdown — a scroll
  swipe can never select/arm a card.
- Tap vs drag threshold on board: <10 px movement and <300 ms = tap; ≥10 px = drag.
  A tap in IDLE on empty ground does nothing (no tool = no action). A tap in ARMED only
  *positions* the ghost.
- Multi-touch: track one `activePointerId`; ignore all other pointers until it ends
  (palm/second-finger safe). `pointercancel` → GHOST falls back to CONFIRM parked, never places.
- `contextmenu` prevented on stage/dock; `-webkit-touch-callout: none; user-select: none`
  on all game UI; viewport `maximum-scale=1` to stop double-tap zoom mid-placement.
- Validity is re-checked at confirm time (gold/enemies/structures may have changed
  mid-wave); if it became invalid, shake + chip reason, stay in CONFIRM.

### 1.6 Validity reasons (single source of truth)

`validate(tool, anchor) → { ok, reason, cellStates[] }`, reasons in priority order:
`LOCKED` > `NO_GOLD` (chip `Need N more 🪙`) > `OUT_OF_BOUNDS` (rows 0/23, edges —
chip `Too close to the gate` / `Off the field`) > `OCCUPIED` > `OBSTACLE`
(chip names it: tree/rock/pine/water) > `SEALS_PATH`. Same function drives footprint
colours, chip, ✓ enabled state, and the final placement — they can never disagree.

---

## 2. Build bar (dock)

Bottom dock, wood plank background (§7), one row of cards. Phase 1 has **6 cards**
(Archer, Cannon, Frost, Lightning, Catapult, Barricade). **Demolish card is removed** —
selling moves into the tower panel (§3), which also fixes the refund to 50% of *total
invested* (base + upgrades) instead of 50% of base only.

### 2.1 Card anatomy (57×76 CSS px at 390 wide; §7 math)

```
┌─────────┐  border 2px #4a3220, radius 10, parchment face #f2e4c8
│  [img]  │  tower sprite 34×34, centred, top pad 4
│ Archer  │  name 11px bold ink, centred, 1 line, ellipsis
│ 🪙 50   │  cost 13px bold #7a4a21; coin 12px
└─────────┘  Lv pips / role tag optional row only if height allows — skip in P1
```

- Whole card is the touch target (57×76 ≥ 44×44 ✓). `button` element, `data-build` kept.
- **Long-press (450 ms) or ⓘ corner** → info popover above dock: sprite, role line
  ("Splash damage vs packed horde"), DMG/rate/range/special, unlock wave if locked.
  Popover never arms the card. Dismiss on any tap. (Also shown once automatically the
  first time a card unlocks, §5.)

### 2.2 States

| State | Look | Tap behaviour |
|---|---|---|
| Normal | parchment face, full colour | arm (§1) |
| **Selected/armed** | face `#ffe9a8`, border 3 px brass `#c9a227`, lifted `translateY(-4px)`, shadow `0 4px 0 rgba(0,0,0,.35)`, small ▲ notch under card | cancel → IDLE |
| **Can't afford** (`.cant`) | sprite+name 45% opacity, cost text red `#b02a20`, card face `#e2d3ae` | shake 3 px, toast `Need N more 🪙 for Cannon`, do **not** arm |
| **Locked** (`.locked`) | sprite silhouette (brightness 0, 35% opacity), 🔒 badge top-right 16 px, cost row replaced by `WAVE 3` 11 px bold `#7a4a21` | toast `⚡ Lightning unlocks at Wave 3` + info popover |
| Just unlocked | brass glow pulse 2× + `NEW!` ribbon corner, until first armed | arm normally |

- Affordability/lock re-evaluated on every gold/wave change (extend existing
  `updateHud()` class toggling: `.selected`, `.cant`, add `.locked`, `.new`).
- Locked cards stay **visible from wave 1** — the player sees the full arsenal and the
  goal ("upgrade more items as I go" made visible). Never hide future items.

### 2.3 Unlock ladder (Phase 1)

Staggered against enemy unlocks already in code (bomber W2, shield/orc-archer W3,
shaman W4, warg W5, ogre W6, chief every 5):

| Wave | Unlock | Why then |
|---|---|---|
| 1 | 🏹 Archer, 💣 Cannon, 🪵 Barricade | core maze + splash for the 125-strong first horde |
| 2 | ❄️ Frost | bombers arrive; slow answers fast leaks |
| 3 | ⚡ Lightning | shield orcs + orc archers; chain answers packs |
| 5 | 🪨 Catapult | first Orc Chief; long-range big splash is the boss answer |

Roadmap slots (not Phase 1, but the bar must not need redesign): Spike Trap ~W8,
Oil Slick ~W11, Ballista ~W14 — these push the bar past 7 cards → §2.4.
Upgrade tiers stay gold-gated only (no wave gate on Lv2/Lv3 in Phase 1 — landscape
refund every 5 waves already resets investment; gating tiers too would starve W5/W10 bosses).

### 2.4 Overflow (>7 cards)

- Dock becomes horizontal scroll: `overflow-x: auto; scroll-snap-type: x proximity;
  scrollbar-width: none`, cards fixed 57 px wide, `flex: 0 0 auto`, snap-align start.
- Edge fade masks (12 px, wood-coloured) + a `›` chevron pill when more cards are
  off-screen right; chevron hides at scroll end. Selected card auto-scrolls into view.
- Scroll-vs-tap guard per §1.5 (10 px / 400 ms). Drag-from-card (§1.2) only starts on
  upward drag (dy < −12 px and |dy| > |dx|) so horizontal scroll never arms a ghost.

---

## 3. Tower tap panel (upgrade / sell)

Tap a placed tower/barricade in IDLE (hit area = footprint, min 44×44 CSS px — 2×2 is
≈48 px, barricade 1×1 is ≈24 px so expand its hit box to 44×44 centred) → panel opens.
Tap another tower → panel switches. Tap empty ground / ✕ / same tower again → close.

### 3.1 Layout

DOM sheet absolute over stage bottom (above dock, does **not** resize canvas — no board jump),
full stage width minus 8 px margins, height **184**, parchment face, wood border 3 px,
radius 14 top corners, slide-up 180 ms. While open: that tower's **range circle + footprint
outline** drawn on canvas (same style as §1.3.7), other UI dimmed not at all (building
mid-wave must stay readable); board taps outside panel still work (switch/close).

```
┌──────────────────────────────────────────────────┐
│ [img] 💣 Cannon  ★★☆        Lv 2        [✕ 44]  │  title 18px bold, stars brass
│ Splash damage vs packed horde                    │  role 12px muted
│ DMG 24.8 → 40.8   RATE 0.65/s   RANGE 5.3 → 5.7  │  stat grid 13px, next = green bold
│ SPLASH 62 → 68                                   │  (only stats the tower has)
│ [⬆ UPGRADE Lv3 · 🪙144]   [Sell · +🪙81]         │  upgrade flex-1 h52; sell w104 h52
└──────────────────────────────────────────────────┘
```

- **Stats shown:** DMG (1 decimal), RATE `/s`, RANGE in **tiles** (px÷30, 1 decimal —
  players think in cells), plus SPLASH (px→tiles 1 decimal) / SLOW % / CHAIN n when present,
  and DPS (= DMG×RATE) as a secondary muted value for Archer/Lightning.
- **Next-level preview:** every scaling stat shows `now → next`, next in green `#3f7a2e` bold.
  Range preview also drawn on canvas as a second, larger dashed circle in green while panel open.
- **Upgrade button:** green `#4c8439`, cream 16 px bold, `⬆ UPGRADE Lv{n+1} · 🪙{cost}`, h52.
  - Can't afford: dimmed, cost red, sublabel `need N more`; tap → toast, no charge.
  - Max level: replaced by disabled brass plate `★ MAX LEVEL ★` (no button).
  - On upgrade: gold ticks down, tower pop + ring FX (existing `pow`), star added,
    panel stats animate to new values, stay open (player may sell/close next).
- **Sell button:** wood `#7a4a21`, cream, `Sell · +🪙{refund}`, w104 h52.
  Refund = `floor(0.5 × totalInvested)` where totalInvested = base + all upgrade costs
  (track `invested` on the structure; landscape rotation refunds **100% of invested** —
  prototype refunds base only, fix both). Sell is instant (no confirm dialog — it's
  reversible by rebuilding, and mid-wave speed matters) but shows `+🪙81` float text and
  the footprint frees immediately; flow field recomputes.
- **Barricade panel:** same sheet, role `Blocks the horde — forces a longer maze`,
  no stat grid (show `Footprint 1×1 · Path blocker`), no upgrade button (Phase 1),
  Sell `+🪙10`, plus hint `Tip: leave a gap — you can't seal the path`.
- **Close:** ✕ 44×44 top-right, tap ground, tap same tower, arm a card, game over.
- Panel never opens during GHOST/CONFIRM (board taps position the ghost instead) —
  placement mode has priority; cancel placement first to inspect towers.

### 3.2 Reference numbers (display values)

| Tower | Lv1 DMG/RNG | Lv2 (cost) | Lv3 (cost) | Sell L1/L2/L3 |
|---|---|---|---|---|
| Archer | 4 / 4.6 | 6.6 / 4.9 (40) | 10.9 / 5.3 (80) | 25 / 45 / 85 |
| Cannon | 15 / 5.0 | 24.8 / 5.3 (72) | 40.8 / 5.7 (144) | 45 / 81 / 153 |
| Frost | 1.5 / 3.9 | 2.5 / 4.2 (56) | 4.1 / 4.5 (112) | 35 / 63 / 119 |
| Lightning | 7 / 4.3 | 11.6 / 4.7 (96) | 19.1 / 5.0 (192) | 60 / 108 / 204 |
| Catapult | 34 / 6.2 | 56.1 / 6.5 (112) | 92.6 / 6.8 (224) | 70 / 126 / 238 |

Normalise splash display to `base + (lvl−1)·6` (Cannon 56/62/68, Catapult 78/84/90);
prototype code uses `base + lvl·6` — align code to the displayed number, not vice versa.
*Design flags for parent (not decided here):* Frost slow % and Lightning chain count
don't scale with level in code; recommend slow 45→50→55% and chain 5→6→7 so Lv3 feels
like "more item", but that's a balance change needing a playtest, not a UI decision.

---

## 4. HUD + start-wave + speed/pause/mute

### 4.1 Top HUD bar (48 CSS px, wood plank, §7)

Single row, padding 6, gap 4. Pills are parchment chips (radius 999, h36, padding 0 10,
14–15 px bold ink, tabular numbers so digits don't jitter):

`WAVE 3` (56) · `🪙 1,240` (68, gold pop animation on change) · `❤️ 50` (50; pulses red
+ heartbeat scale when lives ≤10) · `💀 312` kills (46; first to hide under 360 px width) ·
spacer · speed / pause / mute buttons 44×44 each. Total ≈ 384 at 390 wide ✓ (§7).

- During a wave, WAVE pill gains a thin progress underline (spawned+alive vs wave total)
  and kills pill shows remaining: `🌊 187` replaces 💀 during wave, back to 💀 in build phase.
  (Prototype puts "N left" on the start button; HUD is where eyes already are.)
- Gold pill flashes red border 300 ms when a purchase is refused for cost.
- All HUD taps are inert except the three buttons (and cancel placement, §1.4).

### 4.2 Buttons

- **Speed:** 44×44 wood button, label `1×/2×/3×` 15 px bold + 3 pips under label showing
  level. Tap cycles 1→2→3→1. Persists across waves; resets to 1× on new game.
- **Pause (new — prototype has none):** 44×44 `⏸`. Freezes update loop (render continues,
  board visible under 40% ink scrim), opens pause sheet: `▶ Resume` (h56, green),
  `↻ Restart run`, `🏠 Main menu`, mute toggle row. Restart/menu need a second tap
  (`Tap again to confirm` state on the button, 3 s window) — no modal dialogs.
  Auto-pause on `visibilitychange` hidden during a wave.
- **Mute:** 44×44 `🔊/🔇`, persists in `localStorage`. Audio unlocks on first Play tap
  (existing behaviour).

### 4.3 Start-wave button (48 CSS px, full width minus 16 margins, below dock)

| State | Label | Look / behaviour |
|---|---|---|
| Build, ready | `▶ START WAVE 3 · 235 orcs` | green `#4c8439`, cream 17 px bold, gentle pulse glow; next-wave enemy icons row right side (new types get `NEW` tag) |
| Build, no towers placed | same | tap → toast `Place a tower first!` + dock cards wiggle; second tap within 3 s starts anyway (player's choice) |
| Wave running | `🌊 187 left` + progress fill | disabled, wood face, fill bar brass left→right = wave cleared %; **not** tappable (no early-call in P1) |
| Landscape rebuild | `▶ START WAVE 6 · 🏜 Scorched Desert` | brass face until first structure placed, then green |
| Paused / menu / game over | hidden (dock area shows pause sheet / overlay instead) | — |

Next-wave preview (build phase, small chip row above start button or inside it right):
icons of enemy types in the coming wave, boss waves show `☠ ORC CHIEF` in red.
This is the "what's coming" readability the horde genre needs.

---

## 5. Banners & toasts

Two channels, never both fighting: **banner** = big centre ribbon for moments;
**toast** = small pill above dock for information/errors. Both `pointer-events: none`,
queue with priority (boss > landscape > unlock > wave > info), max 1 banner + 2 toasts
visible, toasts stack upward, each 2.2 s, `aria-live="polite"`.

### 5.1 Banner (parchment ribbon, ink text, brass border, top 16% of stage, scale-in 160 ms, hold, fade)

| Event | Copy | Hold |
|---|---|---|
| Wave start | `⚔ WAVE 3 — 235 INCOMING` | 1.6 s |
| Boss wave | `☠ WAVE 5 — ORC CHIEF ☠` red ribbon, screen-edge red vignette pulse, horn | 2.2 s |
| Wave clear | `WAVE CLEAR! +🪙76` | 1.4 s |
| Unlock (build phase) | `🔓 NEW: ⚡ LIGHTNING — Wave 3` + card glow (§2.2) | 2.0 s |
| Landscape change | `🏜 SCORCHED DESERT — REBUILD!` (existing copy pattern) | 2.2 s |
| Chief killed | `☠ CHIEF DOWN! +🪙140` | 1.6 s |
| Game start | `🌳 Green Meadows — BUILD!` (existing) | 1.6 s |

Boss HP bar: while a chief is alive, 6 px red bar with `☠ ORC CHIEF` label pinned to
stage top under HUD (prototype only has a 48 px bar over the sprite — keep both).

Unlock timing: unlocks land at wave start in code terms, but announce in the *preceding
build phase* (when wave N−1 clears, banner + card unlocks immediately so the player can
build with it before wave N). Never interrupt a running wave with an unlock banner.

### 5.2 Toast (ink pill 85% opacity, cream 13 px, above dock, slide-up 140 ms)

Errors/info only — replaces prototype's banner-for-errors:
`Need 30 more 🪙 for Cannon` · `Can't seal the path!` · `⚡ Lightning unlocks at Wave 3` ·
`+🪙412 refunded — rebuild your maze` (landscape) · `Place a tower first!` ·
`❤️ The gate is breached! −9` on big leaks (leak ≥5; small leaks just flash lives pill).

---

## 6. Menu / game-over / tutorial overlays

Overlay covers stage only (dock/HUD hidden behind it in menu state), ink scrim
`rgba(28,20,12,0.62)`, centred parchment panel (width min(86%, 340), padding 24,
radius 16, border 3 px wood, shadow `0 6px 0 rgba(0,0,0,.4)`).

### 6.1 Main menu

```
        ☠ ORC PROBLEM ☠            display font 30px, ink, letterspaced
   Maze the horde. Hold the gate.   14px muted, centred
   [tower + orc sprite strip]       3 sprites, 48px, idle bob
   Best: Wave 12 · 💀 4,210         13px (hidden until a run exists; localStorage)
   [ ▶  PLAY ]                      h60, full panel width, green, 20px bold
   [ How to play ]  [ 🔊 ]          h48 wood / 48×48
```

Copy is final unless parent rewrites: title keeps prototype's "ORC PROBLEM" identity.
Play → build phase W1 + tutorial (§6.3) on first ever run.

### 6.2 Game over

```
        THE GATE HAS FALLEN         26px, red-brown #8a2f22
   Survived to Wave 7 · 🏜 Scorched Desert
   ┌────────┬────────┬────────┐
   │ WAVE 7 │ 💀 1,842 │ 🪙 3,960 │   stat tiles 3-across, 15px bold / 11px label
   │ reached│  kills   │ earned   │
   └────────┴────────┴────────┘
   🏆 New best!  (only if beaten)
   [ ▶ PLAY AGAIN ]  h60 green
   [ Main menu ]     h48 wood
```

Track `goldEarned` and `towersBuilt` for this screen (cheap counters, big payoff).
No interstitial/ad anything on this screen in Phase 1.

### 6.3 Tutorial (first run only, coach marks, never a wall of text)

Sequential hint chips (parchment, 13 px, arrow pointing at target, `Skip` text-button
top-right of stage, progress dots `●○○○`). Each step advances on the real action;
game is fully playable throughout; no step blocks input except its own highlight ring.

1. Highlight Archer card → `Tap a tower card` (advance: card armed)
2. Highlight board centre → `Tap the field — green cells are buildable` (advance: ghost parked)
3. Highlight ✓ button → `Tap ✓ BUILD to place it` (advance: placed)
4. Free text chip → `Barricades force the horde through your towers. You can't seal the path!`
   (advance: barricade armed or 6 s)
5. Highlight start button → `Ready? Start Wave 1!` (advance: wave started → tutorial done,
   `localStorage.hordeTutorialDone=1`)

Re-openable from menu "How to play" as a static 4-line panel (same copy, no coach marks):
`1. Tap a card, tap the field, tap ✓ to build. 2. Green = buildable, red = blocked.
3. Maze them with barricades — but never seal the path. 4. Tap a tower to upgrade or sell it.
New towers unlock as waves rise!`

---

## 7. Visual style + portrait layout math

### 7.1 Palette (flat, no gradients, no neon — house rule)

| Token | Hex | Use |
|---|---|---|
| `--parchment` | `#f2e4c8` | card/panel/banner faces |
| `--parchment-dim` | `#e2d3ae` | disabled/cant faces |
| `--ink` | `#2c2118` | text on parchment |
| `--ink-muted` | `#6e5a41` | secondary text |
| `--wood` | `#7a4a21` | dock/HUD planks, secondary buttons |
| `--wood-dark` | `#4a3220` | borders, plank seams |
| `--brass` | `#c9a227` | selected border, stars, accents |
| `--brass-bright` | `#ffd23e` | glow, NEW ribbon |
| `--green` | `#4c8439` | primary buttons (BUILD/PLAY/START) |
| `--green-dark` | `#2f5523` | primary button border/shadow |
| `--valid` | `#57c84a` | buildable footprint |
| `--invalid` | `#e0483e` | blocked footprint, danger |
| `--cream` | `#fff4dc` | text on wood/green |

Wood planks: flat `--wood` + 2 px `--wood-dark` seam lines every 46 px + 1 px top
highlight `rgba(255,244,220,.25)`. Parchment: flat + inset border `box-shadow: inset 0 0 0 2px rgba(122,74,33,.35)`.
Buttons: flat fill, 2 px darker border, `box-shadow: 0 3px 0 <darker>`; `:active`
translates down 2 px and shadow to `0 1px 0` (chunky press feel). Radius: cards 10,
panels 14–16, pills 999. No drop-shadow blur except overlays (flat offset shadows only).

### 7.2 Type

- Display (titles, banner): `Georgia, 'Times New Roman', serif`, bold, letter-spacing .04em —
  zero webfont download, reads "fantasy" at large sizes. Banner 26–30 px, menu title 30 px.
- UI/numbers: `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  `font-variant-numeric: tabular-nums` everywhere numbers change.
- Sizes: HUD 14–15 bold · card name 11 bold · card cost 13 bold · chip/toast 12–13 ·
  panel title 18 bold · panel stats 13 · primary buttons 16–20 bold · role/hint 12 muted.
  Nothing interactive below 11 px; nothing important below 13 px.

### 7.3 Layout math — 390×844 (reference phone)

Fixed column, `height: 100dvh`, no page scroll. Stage flexes; canvas letterboxes inside
a wood frame (frame fills any side/top slack so it looks intentional, not broken).

```
HUD bar            48   (pills h36, buttons 44×44, padding 6/2)
gap                 4
Stage (flex)      644   canvas scale = min(390/480, 644/800) = 0.805
                        → canvas 386×644, side slack 2px each, cell = 24.2 CSS px
                        → 2×2 footprint ≈ 48px, barricade cell ≈ 24px (hence ghost offset + ✓)
gap                 4
Build dock         92   padding 8; cards h76; 6 cards: (390 −16 pad −30 gaps)/6 = 57.3 wide
Start button       48   margin 0 8 8 → width 374
safe-area bottom    4   (env(safe-area-inset-bottom) replaces this on notched phones)
                 ───
total             844 ✓
```

- Other sizes: stage height = `100dvh − 200`; canvas scale = `min(vw/480, stageH/800)`,
  centred. 360×800 Android → stage 600, scale 0.75, cell 22.5 px, cards 52×76.
  Notched iPhone (safe insets ≈47+34): stage shrinks to ≈563, scale 0.70, cell 21 px —
  still playable because placement is ghost+confirm, never raw cell taps. HUD/dock pad
  with `env(safe-area-inset-*)` so nothing hides under notch/home bar.
- Landscape / very short viewport: show rotate prompt overlay (`↻ Turn your phone upright`)
  if `vw > vh`; game pauses behind it. Portrait-only by design.
- Touch targets: **every** interactive element ≥44×44 CSS px (cards 57×76, HUD buttons
  44×44, ✓ 148×44, ✕ 44×44, upgrade/sell h52, start h48, play h60). Board cells are the
  only sub-44 targets and are never tap-to-commit (§1.5).
- Spacing scale: 4 / 8 / 12 / 16 / 24. Dock padding 8, card gap 6, panel padding 16,
  overlay panel padding 24.

### 7.4 Motion & feedback budget

120–200 ms, ease-out, transform/opacity only. Card select lift, ghost fade, banner
scale-in, panel slide-up, gold tick pop, footprint pulse. `prefers-reduced-motion`:
kill pulses/bob/marching-ants (path preview becomes static dashed), keep state changes.
Sounds (existing beep synth is fine for P1): arm = soft tick, place = thunk, invalid =
low buzz, upgrade = rising arpeggio, unlock = chime, boss = horn. Mute respected everywhere.

---

## 8. Implementation notes (DOM contract deltas)

Keep existing ids (`#stage canvas#game/#fx #wave #gold #lives #kills #speedBtn #muteBtn
#banner #buildBar [data-build] #startBtn #overlay #overlayTitle #overlayText #playBtn`).
Add: `#pauseBtn`, `#confirmBar` (`#confirmBtn #cancelBtn #ghostChip` — chip may be canvas),
`#towerPanel` (`#panelTitle #panelStats #upgradeBtn #sellBtn #panelClose`),
`#toastStack`, `#bossBar`, `#nextWave`, `#hintChip`, `#pauseSheet`, `#tutorialChip`.
Card classes: `.selected .cant` exist; add `.locked .new`. Remove `data-build=demolish` card.

- Input: replace single `pointerdown → place()` with pointerdown/move/up/cancel on
  `#stage` + card drag handling; one `activePointerId`; ghost state object
  `{tool, anchorC, anchorR, validity}` drawn last in `draw()` (above enemies, below banner).
- `validate()` + hypothetical-blocked BFS for path preview; cache by `tool+anchor+structuresVersion`.
- Structures gain `invested`; sell/landscape refunds use it. Counters: `goldEarned`, `towersBuilt`.
- Unlocks: `UNLOCK_TOOL = {archer:1, cannon:1, barricade:1, frost:2, lightning:3, catapult:5}`;
  card locked iff `wave + (state==='build' ? 1 : 0) < unlockWave` (announce-in-build-phase rule, §5.1).
- `updateHud()` grows: lock/cant/new classes, start-button states (§4.3), remaining-count
  pill, boss bar visibility. Keep it the single render-from-state function.

## 9. Acceptance checklist (phone, 390×844)

- [ ] Tap card → buildable overlay visible: free cells green-tinted, obstacles/structures hatched red.
- [ ] Drag on board → ghost floats above finger, per-cell green/red + ✕, range circle, dashed reroute path; sealing spot shows red ✕ on gate + chip, ✓ disabled with reason.
- [ ] Release finger → nothing placed; ✓ places; ✕ / card re-tap / HUD tap cancels; scroll swipe on dock never arms or places.
- [ ] Chain-place 5 barricades without re-tapping the card; running out of gold exits cleanly with toast.
- [ ] Locked Lightning/Catapult visible from W1 with `WAVE 3/5`; unlock banner in build phase, card glows `NEW!`.
- [ ] Tap tower → panel with now→next stats, upgrade + sell (50% of invested), range + preview ring; max-level and can't-afford states correct.
- [ ] HUD: wave/gold/lives/kills-or-remaining, speed pips, pause sheet, mute persists; start button shows count + next-wave icons, progress fill during wave.
- [ ] Boss wave: red banner, vignette, chief HP bar. Landscape change: refund toast = 100% invested.
- [ ] Menu → tutorial 5 steps → wave 1 without reading anything else; game-over stats + best persist.
- [ ] All targets ≥44 px, no page scroll/zoom, rotate prompt in landscape, reduced-motion respected.
