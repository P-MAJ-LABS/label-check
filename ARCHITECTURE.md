# Architecture

What owns what, as built. Structural facts (importer counts, dependencies, oversized files) are
generated in [docs/codebase-map.md](docs/codebase-map.md); this doc owns the meaning. Rules live in
[AGENTS.md](AGENTS.md). The target design is [spec/architecture.md](spec/architecture.md); modules
it names that are not listed here do not exist yet.

## Read these first (in order)

1. `src/app/_layout.tsx`: the composition root. Boots Firebase (or refuses to start), applies the
   theme, runs the first-run gate, mounts the route stack.
2. `src/firebase/index.ts`: startup, App Check by mode, anonymous Auth, Remote Config and the AI
   mode (`firebase` or `twin`).
3. `src/types.ts`: the shared data model every later module passes around.
4. `src/net/netFetch.ts`: the only way a request leaves the app.

## How startup flows

1. `src/app/_layout.tsx` loads → `bootFirebase()` decides the AI mode from `EXPO_PUBLIC_AI_MODE`.
   A release build in twin mode, an unknown mode, or a misconfigured Firebase setup returns a
   reason, and the layout shows it instead of the app.
2. Twin mode makes no Firebase call. In `firebase` mode, `startFirebase()` (platform file) starts App
   Check, or reports Firebase `off` when the build has no Firebase project (no
   `google-services.json` on Android, no `EXPO_PUBLIC_FIREBASE_*` on web).
3. After first render, `startServices()` asks for one App Check token, signs in anonymously and
   fetches Remote Config; each outcome is logged and none blocks the app. With Firebase off,
   `getConfig()` serves the bundled defaults.
4. `useFirstRunGate()` (src/onboarding) decides whether every route goes to `/welcome` first.

## Subsystem map

Every module under `src/` has a row here or its own `AGENTS.md`; the build checks it.

| Capability | Owner (canonical code) | Notes |
|---|---|---|
| Routes | `src/app/` | Expo Router. Every file is a route; each stub renders its title and names the chunk that fills it. Routes mount screens; they hold no business logic. |
| Firebase, App Check, Auth, Remote Config, AI mode | `src/firebase/` (entry `index.ts`; web-only door `webApp.ts`) | Platform pair `firebase.native.ts` (React Native Firebase) / `firebase.web.ts` (JS SDK). Remote Config keys and bundled defaults: `config.ts`. Does not own the AI adapter (chunk 4), which reads the mode from here. |
| Network requests | `src/net/` (entry `index.ts`) | `netFetch` refuses any request whose URL, headers or body contains a registered forbidden term (medication names). ESLint forbids `fetch` elsewhere. Does not know what the terms are: the medication stores register them. |
| First-run gate | `src/onboarding/` (entry `index.ts`) | `useFirstRunGate()`. A stub returning `done` until chunk 10; the layout already redirects on `show-welcome`. |
| Design tokens | `src/theme/` (entry `index.ts`) | Light default, dark per system. Every color, size and spacing comes from here. |
| Shared UI | `src/ui/` (entry `index.ts`) | `Screen`, `Button`, `Banner`. Feature components (flag cards, badges) belong to the chunks that need them. |
| Interaction rules, supplement vocabulary, matcher | `src/rules/` (entry `index.ts`); data `data/interactions.json`, audit text `data/sources/` | Loads and validates the bundled table (`validate.ts`, also run by `scripts/check-rules.mjs` in `check`, which adds the verbatim-quote and anchor checks against `data/sources/`). `getVocabulary()` / `normaliseLabelIngredient()` map label strings to canonical supplements (no guessing). `checkIngredients()` is the pure matcher: no network, AI or storage. Does not own how ingredients are extracted (chunk 4) or how flags are shown (chunk 6). |
| Shared data model | `src/types.ts` | `StoredMedication`, `LexiconEntry`, `InteractionRule`, `RanOn`, `ExtractedIngredients`, `CheckRequest`, `CheckFlag`, `CheckResult`. |
| Android build pins | `plugins/` | `withKotlinGradlePlugin.js` (Kotlin 2.3.20 compiler), `withFirebaseBom.js` (Firebase BoM 35.2.0), applied by `app.config.ts`. |
| Structure and coupling tests | `tests/` | Module seals and forbidden dependencies, platform SDK sides, routes, `.env.example`, build config. |
