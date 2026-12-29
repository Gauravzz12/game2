# Horde Defense Phase 1 — Art Direction & Rendering Spec

For: Orc-Problem-style top-down fantasy horde TD, phone portrait, canvas 480×800
(`CELL=30, COLS=16, ROWS=24, GY=40`, arena 480×720). Prototype audited:
`~/workspace/your_files/graveyard-shift/` (`game.js`, `sprites-fantasy/*.png`, `test.html`).

**Hard rules (from Gaurav): no neon, no gradients — anywhere.** That includes UI
buttons, vignette, glow halos and sky/ground shading. All shading is flat fills,
flat translucent overlays, and stepped bands. Earthy fantasy: parchment, wood,
brass, mud, moss, stone. Chunky pixel feel, readable with 100–500 tiny enemies
on screen. Everything below is canvas 2D, 60fps-safe: static art is pre-rendered
to offscreen canvases; per frame we blit layers + draw sprites.

---

## 1. Sprite audit (sprites-fantasy/, 15 PNGs)

Method: contact sheet + small-size sheet (22/30/44px on all 4 current grounds)
via PIL, plus alpha/bbox measurement. All files are 160px wide, heights 104–153.
Alpha is clean binary (0.0% semi-transparent pixels in every file) — no magenta
fringe, no corrupt files, no stray background. The problems are **scale, anchor,
value contrast, and detail density**, not file quality.

### 1.1 The core bug: content does not fill the frame consistently

`game.js` draws `w = e.size, h = size * naturalHeight/naturalWidth`, centred on
the file frame. But the actual painted content occupies wildly different
fractions of each frame, so the intended size hierarchy is a lie:

| sprite | file | content bbox | draw size | **actual on-screen content** | centre offset (src px) |
|---|---|---|---|---|---|
| goblin | 160×122 | 146×63 | 28 | **25.6 × 11.0 px** | (−7, **+30**) |
| grunt | 160×138 | 141×130 | 34 | 30.0 × 27.6 | (−10, +4) |
| bomber | 160×121 | 118×120 | 32 | 23.6 × 24.0 | (**+21**, 0) |
| shield | 160×126 | 92×99 | 38 | 21.8 × 23.5 | (+7, +14) |
| orcarcher | 160×153 | 119×112 | 34 | 25.3 × 23.8 | (**+20, +18**) |
| shaman | 160×116 | 115×113 | 36 | 25.9 × 25.4 | (+8, −2) |
| warg | 160×132 | 95×131 | 42 | 24.9 × 34.4 | (+6, 0) |
| ogre | 160×104 | 160×104 | 56 | 56.0 × 36.4 | (0, 0) |
| chief | 160×105 | 144×105 | 80 | 72.0 × 52.5 | (+7, 0) |
| towers (5) | 160×116–146 | ~full frame | 76 | 74–76 × 55–69 | ~0 |
| barricade | 160×132 | 160×131 | 44 | 44.0 × 36.0 | (0, 0) |

Consequences in game: goblin is an 11px-tall sliver sitting below its own
position; bomber and orc-archer visibly orbit off-centre from their shadow and
hit position; shield (meant to be chunkier than grunt) renders *smaller* than
grunt. **Fix in code, no new art needed:** trim to alpha bbox at load, re-anchor
on content centre, scale to a target *content* box (§6). This one change fixes
half the "visuals are off" feeling.

### 1.2 Per-sprite verdicts

**Clearly broken / inconsistent (coordinator decides on regeneration):**

1. **warg.png — worst offender.** Reads as a pale mint-green lizard/dragon
   viewed from above, not a wolf with a rider. No rider is visible, legs splay
   grey at the sides, and its pale green is off-palette vs every other enemy
   (dark olive/brown). At 25px wide it is a green exclamation mark. It is also
   the only enemy whose silhouette is tall-narrow while moving fast — it looks
   like it is sliding. Recommend regenerate (dark grey-brown wolf, rider with
   spear, side-on-ish top-down) or, interim, tint it dark grey-brown in the
   sprite cache (§5.3) so at least value/palette match.
2. **goblin.png — scale/anchor broken.** Only a head + ears, no body; content
   is 146×63 in a 160×122 frame, centred 30 src-px below frame centre. At
   horde size it is two ears and a speck — the most numerous enemy (weight 40)
   is the least readable. Interim fix: trim + scale to §6 box (26×18 content)
   and add the dark outline (§5); it will read as a small head, which is
   acceptable for the swarm unit. Regeneration with a body would be better.
3. **bomber.png — identity unclear at size.** The barrel reads as a mushroom
   cap / hat; the fuse flame is ~2px at draw size and disappears. Offset
   +21px right. Interim: trim/anchor fix + code-drawn fuse spark (§7.3) + a
   flat red band is *not* drawable over the sprite cleanly — spark + outline
   is enough. Regenerate only if spark doesn't sell it.
4. **orcarcher.png — bow disappears.** Thin bow on the right edge, big dark
   hair mass; at 25px it is a dark blob indistinguishable from grunt. Offset
   (+20,+18). Interim: trim/anchor + outline; accept grunt-like read, its
   arrows identify it. Low priority regen.
5. **barricade.png — orientation.** Horizontal palisade only, drawn 44px wide
   in a 30px cell (overlaps neighbours), never rotates. Vertical maze walls
   look wrong and gaps are unreadable. Fix in code: draw at 32×24 content,
   rotate 90° when the cell has barricade/tower neighbours above/below but not
   left/right (§6.3). Sprite itself is fine.
