# AGENTS.md — rules for anyone changing this repo

Read first: [ARCHITECTURE.md](ARCHITECTURE.md) (what owns what) and
[docs/codebase-map.md](docs/codebase-map.md) (generated: modules, importers, dependencies,
oversized files). When a number in prose disagrees with the map, the map wins. The product is
specified in `spec/` (`constitution.md`, `product.md`, `architecture.md`, `design.md`, `plan.md`).

**The scenario suite is sealed; build from `spec/`.** Only the judge agent reads it. If a scenario
seems wrong, say so and let the owner decide. Never touch `scripts/holdout-guard.mjs`.

## Commands

| Task | Command |
|---|---|
| Full check (run before saying "done") | `npm run check` (secrets, typecheck both platforms, lint, tests, structure) |
| Tests | `npm test` |
| Web, local (twin mode by default) | `npm run web` |
| Web release bundle (structure, typecheck, `expo export -p web --clear`; `--clear` so env changes are inlined) | `npm run build` |
| Android APK (EAS `preview` profile only) | `npm run build:android` |
| Regenerate the map after adding/moving modules | `npm run docs:map` |
| Who depends on a module | `npm run deps -- src/<module>` |
| Who uses a function, class, type or member | `npm run refs -- <Name>` (or `<Class.member>`, `<file>#<Name>`) |
| How far a change reaches, and the tests to run | `npm run refs -- <Name> --depth 2`, `npm run deps -- <path> --depth 2` |

## Layout

| Path | Holds | Rules |
|---|---|---|
| `src/<module>/` | one capability per module | public surface = `index.ts`; outside code imports nothing else (sealed) |
| `src/app/` | Expo Router routes | every file is a route; routes mount screens, no business logic |
| `src/types.ts` | the shared data model | types passed between modules live here; private shapes stay in their module |
| `plugins/` | Expo config plugins (Android build pins) | applied by `app.config.ts` |
| `tests/` | structure and coupling tests | unit tests sit beside their code as `*.test.ts(x)` |
| `docs/adr/` | decisions and why | add one when you pick between real alternatives |
| `docs/history/` | finished plans, logs | read-only record; never cite as current |

## Constitution rules that govern code (`spec/constitution.md`)

1. The medication list never leaves the phone: no request, prompt, log, crash report, Remote Config
   or Firestore value contains a medication name. Requests go through `netFetch` (`src/net`) only.
2. Interaction flags come only from the cited rule table (data/interactions.json, chunk 1); the model extracts names, never judges.
3. Never diagnose, never reassure: no "safe", no doses, no green checks; flags say "Ask your pharmacist about …".
4. Every AI result carries `ranOn` from the SDK's reported inference source, never assumed.
5. Cloud calls carry label text, ingredient names or a barcode only, through one adapter per service.
   No Firebase call before `await firebaseReady()`; every Firebase call is covered by App Check.
6. The app works without AI (typed check by text search). Errors are sentences the person can act on.
7. Records are keyed by generated IDs. Auth is anonymous only; no email, phone or name.
8. No secrets in the repo: `google-services.json`, `.env*`, tokens and keystores are git-ignored;
   every variable is documented in `.env.example`.
9. Light theme by default; dark follows the system. 10. Size caps (below).
11. Phone builds use the EAS `preview` profile only. Agents never deploy, push or publish.
12. Licensed data only (NIH ODS, NCCIH, NIH DSLD, RxNorm), credited on the Sources screen and README.

## Code rules

- **Size caps, in code lines: 400 per file, 100 per function.** Comment and blank lines are free; a nested function counts for itself. Warnings start at 320 / 60 and are listed in the map under "Nearing the size cap"; they never fail. Enforced by `npm run check:structure`.
  - Why: an agent finds its way by reading a whole file or function; past the cap it is almost always doing a second job.
  - Near or over a cap: find the job that grew and move it into a module (or function) named after that job. Never delete comments to fit, and never name a split, a file or a commit after the limit.
- **One responsibility per file and per module.** A new capability gets its own module and an ARCHITECTURE.md row.
- **Import a module through its public entry.** Need an internal? Export it from `index.ts`. Enforced by `tests/module-seals.test.ts`.
- **Platform services are adapter pairs** `x.native.ts` / `x.web.ts`; callers import the suffix-less name. React Native Firebase only in `*.native.ts`; the Firebase JS SDK only in `*.web.ts` and `src/firebase/webApp.ts`. A new pair's exported names get a noted line in `.canonical-drift`.
- **No direct `fetch`.** ESLint fails on `fetch` outside `src/net`.
- **No type escapes:** no `any`, no `@ts-ignore`, no non-null `!` (lint errors). Narrow instead.
- **No swallowed errors.** A caught error is returned as a value the caller must handle, shown to the person, or logged with `console.warn`/`console.error` and a reason. Never log a medication name.
- **Styles come from `useTheme()`.** No color, size or font literal in a screen.
- **Extend the existing owner.** Find it in ARCHITECTURE.md; run `npm run refs -- <Name>` before naming a function. `npm run check:structure` fails on a name exported from two files.

## Coupling rules

If two places must change together, a test fails when only one does. Never write "remember to
also update X"; write the test and list it here.

- Imports → `docs/codebase-map.md` → map freshness; `tests/module-seals.test.ts` (seals; forbidden direct imports: `rules` never reaches network or AI, `meds` never reaches Firebase or AI, `net` and `firebase` import no feature)
- Platform pairs and SDK sides → the `.native` / `.web` suffix → `tests/platform-boundaries.test.ts`
- Routes → `spec/architecture.md` "Components" → `tests/routes.test.ts`
- Remote Config parameter names → `CONFIG_DEFAULTS` in `src/firebase/config.ts` → `src/firebase/config.test.ts`; `ConfigValues` makes a new key fail to compile until parsed. Console names are matched by hand.
- Environment variables → `.env.example` → `tests/env-example.test.ts` (`PLANNED` lists names a later chunk reads; that chunk removes its line)
- Native module strings (JS ↔ Kotlin: module, event, statuses, targets, error codes, result keys, function parameters) → `modules/label-ai/index.ts` and its Kotlin `Contract` → `tests/label-ai-contract.test.ts`
- EAS profiles, Android backup, `google-services.json` ignored, no Analytics (`react-native.config.js`, `firebase.json`), blocked Android permissions → `tests/build-config.test.ts`
- Secrets → none in tracked files → `npm run check:secrets` (part of `check`); its patterns → `tests/check-secrets.test.ts`
- Constitution 1 (no medication name in any request, AI prompt or log) → every network path (`netFetch` only), every SDK-backed adapter and src/ai's prompt guard → `tests/privacy.test.ts` (end to end over the real stores, net, AI adapter, extract and DSLD; a new network path or SDK adapter must be listed there)

## Growing the repo

- New module → a row in ARCHITECTURE.md (what it owns, what it does not), then `npm run docs:map`. The owner check fails the build until it has one.
- A module gains outside importers → a seal row in `tests/module-seals.test.ts`.
- A decision between real alternatives → `docs/adr/NNNN-<slug>.md`.
- Commits name what moved and why, never the size rule. Never push; never deploy (the owner deploys).

## When in doubt

Ask. Don't guess at product, money, security or taste calls; park them for the owner.
