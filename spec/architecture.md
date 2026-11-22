# Architecture

## Stack

- **Expo SDK 56 + Expo Router + TypeScript (strict).** One codebase for the Android app and the
  secondary Chrome web target; EAS builds the `preview` APK. Same stack as the owner's Pocket Builder,
  so its proven on-device setup (Kotlin 2.3 pin, Firebase BoM pin) carries over.
- **React Native Firebase** (`app`, `app-check`, `auth`, `remote-config`) on Android; the **Firebase JS
  SDK** (`firebase/ai`, `app-check`, `auth`, `remote-config`) on web. Platform files (`*.native.ts`,
  `*.web.ts`) behind one interface per concern.
- **Local Expo module `modules/label-ai` (Kotlin, Android only):** Firebase AI Logic
  (`firebase-ai` + `firebase-ai-ondevice`) for `status`, `download`, `generate(target, …)` returning
  `{text, ranOn}` from `GenerateContentResponse.inferenceSource`; plus `recognizeText(imageUri)` using
  ML Kit Text Recognition (bundled Latin model, on device). Pocket Builder's module is the reference
  for the AI half; the code is written for this app.
- **expo-camera** for label photos and barcode scanning (EAN-13/UPC-A). **expo-sqlite** stores the
  medication list on Android; `localStorage` on web (web is a secondary demo target).
- **Jest** (jest-expo) for unit and component tests.

## Components

```
src/app/            Expo Router routes: welcome, index (home), meds, quick, check/{type,photo,barcode},
                    check/review, result, sources, settings
src/meds/           StoredMedication store (platform storage adapter), quick-check memory store,
                    lexicon search (bundled RxNorm data)
src/rules/          rule-table loader + validator, matcher (pure: ingredients × medications → flags)
src/ingredients/    deterministic splitter and synonym normaliser (the no-AI path)
src/extract/        "label text → ingredient names" pipeline: on-device → cloud (if allowed) → text search;
                    validates model output against the vocabulary; reports how it ran
src/ai/             AI adapter: native (modules/label-ai), web (firebase/ai hybrid), twin
src/ocr/            label photo → text (native ML Kit via modules/label-ai; web: unsupported)
src/dsld/           NIH DSLD barcode lookup adapter + twin
src/net/            the only fetch wrapper; refuses any request whose URL or body contains a current
                    medication name (defence in depth for constitution 1)
src/firebase/       init, App Check (mode by env), anonymous Auth, Remote Config with bundled defaults
src/ui/, src/theme/ shared components and design tokens
data/               interactions.json (curated, cited), rxnorm-lexicon.json (generated)
scripts/            structure checks, holdout guard, build-lexicon.mjs, check-rules.mjs
twins/              contracts for the AI and DSLD twins
```

## Pipeline

1. Input arrives as label text (typed, or OCR on device), or as DSLD ingredients (barcode).
2. `src/extract` asks the AI adapter to turn label text into ingredient names, with a fixed system
   instruction asking for JSON names as written (no vocabulary in the prompt). Output is parsed, and every
   name must be grounded in the label text (its words appear there after normalisation); ungrounded names
   are dropped. Names are normalised deterministically by `src/rules`; names not in the vocabulary are kept
   as "unrecognised", never guessed into it. A deterministic scan of the full label text for vocabulary
   terms is always unioned in, so a truncated or incomplete AI answer cannot lose a known ingredient.
   Route: on-device first; cloud only if Remote Config `cloud_fallback_enabled` and the on-device call
   failed or is unavailable; otherwise the deterministic splitter. The prompt holds label text only, and the
   privacy guard checks the whole prompt.
3. `src/rules` matches canonical ingredient names against the medications' RxNorm ingredients using
   the rule table. Pure code, on the phone, no AI, no network.
4. The result screen renders flags with their citations and the where-it-ran badges.

## External services and adapter boundaries

| Service | Used for | Adapter | Real or twin |
|---|---|---|---|
| Firebase AI Logic (Gemini Nano on device, Gemini cloud) | label text → ingredient names | `src/ai` | Real when a Firebase project is configured; **twin** (`twins/ai.md`) in development and judging until the owner's project exists |
| ML Kit Text Recognition | photo → text | `src/ocr` | Real (on device, no key) |
| NIH DSLD API (`api.ods.od.nih.gov/dsld/v9`) | barcode → product ingredients | `src/dsld` | Real (public, read-only); twin fixture for tests |
| Firebase App Check | protects AI Logic calls | `src/firebase` | Debug provider in dev and `preview` (owner accepts debug tokens); Play Integrity / reCAPTCHA Enterprise in production |
| Firebase Auth (anonymous) | per-install identity for AI Logic per-user rate limits | `src/firebase` | Real when configured |
| Firebase Remote Config | `cloud_model`, `cloud_fallback_enabled`, `dsld_lookup_enabled`, `disclaimer_text`, `ondevice_max_chars`, `rules_reviewed` | `src/firebase` | Real when configured; bundled defaults otherwise |

The adapter mode comes from `EXPO_PUBLIC_AI_MODE` (`firebase` | `twin`); a production build refuses
`twin` at startup.

## Auth model

Anonymous Firebase Auth only, so AI Logic can rate-limit per install. No user data is tied to the uid.
No Firestore database exists.

## Data

- Medications: on the phone only (SQLite table `medications`, generated `id` key). Schema version in
  a `meta` table; migrations are numbered functions. `allowBackup: false`.
- Rule table and lexicon: bundled JSON, versioned in the file; validated by `scripts/check-rules.mjs` in
  `check` (every rule has a verbatim quote, an https ODS or NCCIH URL, a date, known RxNorm ingredients).
- The lexicon is generated by `scripts/build-lexicon.mjs` from the public RxNav API (RxNorm Current
  Prescribable Content, no UMLS licence needed) and committed; the script is re-runnable.

## Where it runs (tier)

Android app distributed as an EAS `preview` APK, backed by the owner's own Firebase project (Spark
plan is enough: AI Logic with the Gemini Developer API, App Check, anonymous Auth, Remote Config). The
build target for this run is **ready to deploy**: every check green, the app running in the emulator
and on web against twins, a documented one-step path for the owner to add `google-services.json` and
the web config and build the preview APK. The real tier (on the owner's phone against the real project)
is reached only after the owner does that; the report will say which was proven.