6. **chief.png — too dark.** Near-black armour; on meadow/swamp green it is a
   black blob, and its rendering is more detailed/darker than grunt/ogre
   (different lineup-sheet feel). Interim: outline + slight warm tint lift in
   cache + HP bar + red banner accent (§7.3). Acceptable after that.

**Usable as-is (after trim/anchor/outline):**

- **grunt** — good chunky orc, club reads. Slight left offset, fixed by trim.
- **shaman** — best enemy: red feathers + white skull pop at every size on
  every ground. This is the readability benchmark for special enemies.
- **ogre** — big, tan club pops, silhouette clear. Good.
- **shield** — brown disc with head peeking; at size it reads as a brown coin
  and can be confused with barricade wood, but the round silhouette is
  distinct from grunt. Outline + paler rim is baked in already; keep.
- **archer / frost / lightning towers** — round platforms fill the 2×2
  footprint, silhouettes distinct. Archer's tiny figure is lost but the straw
  ring reads "archer nest" fine. **Frost washes out on Frozen Fields**
  (pale crystal on pale snow) — fixed by dark outline + platform shadow (§5, §6.3),
  not by new art. Lightning's yellow orb is the only near-neon accent; it is
  small, flat, and reads as a brass/amber orb — keep, do not add glow.
- **cannon / catapult** — good sprites, but rectangular/narrow vs the round
  towers, and drawn 76px on a 60px (2×2) footprint: they overlap the path and
  neighbouring cells, lying about blocked space. Fix: content box 58×58 max
  (§6.3) on a drawn stone/wood platform that *does* fill the footprint, so all
  five towers share one footprint language. Rotation pivot is frame centre —
  after trim, pivot on content centre; barrel/arm swinging over the platform
  edge is fine.

### 1.3 Cross-cutting sprite issues

- **Detail density too high for 25–35px.** Painterly pixel detail (chief,
  orcarcher hair, cannon stonework) turns to noise when downscaled.
  `ctx.imageSmoothingEnabled=false` makes it worse: 160→28px nearest-neighbour
  shimmers and drops the baked outline. Fix: pre-scale each sprite once to its
  exact display size (×2 for retina crispness, §5.2) with smoothing ON in the
  offscreen pass, then blit 1:1. Chunky comes from the outline + flat ground,
  not from nearest-neighbour aliasing.
- **Green-on-green.** Enemy skin/armour is dark olive-brown; meadow `#5d8a3c`
  and swamp `#4e6e4a` grounds sit at nearly the same value/hue. The horde
  melts into the field. Fix is in the ground palette (§3): lighter, warmer
  meadow; swamp enemies mostly walk on a pale mud path; every enemy gets a
  dark outline + contact shadow. Do not recolour enemies per landscape.
- **All enemies face south, never rotate.** When the maze sends them sideways
  or up, they slide. Full rotation of a south-facing top-down sprite looks
  worse. Compromise (§7.2): lean/skew by horizontal velocity, flip X by
  travel direction, keep hop. It reads as scrambling, not sliding.
- **Clone army.** One pose per type, hundreds of copies. Cheap variation:
  X-flip by id hash, ±6% scale jitter, 3 pre-rendered tint variants, wobble
  phase (§7.2). No new art.
- **Edges touch the frame** on towers/grunt/ogre (bbox = full width): outline
  is clipped at the source edge. Trimming + padding in the cache pass (§5.2)
  gives the outline room; nothing to fix in the PNGs.

### 1.4 Current rendering problems (game.js draw path)

1. **Checkerboard ground** — every other cell filled `alt` at 0.55 alpha. This
   is the single ugliest thing on screen: a chessboard, not a meadow. Kill it;
   build grid appears only as a faint overlay during build phase (§4.6).
2. **No path.** `LANDSCAPES[].path` is defined and never drawn. The horde's
   route — the most important readable shape in the game — is invisible.
3. **Decor is 130 identical dots** (`STONES`) in the same colour on grass,
   sand, snow and swamp. Obstacles are flat lollipop circles (tree = 2
   circles + stick), water is a flat blue rectangle with a white line.
4. **Gate is flat code shapes + emoji text** ("🏰 CASTLE GATE"), top strip is
   a brown bar with emoji text. Both clash with the sprite art.
5. **Corpses** are uniform red ellipses, same size for goblin and ogre, rotated
   by `c.x` (position used as angle — effectively random, fine, but shape is
   a perfect ellipse = stamp look).
6. **`ctx.filter = "brightness(3)"`** for hit-flash: expensive per enemy and
   inconsistent across browsers. Replace with cached white-silhouette sprite.
7. **UI is slate-blue dashboard** (`#2c3646` / `#46566c` in test.html) with
   emoji buttons — modern app chrome around a fantasy field. §9 replaces it.
8. Shadows exist (good) but identical alpha/size logic for everything, drawn
   under a sprite whose anchor is off (§1.1), so they detach from bodies.

---

## 2. Art direction in one paragraph

A storybook battlefield seen from directly above: warm, slightly desaturated
earth — yellow-green meadow, ochre sand, blue-grey snow, mossy swamp — with a
worn dirt road showing where the horde actually flows. Structures sit on
stone/wood platforms with brass trim. Enemies are dark olive/brown shapes with
a near-black brown outline and a soft flat shadow, so the horde reads as a
dark river on a lighter field. Accents are rationed: banner red, amber orb,
frost pale blue, shaman feathers — one accent per special thing, never
decorative neon. UI is a wooden war-table: dark wood panels, parchment cards,
brass borders, ink-brown text. If you squint at 50% zoom you should still see:
field, road, platforms, dark horde, gate.

