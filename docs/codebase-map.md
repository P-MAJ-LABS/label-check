# Codebase map (generated — do not edit)

Regenerate with the map script; the build fails when this file is stale. Source roots: `src/`, `modules/`, `plugins/`.
This file owns the facts that drift. ARCHITECTURE.md owns the meaning.

**Definitions** — *Importers*: distinct non-test files outside the module that import it (static or dynamic). *Size*: S <250 · M <1k · L <3k · XL ≥3k non-test code lines (comments and blank lines are free). *Oversized*: non-test files over 400 code lines, and functions (`file#function`) over 100 of their own.

**Totals:** 16 modules · 0 with no importer · 102 non-test source files · 3 loose files at the source root · 0 oversized · 3 nearing the size cap · 0 names declared in more than one root · 11 names exported from more than one file.

## Modules

| Module | Importers | Files | Size | Oversized |
|---|--:|--:|:--:|--:|
| `src/theme/` | 22 | 2 | S |  |
| `src/ui/` | 13 | 10 | M |  |
| `src/firebase/` | 9 | 11 | M |  |
| `src/meds/` | 9 | 7 | M |  |
| `src/check/` | 7 | 5 | S |  |
| `src/ingredients/` | 7 | 3 | S |  |
| `src/rules/` | 6 | 7 | M |  |
| `src/net/` | 4 | 2 | S |  |
| `src/ai/` | 3 | 7 | M |  |
| `src/camera/` | 3 | 3 | S |  |
| `modules/label-ai/` *(entrypoint)* | 2 | 4 | M |  |
| `src/onboarding/` | 2 | 5 | S |  |
| `src/dsld/` | 1 | 10 | M |  |
| `src/extract/` | 1 | 6 | M |  |
| `src/ocr/` | 1 | 5 | S |  |
| `src/app/` *(entrypoint)* | 0 | 12 | L |  |

## Module dependencies

Which modules each module imports from. A new entry here is a new coupling — review it.

| Module | Depends on |
|---|---|
| `src/theme/` | — |
| `src/ui/` | `src/ingredients/`, `src/meds/`, `src/rules/`, `src/theme/` |
| `src/firebase/` | — |
| `src/meds/` | `src/net/` |
| `src/check/` | `src/extract/`, `src/meds/`, `src/rules/` |
| `src/ingredients/` | — |
| `src/rules/` | `src/ingredients/` |
| `src/net/` | — |
| `src/ai/` | `modules/label-ai/`, `src/firebase/`, `src/ingredients/`, `src/net/` |
| `src/camera/` | — |
| `modules/label-ai/` | — |
| `src/onboarding/` | `src/firebase/` |
| `src/dsld/` | `src/camera/`, `src/check/`, `src/firebase/`, `src/net/`, `src/rules/`, `src/theme/`, `src/ui/` |
| `src/extract/` | `src/ai/`, `src/firebase/`, `src/ingredients/`, `src/rules/` |
| `src/ocr/` | `modules/label-ai/` |
| `src/app/` | `src/ai/`, `src/camera/`, `src/check/`, `src/dsld/`, `src/firebase/`, `src/ingredients/`, `src/meds/`, `src/ocr/`, `src/onboarding/`, `src/rules/`, `src/theme/`, `src/ui/` |

## Module cycles

Modules that reach each other through imports. They can't be changed or tested apart; break a new cycle rather than extend it.

None.

## No live importer

None.

## Oversized

Over a size cap: the size check fails unless its ratchet lists them at their recorded size.

None.

## Nearing the size cap

In the warning band (a file over 320 code lines, a function over 60), largest first. Before adding to one, find the job that grew and move it to a module named after that job; comments are free, so never cut them to fit.

- `src/app/check/photo.tsx#TakePhoto` — 80+ own code lines (cap 100)
- `src/app/check/barcode.tsx#ScanBarcodeRoute` — 60+ own code lines (cap 100)
- `src/ui/MedSearch.tsx#MedSearch` — 60+ own code lines (cap 100)

## Declared in more than one root

The same name declared in two source roots is usually one job implemented twice. A *shadow* re-declares a name the canonical root exports (it should be an import); a *duplicate* is exported from two other roots (one of them should own it). check-canonical fails on a new one.

None.

## Exported from more than one file

The same name exported from two files of one root: one owner and imports, or two jobs that need names saying how they differ. check-canonical fails on a new one and on a new copy of a listed one.

- `BarcodeScanner` — 2 files in `src/`
- `backend` — 2 files in `src/`
- `canReadPhotos` — 2 files in `src/`
- `checkAppCheckToken` — 2 files in `src/`
- `fetchRemoteConfig` — 2 files in `src/`
- `firebaseReady` — 2 files in `src/`
- `openAcknowledgementStorage` — 2 files in `src/`
- `openMedicationBackend` — 2 files in `src/`
- `readPhotoText` — 2 files in `src/`
- `signInAnonymous` — 2 files in `src/`
- `startFirebase` — 2 files in `src/`

## Comments that say one place copies another

"Mirrors X", "same as", "keep in sync": a coupling written down instead of tested. Each is a candidate for a shared module or a test.

- `src/meds/storeTypes.ts`
