# Tech Stack — Game2

Deliberately the **same proven stack as Idle Slapper (These Hands)** so every known fix, console step and build command carries over.

## Stack
- **Vite 8 + React 19** (JS, ESM) — `npm run dev / build / preview`
- **Capacitor 8** — Android shell. `capacitor.config.json`: appId `com.game2.game`, appName `Game2`, webDir `dist`, https scheme, splash + status bar configured, immersive landscape.
- **No single-HTML builds.** Everything is modules under `src/`; Vite code-splits `vendor` and `game-config` chunks (see `vite.config.js`).
- **Save**: `localStorage` via `src/game/save.js` with a versioned shape. Firebase Anonymous + Google link and Firestore mirroring can slot into this file later, exactly as in Idle Slapper — the save shape is already cloud-shaped (version, currencies, progress, settings, stats).
- **Audio (planned)**: WebAudio-synthesised SFX, no asset downloads, mute in Config.
- **Sprites (planned)**: generated sprite sheets in `src/assets/sprites/`, lazy-loaded (never preload-all — RAM lesson from These Hands). The `pixelcore` skill is also installed for computed-light pixel art work.

## Deployment
- **Web**: Vercel, GitHub-connected. `vercel.json` pins framework `vite`, build `npm run build`, output `dist`, SPA rewrite, immutable caching for `/assets/*`. Push to `main` → auto-deploy → check on phone.
- **Android**: `npm run cap:sync` then Android Studio, or `npm run build:apk` / `build:bundle`. Keystore lives **outside** the repo (standing rule).

## Verification rule (standing, from These Hands)
Before any PR is called done: serve the production build locally and click Title → Hub in a real browser. A phone-reported bug is only closed by the phone verdict after redeploy — never by a local measurement.