**Value plan (the readability contract):**
- Ground: mid-light (L ≈ 45–70%). Path: clearly different value from ground
  (darker on meadow/desert/snow, lighter on swamp).
- Enemies: dark (L ≈ 20–35%) + outline `#241a10`. They must be the darkest
  moving thing on screen.
- Towers: mid value with pale platform top — lighter than enemies, so the
  player's stuff reads "ours / static / safe".
- Obstacles: darker than ground, lighter than enemies, no outline (they are
  terrain, not units).

---

## 3. Palettes per landscape (exact hex)

Replace the `LANDSCAPES` colour fields with these. `shadow` is an rgba string
used for all contact shadows on that landscape.

### 3.1 Green Meadows (trees)
| role | hex | notes |
|---|---|---|
| ground | `#7aa24b` | warm yellow-green, lighter than current `#5d8a3c` |
| groundLight (patch) | `#86ad54` | large soft patches |
| groundDark (patch) | `#658c3e` | large soft patches |
| path | `#b08d57` | worn dirt |
| pathLight | `#c2a068` | path centre wear |
| pathEdge | `#8a6b3f` | path rim speckle |
| decorDark | `#527a36` | grass tuft shadow blades |
| decorLight | `#93ba5e` | grass tuft lit blades |
| flowerA / flowerB | `#e8e3b0` / `#d97b6c` | 2px dots, sparse |
| obstacle (canopy) | `#3e6e33` | tree main |
| obstacleLight | `#568a42` | canopy highlight clumps |
| obstacleDark | `#2f5527` | canopy shade clumps |
| trunk | `#6b4a2e` | |
| shadow | `rgba(38,48,20,0.30)` | green-brown |

### 3.2 Scorched Desert (rocks)
| role | hex | notes |
|---|---|---|
| ground | `#cfa96b` | ochre sand |
| groundLight | `#dbb878` | |
| groundDark | `#bd9455` | |
| path | `#a87c46` | trampled darker sand |
| pathLight | `#bc9054` | |
| pathEdge | `#8f6535` | |
| decorDark | `#a98a4e` | dry tufts |
| decorLight | `#e0c084` | sand ripple crests |
| crack | `#8a6a3c` | dry-earth cracks |
| obstacle (rock) | `#9a8a76` | |
| obstacleLight | `#b3a48c` | top facet |
| obstacleDark | `#776854` | side facet |
| bone | `#e6dcc0` | rare decor accent |
| shadow | `rgba(74,52,24,0.30)` | warm brown |

### 3.3 Frozen Fields (pines)
| role | hex | notes |
|---|---|---|
| ground | `#c3d3dc` | blue-grey snow (not white — enemies/towers need headroom) |
| groundLight | `#d6e2e9` | drift tops |
| groundDark | `#a9bfcc` | hollows |
| path | `#9db2c0` | trampled grey-blue snow |
| pathLight | `#b3c5d1` | |
| pathEdge | `#7e99ab` | |
| decorDark | `#8fa9ba` | drift shadow crescents |
| decorLight | `#eef4f6` | sparkle / fresh snow |
| ice | `#a8c8d8` | ice patches, flat |
| obstacle (pine) | `#33594c` | deep spruce |
| obstacleLight | `#47705f` | |
| obstacleDark | `#26453a` | |
| trunk | `#5d4630` | |
| shadow | `rgba(70,90,110,0.28)` | blue-grey, never black on snow |

### 3.4 Swamp Crossing (water)
| role | hex | notes |
|---|---|---|
| ground | `#55663f` | mossy olive — darkest ground, by design |
| groundLight | `#61734a` | |
| groundDark | `#435233` | |
| path | `#8a7350` | **pale mud — lighter than ground**, horde walks on the light strip |
| pathLight | `#9c8560` | |
| pathEdge | `#67543a` | |
| decorDark | `#3c4c2e` | moss clumps |
| decorLight | `#6a7d48` | reed / moss highlights |
| water | `#3d5f5a` | murky teal, flat |
| waterLight | `#527a70` | ripple arcs |
| waterRim | `#6d8a5e` | muddy bank edge |
| lily | `#5d7d43` | lily pads |
| obstacle | = water | obstacle type is water here |
| shadow | `rgba(24,32,18,0.34)` | darkest shadow, ground is dark |

### 3.5 Shared colours
| role | hex |
|---|---|
| sprite outline | `#241a10` (near-black brown; never pure black) |
| blood (fresh / dried) | `#7e2620` / `#5d1f1a` — dark, desaturated; bright red reads arcade |
| scorch | `#33261c` |
| banner red | `#9c3a2e` |
| brass | `#b08a3e`, light `#d9b45c`, dark `#7d5f28` |
| parchment | `#e8d5a8`, light `#f2e4c0`, dark edge `#c9ae76` |
| wood | `#5a3d24`, dark `#3d2817`, light plank `#6e4c2e` |
| ink (UI text on parchment) | `#2e2114` |
| stone (platforms/gate) | `#8d8578`, light `#a39a89`, dark `#6b6459`, mortar `#575046` |
| HP bar fill / bg | `#b03a30` / `rgba(20,14,8,0.65)` |
| gold coin | `#d9b45c` with `#7d5f28` rim |

---

## 4. Ground rendering — procedural, pre-rendered

### 4.1 Layer stack (offscreen canvases, all 480×800 unless noted)

1. `groundCanvas` — base + patches + speckle + decor. Rebuilt on landscape change.
2. `pathCanvas` — dirt road along the flow corridor + spawn apron + gate apron.
   Rebuilt on landscape change **and on every build/demolish** (cheap: a few
   hundred stamps; do it on the build action, never per frame).
