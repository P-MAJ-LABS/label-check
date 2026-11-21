# Ledger

Mode: AUTONOMOUS. Tier target: ready to deploy (see spec/architecture.md, "Where it runs").
The ledger, not the conversation, is the state of the build.

## Phase
Phase 5 approved by the owner 2026-11-21 ("Approve, start building"). Phase 6/7 in progress.
Judge cannot load in the orchestrator session (agent added mid-session); judging runs in a separate session
started from here (spec/plan.md, "Judging arrangement").

## Data source decision (2026-11-21, owner approved)
NIH ODS Health Professional fact sheets (public domain; reproduce unchanged), NCCIH herb pages (public
domain), NIH DSLD API (barcode lookups), RxNorm Current Prescribable Content (bundled lexicon).
Rejected: MedlinePlus herbs (licensed from TRC), Natural Medicines, DrugBank, supp.ai, NLM interaction API.

## Owner's interview answers (2026-11-21, "Yes, all recommended")
1. Medications typed with on-phone RxNorm suggestions.
2. Quick check (staff) mode, never saved.
3. No Firestore; anonymous Auth + App Check; Remote Config for text and switches.
4. Look: calm pharmacy, white, one teal accent, amber flags, no red/green safety signals.
5. Firebase project not yet created: build with placeholders; owner drops in config later.

## Scenario index
| File | Kind | Covers |
|---|---|---|
| first-run-disclaimer.scenario.md | checkable | done-list 1; flow 1 |
| add-medications.scenario.md | checkable | done-list 2; flow 2 |
| meds-persist-and-remove.scenario.md | checkable | done-list 2 |
| typed-check-vitamin-k.scenario.md | checkable | done-list 3, 6, 8; flow 5; constitution 2, 3 |
| no-flags-never-safe.scenario.md | checkable | done-list 7; constitution 3 |
| st-johns-wort-digoxin.scenario.md | checkable | done-list 2, 6; rule table anchors |
| barcode-lookup.scenario.md | checkable | done-list 5; flow 4; constitution 5 |
| quick-check-not-saved.scenario.md | checkable | done-list 9; flow 6 |
| sources-screen.scenario.md | checkable | done-list 10; rule table; constitution 12 |
| ai-fallback-text-search.scenario.md | checkable | done-list 11, 12; constitution 6 |
| cloud-badge.scenario.md | checkable | done-list 8; constitution 4 |
| medication-privacy.scenario.md | checkable | done-list 13; constitution 1, 5 |
| photo-label-android.scenario.md | checkable | done-list 4; flow 3 (Android only) |
| first-impression.scenario.md | judgment | design.md |
| flag-wording.scenario.md | judgment | constitution 3; design.md tone |

## Wall probes
- 2026-11-21 builder probe: refused by the PreToolUse hook (hook is live).
- 2026-11-21 judge probe: "Agent type 'holdout-judge' not found" (definition added mid-session). Re-run in a new session.

## Chunks
| # | Name | Kind | Status | Wave | Notes |
|---|---|---|---|---|---|
| 0 | foundation | foundation | in-flight | 0 | |
| 1 | rule table | trunk | pending | 1 | |
| 2 | medication lexicon | trunk | pending | 1 | |
| 5 | native module | trunk | pending | 1 | |
| 3 | my medications | trunk | pending | 2 | |
| 4 | extraction + AI adapter | trunk | pending | 2 | |
| 6 | check flow | leaf | pending | 3 | |
| 10 | welcome, sources, settings | leaf | pending | 3 | |
| 7 | barcode | leaf | pending | 4 | |
| 8 | label photo | leaf | pending | 4 | |
| 9 | quick check | leaf | pending | 4 | |
| 11 | privacy proof | trunk | pending | 5 | |

## Decisions (engineering, made by the orchestrator)

## Parked for the owner

## v2 list
