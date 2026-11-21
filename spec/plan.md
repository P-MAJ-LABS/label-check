# Plan

Every chunk brief carries spec/constitution.md, the spec sections named, and spec/design.md for UI.
Shared seams are created by chunk 0 so later chunks edit only their own files: every route exists as a
stub, shared types live in `src/types.ts`, and Remote Config keys and defaults in `src/firebase/config.ts`.

### 0. Foundation
Kind: foundation
Covers: architecture.md (stack, components); constitution 7-11
Footprint: package.json, app.config.ts, eas.json, tsconfig*.json, jest.config.js, eslint.config.js, babel/metro
config, plugins/*, scripts/* (structure kit, check-secrets), AGENTS.md, ARCHITECTURE.md, README.md, LICENSE
(Apache-2.0), .env.example, docs/**, src/types.ts, src/theme/*, src/ui/{Screen,Button,Banner}.tsx,
src/firebase/* (init, App Check by mode, anonymous Auth, Remote Config defaults, twin-mode guard), src/net/*,
src/app/_layout.tsx and a stub file for every route in architecture.md
Depends on: none
Verified by: `check` green; each gate proven to fail once; app boots on web (twin mode)

### 1. Rule table
Kind: trunk
Covers: product.md "The rule table"; done-list 6, 10 (data); constitution 2, 12
Footprint: data/interactions.json, scripts/check-rules.mjs, src/rules/*
Depends on: 0
Verified by: sources-screen, typed-check-vitamin-k, st-johns-wort-digoxin; unit tests for loader/validator/matcher
Note: curation reads ODS and NCCIH pages in the browser (orchestrator), quoting verbatim; RxClass class ids recorded.

### 2. Medication lexicon
Kind: trunk
Covers: done-list 2 (suggestions); data model MedicationLexicon
Footprint: scripts/build-lexicon.mjs, data/rxnorm-lexicon.json, src/meds/lexicon.ts(+test)
Depends on: 0
Verified by: add-medications; unit tests (prefix search speed, brand → generic)

### 3. My medications
Kind: trunk
Covers: done-list 2; flow 2; constitution 1, 7
Footprint: src/meds/store*.ts (+tests), src/meds/index.ts, src/app/meds.tsx, src/ui/MedSearch.tsx
Depends on: 0, 2
Verified by: add-medications, meds-persist-and-remove

### 4. Extraction pipeline and AI adapter
Kind: trunk
Covers: architecture.md "Pipeline" steps 1-2; done-list 3, 8, 11, 12; constitution 4, 5, 6; twins/ai.md
Footprint: src/ai/* (adapter, web hybrid, native binding, twin), src/ingredients/*, src/extract/* (+tests)
Depends on: 0, 1
Verified by: typed-check-vitamin-k, cloud-badge, ai-fallback-text-search

### 5. Native module (Android)
Kind: trunk
Covers: architecture.md stack (modules/label-ai); done-list 4 (OCR), 11 (status/download)
Footprint: modules/label-ai/** (Kotlin, expo-module.config.json, index.ts), tests/label-ai-contract.test.ts
Depends on: 0
Verified by: contract test; Android debug build compiles; photo-label-android (emulator/phone)

### 6. Check flow: type, review, result
Kind: leaf
Covers: done-list 3, 6, 7, 8; flows 5; design.md
Footprint: src/app/check/type.tsx, src/app/check/review.tsx, src/app/result.tsx, src/check/* (flow state),
src/ui/{FlagCard,RanOnBadge,DisclaimerFooter,IngredientEditor}.tsx, src/app/index.tsx (home)
Depends on: 1, 3, 4
Verified by: typed-check-vitamin-k, no-flags-never-safe, st-johns-wort-digoxin, first-impression, flag-wording

### 7. Barcode lookup
Kind: leaf
Covers: done-list 5; flow 4; twins/dsld.md
Footprint: src/dsld/* (+tests), src/app/check/barcode.tsx
Depends on: 6
Verified by: barcode-lookup, medication-privacy

### 8. Label photo
Kind: leaf
Covers: done-list 4; flow 3
Footprint: src/ocr/*, src/app/check/photo.tsx
Depends on: 5, 6
Verified by: photo-label-android

### 9. Quick check
Kind: leaf
Covers: done-list 9; flow 6
Footprint: src/meds/quick.ts (+test), src/app/quick.tsx
Depends on: 3, 6
Verified by: quick-check-not-saved

### 10. Welcome, sources, settings
Kind: leaf
Covers: done-list 1, 10, 11; flow 1
Footprint: src/app/welcome.tsx, src/app/sources.tsx, src/app/settings.tsx, src/onboarding/*
Depends on: 1, 4
Verified by: first-run-disclaimer, sources-screen, ai-fallback-text-search

### 11. Privacy proof
Kind: trunk
Covers: done-list 13; constitution 1, 5
Footprint: tests/privacy.test.ts, src/net/* (tightening only)
Depends on: 4, 7, 9
Verified by: medication-privacy

## Graph

- Wave 0: 0 (serial)
- Wave 1: 1, 2, 5 (disjoint)
- Wave 2: 3, 4
- Wave 3: 6, 10
- Wave 4: 7, 8, 9
- Wave 5: 11
- Then finish gates: full suite, break-it agents, quality sweep, security review, look-and-feel pass.

## Judging arrangement (this session cannot load the judge)

The judge agent definition loads only in a session started after it was committed. Builds run here;
each wave's scenarios are judged by a short-lived judging session started from here in this project,
which reports pass/fail and the gap as behaviour. A chunk is green only after that report and a skeptic.