3. `obstacleCanvas` — obstacles with shadows. Rebuilt on landscape change.
   (Water ripple animation is the only animated terrain: draw 1 arc per water
   cell per frame from a precomputed list, or skip animation — flat is fine.
   Budget: ≤40 arcs.)
4. Per frame: `drawImage(ground)`, `drawImage(path)`, corpses, `drawImage(obstacles)`
   — wait, towers/enemies must sort against trees: draw obstacles before
   structures/enemies; tree canopies overhanging a path cell will be under
   enemies, which is correct for top-down readability. Then structures,
   enemies (y-sorted), projectiles, particles, vignette bands (§8.2).
5. `vignetteCanvas` — stepped edge bands, pre-rendered once (§8.2).

Seeded RNG for all of it (mulberry32, seed = `1000 + landscape*777`) so a
landscape looks identical every visit and decor never reshuffles mid-game.
Decor placement must avoid: gate cells, spawn row, and (for tall decor) path
centre — sample positions, reject if the cell is on a traced route (§4.3) for
tufts/flowers; speckle can go anywhere.

### 4.2 Base + patches + speckle (all landscapes)

```
fill ground
40 large patches: ellipse rx 40–110, ry 26–70, random pos/rot,
  fill groundLight alpha 0.16 (20×) / groundDark alpha 0.14 (20×)
  -- overlapping flat ellipses = mottled field, no gradient
speckle: 2600 rects 2×2 or 3×2 px, colours [groundLight, groundDark, decorDark]
  alpha 0.25–0.5, random pos -- chunky grain; align to 2px grid for pixel feel
```
Alpha via `globalAlpha` per stamp batch: group stamps by colour+alpha bucket
(3 buckets) to limit state changes. Pre-render cost is irrelevant (<5ms).

### 4.3 The dirt path (flow corridor) — most important layer

Trace the routes the horde will actually take, using the existing BFS `flow`
field (distance-to-gate per cell):

```
routes: start cells (c,0) for c in [1,4,7,8,11,14]  (skip if flow<0)
  walk: from current cell, move to the 4-neighbour with smallest flow value
  (tie-break: seeded random among equals); stop at gate row; record centres.
  If a route merges into an earlier route's cells, keep stamping (overlap is
  fine, alpha builds up = more wear where traffic concentrates).
stamp along each route polyline every 7px:
  pass 1 (body):  circle r 21–26 (jitter), fill path, alpha 0.20
  pass 2 (centre wear): circle r 11–15, fill pathLight, alpha 0.16
  -- 6 routes × ~110 stamps × 2 passes ≈ 1300 circles, build-time only.
edge speckle: 500 dots 2–3px, pathEdge alpha 0.5, placed at route point +
  perpendicular offset ±(16–28px) -- ragged road edge, not a ribbon.
stones on path: 90 rects 3×2, obstacle/stone grey alpha 0.6.
spawn apron: stamps across row 0 full width (r 24, alpha 0.22) + darker
  trample band alpha 0.18 at y=GY..GY+18.
gate apron: fan of stamps from gate mouth widening into arena (r 26→14).
```
Because alpha accumulates, the main funnel through the player's maze becomes
the darkest/most-worn dirt — the maze *shows* its own solution. When the
player builds, re-trace and re-stamp `pathCanvas` from scratch (clear first).
Cap: if routes exceed ~900 stamps total (very long maze), increase stamp
spacing to 9px. Never stamp over obstacle cells (skip stamps whose centre cell
is an obstacle; the road should break around trees/rocks/water).

### 4.4 Per-landscape decor recipes (into groundCanvas, after speckle, before path)

Counts are for the 480×720 arena. All shapes flat fills / 2px strokes.

**Meadows**
- Grass tufts ×220: 3 blades each — lines from base (x,y) to (x−3,y−6),
  (x,y−8), (x+3,y−6), stroke decorDark 2px; overlay 1 blade decorLight.
  Reject if on route centre.
- Clover patches ×40: 3 circles r3 decorDark alpha 0.5 in a triangle.
- Flowers ×70: 2×2px dot flowerA (50) or flowerB (20) + 1px decorDark stem
  dot below. Sparse — flowers are seasoning, not confetti.
- Bare earth scuffs ×25: ellipse rx 8–16 ry 4–7, path colour alpha 0.18.

**Desert**
- Sand ripples ×90: arc (half-ellipse) rx 14–30 ry 4–6, stroke decorLight
  2px alpha 0.5, only bottom half (`arc(x,y,rx, 0.15π, 0.85π)` scaled).
- Cracks ×45: polyline of 3–5 segments, each 6–12px, random walk angle,
  stroke crack 1.5px alpha 0.55. Cluster in 6 crack-fields (pick 6 centres,
  scatter cracks within r60) — uniform cracks look like noise.
- Pebbles ×160: 3×2 rect obstacleLight/obstacleDark alpha 0.7.
- Dry tufts ×70: like grass tufts but decorDark `#a98a4e`, blades splayed
  wider (±5px), shorter (5px).
- Bones ×6: two 8×3 rounded rects crossed, bone colour alpha 0.8. Rare.

**Frozen**
- Snow drifts ×55: ellipse rx 24–60 ry 10–20 groundLight alpha 0.55, plus
  shadow crescent: same ellipse offset (+4,+5) decorDark alpha 0.35 drawn
  *first*, so only a bottom-right crescent shows. Flat, no gradient.
