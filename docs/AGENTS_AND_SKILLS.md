# Agents & Skills — Game2

## Skills installed and used for this project
From the shared library (`~/workspace/custom-skills/`, 295+ skills):

| Area | Skills |
|---|---|
| Process / CCGS | `ccgs-*` suite — brainstorm, quick-design, create-architecture, design-system, dev-story, balance-check, code-review, smoke-check, playtest-report, sprint-plan |
| Game design | `game-feel` (juice), `game-ai`, `game-ui-ux`, `game-ui-mobile-friendly-design`, `mm-game-architecture`, `mm-agent-game-designer` |
| Art / sprites | `pixelcore` (lit pixel art from primitives + WebGL2 light engine — no sprite sheets), `generate2dsprite`, `create-game-assets`, `build-hybrid-game-assets`, `generated_sprite_review` (one unit at a time, self-review, strip white → transparent), `game-ui-sprite-sheet-splitter` |
| Audio | `audio-design`, `ccgs-team-audio` |
| QA | `ccgs-smoke-check`, `ccgs-playtest-report`, `ccgs-team-qa`, `test-playable-web-games` (Playwright click-through before every PR) |
| Teams (agent roles) | `ccgs-team-combat`, `ccgs-team-level`, `ccgs-team-ui`, `ccgs-team-polish`, `ccgs-team-release`, `mm-agent-game-dev` |

## Agent working agreements (carried from Idle Slapper)
1. **Options first for visuals** — UI changes, logos, new sprites: present 2–3 options, Gaurav picks. Never merge a visual on a guess.
2. **Verify before PR** — local production build + real-browser click-through before raising any PR. He merges and redeploys himself.
3. **Phone is the judge** — Android result matters, web is only the test bench. A fix is a candidate until his phone confirms it.
4. **Not "AI coded"** — real framework structure, proper game design, complete sprite sets (walk/attack/die) where sprites are used. No stitched single-file prototypes.
5. **Numbers reconciled** — balance numbers come from `src/game/config.js` only; no invented multipliers presented as final.
6. **Sprites**: generate on solid white → strip to transparent → self-review → deliver one unit at a time. (Pixelcore-built art follows its own computed-light method instead.)
