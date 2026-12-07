# Game2

Placeholder name for a **fresh game project** — Android & web. The previous project's design was scrapped at the owner's order; nothing of it carries over. This repo is a blank, working foundation waiting for a new design.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| App | Vite 8 + React 19 | Same proven stack as Idle Slapper — fast HMR, small bundles |
| Android | Capacitor 8 | Real APK/AAB (`com.game2.game`) from the web build |
| State / Save | localStorage (`src/game/save.js`) | Firebase cloud save plugs into the same shape later |
| Deploy (web) | Vercel | `vercel.json` committed; GitHub-connected deploys |
| Deploy (Android) | Play Console via AAB | `npm run build:bundle` |

## Run it

```bash
npm install
npm run dev        # web dev server
npm run build      # production build -> dist/
npm run cap:sync   # build + sync into android/
npm run build:apk  # debug APK (needs JDK 17+ / Android SDK on your PC)
```

## Structure

```
src/
  game/       config.js (blank — design lands here) • save.js
  screens/    TitleScreen • HubScreen
  components/ shared UI
  services/   nativeBridge.js (Capacitor)
  assets/     sprites/ + audio/
docs/         GAME_DESIGN.md (blank slate) • TECH_STACK.md • AGENTS_AND_SKILLS.md
```

## Status

v0.2.0 — blank foundation: stack, Android shell, hub shell, persistent save. No game design yet, by design.