- Ice patches ×14: irregular polygon (6–8 pts, r 18–38), fill ice alpha 0.8,
  stroke decorLight 2px alpha 0.6; 2 crack lines inside, stroke `#eef4f6`
  1.5px alpha 0.7.
- Sparkle ×120: 2×2 rect decorLight alpha 0.9. (Static; twinkle is not worth
  per-frame cost.)
- Exposed rock ×30: 5×4 polygon obstacle grey `#8d8578` alpha 0.8.

**Swamp**
- Mud pools (non-blocking decor) ×30: ellipse rx 16–40 ry 8–18, fill water
  alpha 0.55, rim arc waterRim 2px alpha 0.5 on bottom half.
- Reeds ×160: 2–3 vertical lines h 8–13px, stroke decorLight 2px, slight
  lean; cluster near water/obstacle cells and pool edges (sample near them).
- Moss clumps ×90: 3 overlapping circles r4–7 decorDark alpha 0.5.
- Bubbles ×50: circle r2 stroke waterLight 1.5px alpha 0.6 on pools/water.

### 4.5 Obstacles (into obstacleCanvas; cell = 30px, centre cx,cy)

Every obstacle: contact shadow first — ellipse (cx+3, cy+11) rx 15 ry 6,
landscape shadow colour. Art may overhang the cell by ≤5px (canopy), but the
*base* must sit inside the cell so blocked space reads honestly.

- **Tree (meadows):** trunk rect (cx−3, cy+2, 6×10) trunk colour; canopy =
  5 circles: main r15 obstacle at (cx,cy−3); shade clumps r9 obstacleDark at
  (cx−8,cy+2), (cx+9,cy+3); light clumps r8 obstacleLight at (cx−5,cy−9),
  (cx+6,cy−7); 6 fruit/leaf dots 2px decorLight alpha 0.7. Adjacent tree
  cells: canopies overlap into a grove — good, keep.
- **Pine (frozen):** trunk rect (cx−2.5, cy+4, 5×8); canopy = 3 stacked
  spiky discs (star polygon, 10 points, alternating r / r×0.78):
  r15 obstacleDark at cy+2, r11.5 obstacle at cy−4, r8 obstacleLight at
  cy−9; snow cap circle r4.5 decorLight at (cx−2, cy−11); 4 snow dots on
  lower disc. Spiky silhouette distinguishes pine from round meadow tree.
- **Rock (desert):** polygon, 7 points around r13–15 (seeded per cell);
  fill obstacle; top facet = smaller offset polygon (scale 0.62, shift
  (−3,−4)) obstacleLight; bottom-right facet sliver obstacleDark;
  2 crack lines stroke crack 1.5px. Flat facets, no outline.
- **Water (swamp):** merge neighbours — fill the full cell water; then for
  each side whose neighbour is NOT water, draw bank edge: 4px band waterRim
  alpha 0.85 inside that edge + 2px decorLight alpha 0.35 line inside it.
  Per cell: 1 ripple arc (rx 7–10, stroke waterLight 2px alpha 0.5,
  seeded pos) + 25% chance lily pad (circle r5 lily, notch wedge cut with
  ground-colour triangle — or draw pad as arc 0.3π..1.9π filled). Water must
  look like one pond, not blue tiles: the neighbour-merge rule does that.

### 4.6 Build grid overlay (build phase only)

During `state==="build"` (and while a build tool is selected mid-wave), draw
over ground+path, under structures: cell lines stroke `rgba(46,33,20,0.14)`
1px; hovered/selected footprint fill `rgba(242,228,192,0.35)` + brass border
2px if placeable, `rgba(176,58,48,0.35)` + red border if not. Range ring for
selected tower: stroke brass alpha 0.8, 2px, dashed `[6,5]`; fill
`rgba(232,213,168,0.10)`. Grid disappears during wave — the field is a field,
not graph paper. This replaces the permanent checkerboard.

---

## 5. Sprite processing pipeline (load-time cache)

### 5.1 Trim + anchor
For each PNG: find alpha bbox, crop with 2px pad. Store content aspect.
All drawing positions refer to **content centre**; shadow sits at
`(x+2, y + contentH*0.36)`.

### 5.2 Pre-scale + outline (the small-size readability fix)
For each type, render cache canvases at **2× display size** (retina headroom,
still cheap: 15 sprites × ~3 variants × 128² ≈ nothing):

```
target content box (w,h) from §6  -> cache size (w*2 + 8, h*2 + 8) [outline pad]
1. silhouette: draw trimmed sprite scaled to (w*2,h*2) with smoothing ON;
   globalCompositeOperation='source-in'; fill outline #241a10.
2. stamp silhouette at 8 offsets (±2,0),(0,±2),(±2,±2)  [2px at 2× = 1px display;
   use ±3 for towers/boss = 1.5px display]
3. draw the sprite itself centred on top.
variants per enemy type: base, flipX, tintA, tintB (see 5.3) -> pick by id hash.
flash variant: silhouette filled #f2e4c0 (warm white, not blue-white), same stamps.
```
Draw with `drawImage(cache, x-w/2-2, y-h/2-2, w+4, h+4)` — 1:1 with the 2×
cache scaled by CSS/canvas transform. Set `imageSmoothingEnabled=true`
globally now; ground speckle is pre-rendered so nothing else needs nearest.

Outline weight: enemies 1px display, towers/boss/ogre 1.5px. Thicker turns
25px sprites into black blobs; thinner vanishes on snow. Outline colour is
warm brown-black so it belongs to the palette.

### 5.3 Tint variants (clone-breaking + warg/chief interim fixes)
Tint = draw sprite, then `source-atop` fill colour at alpha:
- variant A: `#6e4c2e` alpha 0.10 (warmer)
- variant B: `#3c4c2e` alpha 0.10 (greener)
- warg interim: `#4a4038` alpha 0.45 (kills the mint, reads grey-brown beast)
- chief interim: `#8a6b42` alpha 0.14 (lifts armour off black)
Apply tint before outline step. FlipX via negative-scale draw in cache pass.

---

## 6. Size hierarchy (content boxes, display px)

Cell = 30px. Enemies must overlap a bit in a horde (that's the fantasy) but
specials must be findable. Widths below are *content* widths after trim.

### 6.1 Enemies
| type | content w×h | vs grunt | read |
|---|---|---|---|
| goblin | 26×18 | 0.8× | swarm speck with ears; smallest |
| grunt | 32×30 | 1.0× | baseline orc |
| bomber | 30×32 | 1.0× | barrel silhouette + spark |
| orcarcher | 32×32 | 1.0× | grunt-sized, bow side |
| shield | 34×34 | 1.06× | round disc, chunkier than grunt (fixes §1.1) |
| shaman | 34×34 | 1.06× | feathers/skull above the mass |
| warg | 30×44 | tall | long body = speed read |
| ogre | 54×42 | 1.7× | mini-boss mass |
| chief | 76×58 | 2.4× | boss; spans 2.5 cells, correct |

Collision radius `r` stays as-is for gameplay; only art boxes change.
Scale jitter ±6% and flip by id hash (§7.2) — chief/ogre no jitter.

### 6.2 Towers — one footprint language
Footprint 2×2 = 60×60. Draw a **platform** first (code-drawn, per tower type),
then sprite content ≤58×58 centred (archer/frost/lightning round sprites
58×54; cannon 56×46; catapult 50×58). Platform recipes (cx,cy = footprint centre):
- Stone platform (cannon, frost): rounded rect 58×58 r8 fill stone `#8d8578`,
  inner rect 50×50 stone light, 4 corner rivets 3px brass dark, mortar lines:
  2 horizontal + 2 vertical strokes mortar 2px alpha 0.6.
- Wood platform (archer, catapult, lightning): rounded rect 58×58 r8 fill
  wood `#5a3d24`, planks: 4 horizontal bands alternating `#6e4c2e`/`#5a3d24`,
  plank seams stroke `#3d2817` 2px, brass corner brackets (L-shapes 8px).
- Platform shadow: ellipse (cx+3, cy+26) rx 30 ry 9 shadow colour, drawn
  before platform. Platform edge: stroke outline `#241a10` 2px alpha 0.55.
- Level pips: replace floating ★ text with 3 brass dots (r3, fill brass,
  stroke brass-dark 1px) along platform bottom edge; filled = level.
  Text stars at 12px over a busy field are noise.

### 6.3 Barricade
Content 32×24 (slight 1px overhang each side, honest for a 30px cell).
Orientation: if neighbours N/S are blocked (barricade/tower/obstacle) and
E/W are not → rotate 90°. Recompute on build/demolish for the 4 neighbours.
Shadow ellipse rx 15 ry 5. Damage state (if HP added later): tint variant
darker + 2 crack lines — spec now, implement when HP exists.

---

## 7. Enemies in motion, corpses, blood

### 7.1 Shadows (all units)
Flat ellipse, landscape shadow colour, offset (+2, +0.36×contentH),
rx = 0.42×contentW, ry = 0.16×contentW. **Batch:** begin one path, add all
enemy shadow ellipses, single fill — 300 ellipses, 1 fill call. No
`shadowBlur` anywhere (slow + gradient). Towers/obstacles: §6.2/§4.5.
Projectiles: small ellipse at ground pos (existing behaviour, keep, alpha 0.3).

### 7.2 Motion dressing (no new frames)
- Hop: keep squash/stretch but halve it (`scale 1±0.04`, lift ≤2px) — current
  values make 300 enemies jelly-wobble in sync-ish patterns; phase by id.
- Lean: `ctx.transform(1,0, clamp(vx,-40,40)*0.0016, 1, 0,0)` — skew by
  horizontal velocity, max ~0.06. Sells sideways movement for south-facing art.
- Flip: cache variant flipX chosen by sign of vx when |vx|>12, else by id hash
  (store per enemy, update at most every 0.3s to avoid flip-flapping in funnels).
- Slow tint: when slowed, draw frost-tint variant (`#a8c8d8` alpha 0.35
  source-atop cache) instead of the ❄️ emoji above the head. Emoji over units
  breaks the art style; tint + existing slow ring is enough.
- Hit flash: cached warm-white silhouette (§5.2), alpha 0.85, ≤60ms. No filter.

### 7.3 Special-enemy accents (code-drawn, flat, rationed)
- **Bomber fuse spark:** 3px diamond `#e8a33d` + 1.5px core `#f2e4c0` at
  barrel top offset (−2,−contentH/2−2), scale pulsing 0.8–1.3 at 6Hz by id
  phase; every ~0.4s emit 1 ember particle (2px, `#d97b3d`, rises 10px, fades).
  This is the "shoot this one first" signal.
- **Shaman heal ring:** keep, but thin (1.5px), colour `#7da95c` alpha ≤0.35,
  max radius = actual heal radius (honest telegraph), one ring not a pulse
  train. Add 3 small plus-signs (4px, `#a9c98a`) rising over healed allies,
  cap 12 on screen.
- **Chief:** HP bar 56×6 above head (bg + `#b03a30` fill + 1px outline),
  banner accent: two small banner-red triangles on poles at sprite shoulders
  is fiddly — instead a flat red ground ring under chief (ellipse stroke
  banner red 2.5px alpha 0.8, rx 40 ry 15) = "boss here" at horde scale.
  Ogre: HP bar 40×5 only when damaged. No HP bars on anything else, ever —
  300 bars is a spreadsheet, not a battle.
- **Frost tower aura:** replace expanding ring train with one static dashed
  range ring shown only when selected/placing (§4.6) + slow tint on enemies.
  Constant rings from every frost tower = visual noise at scale.

### 7.4 Corpses & blood
- Pool cap 140; oldest fade first. Life ~7s (alpha 0.55 → 0 over last 3s).
- Shape per corpse (seeded at death): 3 overlapping ellipses, main rx =
  0.45×contentW, offsets jitter ±5px, fill blood `#7e2620`; centre ellipse
  rx×0.55 fill dried `#5d1f1a`. Goblin pool ≈ 12px wide, ogre ≈ 26px, chief
  ≈ 40px + keep his sprite squashed (scaleY 0.45, dark tint alpha 0.5) for
  4s — boss death should leave a landmark.
- First 1.2s: draw the enemy sprite squashed flat (scaleY 0.4) alpha 0.45
  dark-tinted under the blood, then blood only. (Cache a dark variant per
  type; or reuse flash-silhouette cache filled blood-dark.)
- Bomber death: scorch star instead — 8-point star polygon r 16–22 fill
  scorch alpha 0.5 + blood centre. Cannon/catapult kills: blood + 4 dirt
  dots (pathEdge) scattered r≤14.
- On snow, blood alpha ×0.8 (snow drinks it visually; full alpha looks like
  jam). On swamp path, ×0.9. Never bright red, never glossy highlight.
- Draw corpses under obstacles/structures, over path. One path batch per
  alpha bucket (bucket alpha to 4 steps) to avoid 140 state changes.

---

## 8. Ambience, gate, spawn

### 8.1 Particles (flat, capped, landscape-flavoured)
One system, cap 28 alive, 2–3px shapes, alpha 0.5–0.8, slow drift + wrap:
- Meadows: pollen/leaf dots `#e8e3b0` / `#93ba5e`, drift right-down, sine sway.
- Desert: dust motes `#e0c084`, drift right, faster, alpha 0.4.
- Frozen: snowflakes `#eef4f6` 2–3px, fall 12–22px/s, sway. (Only landscape
  where particles fall *through* the battle — keep alpha ≤0.6 so horde wins.)
- Swamp: spores/fireflies `#c9d189` dots with alpha pulsing 0.2–0.7 (flat dot,
  no halo gradient; a 5px alpha-0.12 circle behind is the max "glow" allowed).
Kill particles during heavy waves if fps dips — first thing to shed.

### 8.2 Vignette without gradients
Pre-render stepped bands: stroke rounded-rect insets at 0/10/22px from arena
edge, lineWidth 10/12/14, stroke `rgba(36,26,16, alpha)` alpha 0.10/0.07/0.04.
Three flat steps read as vignette; zero gradient objects. Plus a top shadow
band under the spawn strip (rect h14 alpha 0.12) so enemies emerge from shade.
Do not vignette the UI bars — canvas only.

### 8.3 Spawn strip & gate (replace emoji text bars)
- **Spawn (top):** dark trampled band h=GY (40px): fill pathEdge-dark
  (`#6e5636` meadows; per-landscape = pathEdge), stamp dirt (§4.3 apron),
  scatter 14 stones/bones, broken palisade stubs along the top edge (wood
  rects 8×14, tilted ±0.1 rad, every ~34px with gaps). No text. The horde
  pouring out of a dark broken treeline/ridge reads instantly.
- **Gate (bottom centre, replaces drawGate):** stone wall segment 190×40 at
  arena bottom: fill stone, block lines (verticals every 24px, 1 horizontal),
  battlements 7 merlons 16×12 stone-light on top edge, two round towers
  (circles r20 stone, r14 stone-light top, cone roof = circle r15 banner-red
  dark `#7e2f26` with brass finial dot), gate arch: dark opening
  (`#241a10`) 52 wide × 34 tall with wooden doors (two rects wood, vertical
  plank lines, brass studs 2px grid), banner above arch: rect 30×20 banner
  red + brass border + simple brass tower glyph (rect+merlons, 3 shapes).
  Torches flanking arch: bracket + flame = two stacked teardrops
  (`#e8a33d` outer, `#f2e4c0` core) scale-flicker 0.9–1.1 at 7Hz + flat halo
  circle r16 alpha 0.10 `#e8a33d`. No emoji, no text on the gate.
  Wall extends past gate cells visually but blocked cells stay as designed —
  draw wall *behind* the last row's path apron so the road visibly enters it.

### 8.4 Projectiles & beams (restyle, keep mechanics)
- Arrow: 10px line `#e8dcc0` 2px + 3px fletching tick banner-red. Fine as-is
  with fletching added.
- Cannon/catapult ball: circle r6 `#2c313a` + 2px highlight dot offset (−2,−2)
  `#8d8578`; ground shadow ellipse (existing). Arc height 60px not 80 (80
  leaves the arena visually at top rows).
- Lightning beam: 2px core `#f2e4c0` + 4px under-stroke `#d9b45c` alpha 0.5,
  2-segment jitter (existing), life ≤90ms. Amber, not electric blue — brass
  lightning fits the palette and avoids neon.
- Splash impact: flat ring (stroke pathEdge/dirt 3px expanding r→splash,
  alpha 0.6→0) + 6 dirt dots ballistic. Pixelfx cartoon-pow is off-style
  (comic); blunt-hit/portal likewise. Recommend dropping pixelfx FX for
  Phase 1 flat shapes above; if kept, cap and recolour is not possible —
  drop. (Coordinator call; perf also improves.)

---

## 9. UI palette & treatment (DOM, replaces slate-blue)

| element | treatment |
|---|---|
| Page bg | `#241a10` (dark brown-black, field pops) |
| HUD bar | wood `#3d2817` bg, bottom border 3px brass-dark `#7d5f28`; text parchment `#f2e4c0`, bold, letter-spacing 0.5px; brass rivet dots at ends (radial dots via box-shadow or ::before circles — flat) |
| HUD values | gold = brass-light `#d9b45c`, lives = banner-red light `#d97b6c`, kills/wave parchment. Icons: small inline SVG/CSS shapes or sprite thumbs — **no emoji** (🪙❤️💀 read mobile-game, clash with art) |
| Build bar | wood `#3d2817` bg; buttons parchment `#e8d5a8`, ink text `#2e2114`, border 2px `#7d5f28`, radius 6px (chunky, not pill), flat — **no gradient, no shadow blur**; 2px offset solid shadow `box-shadow: 0 2px 0 #241a10` for tactility |
| Button icon | actual tower sprite thumbnail (from sprites.js data URI, 34×34, `image-rendering:auto`) above name+cost; cost with 8px brass coin dot (CSS circle) |
| Selected | bg brass-light `#d9b45c`, border ink `#2e2114` 2px, translateY(1px) |
| Can't afford | bg `#c9ae76`, text `#7d6a4a`, cost in `#9c3a2e`; sprite thumb grayscale(0.6) opacity 0.6 |
| Start/wave button | banner red `#9c3a2e` bg, parchment text, border 2px `#5d1f1a`, radius 6px; during wave: wood bg, parchment text (it's a counter, not a CTA) |
| Banner (wave/landscape) | parchment ribbon: bg `#e8d5a8`, ink text, top/bottom 3px brass-dark borders, slight rotate(−1deg); landscape name + "BUILD!" — no emoji prefix |
| Overlay (menu/game over) | `rgba(36,26,16,0.72)` flat scrim; title parchment serif (Georgia, bold, letterspaced), play button = start-button style, larger |
| Font | Georgia / 'Times New Roman' serif for titles+banner; system sans bold for numbers/buttons (legibility at 12px). No webfont download needed. |

Canvas text (damage numbers if added, level pips replaced §6.2): parchment
with 2px ink outline (`strokeText` then `fillText`), never bare white/yellow.

---

## 10. Performance budget (60fps, mid phone)

- Per frame draw calls: 3 layer blits + corpse batches (≤4) + obstacle blit
  (in layer stack) + platforms/sprites (structures ≤ ~40) + enemy shadows
  (1 batched fill) + enemies (≤ ~350 drawImage of pre-scaled caches) +
  projectiles/beams/particles (≤80 shapes) + vignette blit. ≈ 500 draw calls,
  all cheap. Fine.
- **Banned per frame:** `ctx.filter`, `shadowBlur`, creating gradients,
  `getImageData`, sorting with allocation (reuse array, sort in place),
  string-built colours in loops (precompute rgba strings per alpha bucket).
- Path/ground/obstacle re-render only on build/demolish/landscape change.
- Canvas internal 480×800; CSS scales to phone. Sprite caches at 2× display
  size keep edges clean on retina without a 960×1600 main canvas. If a future
  pass wants full retina, scale all layers ×1.5 and re-measure — not Phase 1.
- Enemy cap behaviour: if alive > 380, shed particles → corpse cap 80 →
  disable lean transform. Never shed outlines/shadows (readability core).

## 11. Implementation order

**P0 (the "visuals fixed" pass):**
1. Sprite cache: trim, anchor, pre-scale, outline, flip/tint/flash variants (§5).
2. Size hierarchy table (§6.1) + tower content ≤58 + platforms (§6.2).
3. Kill checkerboard; ground pre-render with patches/speckle/decor (§4.2, §4.4)
   + new palettes (§3).
4. Dirt path along flow routes, re-stamped on build (§4.3).
5. Obstacle art: tree/pine/rock/water-merge (§4.5).
6. UI re-skin: wood/parchment/brass, sprite thumbs, no emoji (§9).
7. Remove `ctx.filter` flash; batched shadows (§7.1–7.2).

**P1 (polish):** barricade rotation (§6.3), gate/spawn rebuild (§8.3),
corpse shapes (§7.4), accents (§7.3), particles + stepped vignette (§8.1–8.2),
build grid overlay (§4.6), projectile restyle + drop pixelfx (§8.4),
level pips (§6.2).

**Acceptance test:** screenshot each landscape at 150+ enemies alive, view at
50% size. Pass = road visible as a shape, horde reads as dark river on it,
shaman/bomber/chief findable in <2s, towers distinguishable by silhouette,
no checkerboard, no emoji, no blue UI. Then Gaurav's phone verdict.

## 12. Regeneration requests (coordinator decides — none done here)

1. **warg** — dark grey-brown wolf + rider with spear, top-down, chunky.
   (Interim tint §5.3.)
2. **goblin** — full small body, not head-only, ears kept. (Interim §6.1 box.)
3. Optional: **bomber** with barrel on back + big red band; **orcarcher**
   with bow held across body (bigger bow silhouette). Only if P0 screenshots
   still fail the find-it test.
Everything else is fixable in code with the existing PNGs.
