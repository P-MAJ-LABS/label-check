# Ledger

Mode: AUTONOMOUS. Tier target: ready to deploy (see spec/architecture.md, "Where it runs").
The ledger, not the conversation, is the state of the build.

## Phase
Phase 8 (finish gates) done. Sealed-suite judging: run 1 10/13 pass + panel 3-0 on both judgment scenarios;
after fixes all 12 web-judgeable scenarios pass (run 3 at a0c386d: no-flags-never-safe pass 9).
photo-label-android pass 8 on the emulator (run 4, 1948317). All 15 scenarios pass. Phase 9 walkthrough given 2026-11-22; on-device AI verified on the owner's phone. Build complete at tier: built and verified locally, not yet on real Firebase.
All chunks 0-13c green on main; 758 tests; real build (web export + Android debug APK) passed; emulator run passed.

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
| 0 | foundation | foundation | green | 0 | ca6490a; check re-run by orchestrator; 8 gate probes failed as expected |
| 1 | rule table | trunk | green | 1 | 9edfcaa + 16557cf + 81a6270 merged; 79 rules, 35 supplements; skeptic false negatives fixed with tests; insulin detemir/efsitora not in VA:HS501 (Levemir discontinued in US) |
| 2 | medication lexicon | trunk | green | 1 | eaab639 + fix 65a5fbe merged; 11,194 entries incl. 212 pack brands; 31 must-haves enforced by build and tests (proven to fail) |
| 5 | native module | trunk | green | 1 | 90326ea + rework 8d20f3d merged; skeptic findings fixed, 13 mutations caught; debug APK builds with no skipped tasks; judge: photo-label-android pending (chunk 8) |
| 3 | my medications | trunk | green | 2 | e68ece5 + fix 93989a4 merged; skeptic findings fixed (fail closed incl. AI prompt guard, safe logs, 3-letter minimum, net skips scheme+host, dedupe); browser walk not re-run after fix (judge will) |
| 4 | extraction + AI adapter | trunk | green | 2 | d13acd9 + rework e40f919 merged; grounding, full-text vocabulary scan, normalised guard, no vocabulary in prompts; 385 tests |
| 6 | check flow | leaf | green | 3 | db6415e + rework 37010a5 merged; 8 skeptic findings fixed with tests; browser pass of empty/unrecognised/hand-edit cases |
| 10 | welcome, sources, settings | leaf | green | 3 | 7b25e3b + rework 60559c2 merged; no protected-screen mount before ack (test proven to fail on old layout); cloud-aware wording; save-failure notice |
| 7 | barcode | leaf | green | 4 | 76bd107 + rework cc4c0ea merged; privacy held under skeptic; UPC-E expansion, focus-gated scanner, permission re-ask via whileSystemDialog, 30 s deadline + cancel; live DSLD re-run |
| 8 | label photo | leaf | green | 4 | 2b89b16 + rework fb6e3bc merged; skeptic findings fixed with mutation-checked tests; Android debug build compiles; not run on a device (photo-label-android needs the owner phone or emulator) |
| 9 | quick check | leaf | green | 4 | a58905b + rework 746c899 merged; privacy held under skeptic; whileSystemDialog pause; real-navigator tests mutation-checked; real tab-switch on web not yet observed (judge) |
| 12a | security hardening | trunk | green | 6 | d94bee4+4c92183 merged (9010802): analytics excluded + off, secret patterns, config allow-list (gemini-3.5-flash-lite default) and clamps, disclaimer versioning, blocked permissions; L3 parked |
| 12b | quality + photo cloud consent | leaf | green | 6 | 4d47aae merged; photo consent before cloud, src/camera hook, single amount stripper, dead exports gone, vacuous tests fixed; web run; Kotlin/Java compile ok (full APK blocked by path length in scratch) |
| 11 | privacy proof | trunk | green | 5 | c5f684d merged; 20 end-to-end tests on both platforms; mutation-proven (store registration off → 12 fail; prompt guard off → 12 fail); no hole found |
| 13a | rule-table integrity | trunk | green | 7 | adb41e0 merged; table 2026-11-21.4: 61 quotes gap-marked, drug coverage checked vs quote/brand/salt/class snapshots (8 classes captured live), every rule reaches Sources; old checker passed all 3 mutations, new one fails them |
| 13b | privacy guard, cross-tab, reading timeouts | trunk | green | 7 | 68209ab merged; two-tab leak test failed on old store, passes now; whole-word guard scanned against 10k lexicon terms; deadlines 20 s/30 s + cancel |
| 13c | barcode errors, display, storage messages | leaf | green | 7 | ffbbaf6 merged; 16 new tests fail on the old code; display-only sanitising (matching unchanged) |

## Decisions (engineering, made by the orchestrator)
- 2026-11-21 rule table: a rule exists for a (supplement, drug) pair only when the drug is listed under that
  supplement's "Interactions with Medications" section of the ODS Health Professional fact sheet, or named in
  the NCCIH herb page's safety section. Quote = the summary sentence plus the specific subsection sentence(s)
  naming the drug, verbatim. Why: a mechanical criterion, no judgement about which statements "count".
- 2026-11-21 ODS pages refuse non-browser HTTP clients (403); curation reads them in the built-in browser via
  same-origin fetch + DOMParser. Raw section text is committed in data/sources/ for audit.

- 2026-11-21 chunk 0: InteractionRule carries rxClassId (product.md rule-table section requires recording it). Twin mode makes no Firebase calls (ADR 0004). refs-hint hook not wired (not needed). @firebase/util postinstall left unapproved: app bundles and runs without it. .claude/launch.json "web-twin" committed for judging sessions.

- 2026-11-22 deps: pinned react-native-reanimated 4.3.1 / react-native-worklets 0.8.3 (Expo SDK 56 versions); npm had resolved 4.8.0/0.14.0 which fail Android builds on RN 0.85. Windows local Gradle builds need a short path (260-char CMake limit); EAS builds unaffected.

- 2026-11-22 chunk 3: stored medication ingredients are forbidden network terms too. When a medication's
  ingredient also appears on a label (e.g. niacin, potassium chloride), cloud extraction is refused and the check
  falls back to on-device or text search. Constitution 1 outranks constitution 5's allowance for ingredient names.
- 2026-11-22 Expo Router finds no routes when run from a worktree with a junctioned node_modules; judging and
  real runs happen in the main checkout.

- 2026-11-22 chunk 7: the live DSLD API finds a UPC only as its stored quoted phrase ("6 69439 85731 1") and its
  search hits carry no upcSku, so the adapter confirms each hit with GET /dsld/v9/label/<id>. The second request
  carries a DSLD label id from the answer, never user data: accepted (constitution 5: de-identified). UPC-E is not
  expanded to UPC-A (v2). twins/dsld.md updated to the live shape.
- 2026-11-22 judging: the app refuses to start a session from an automated turn, so the judging session is offered
  to the owner as a card once wave 4 lands.

## Parked for the owner
- BRIEF.md (owner's file) contains the local path C:\Users\<user>\... ; decide whether it ships in the public repo.
- Photo-to-cloud now asks first; the owner may prefer an app-wide "Allow cloud reading" setting instead.
- After the hackathon: unregister App Check debug tokens for the preview APK.
- decode-uri-component advisory (via expo-router → query-string): the only fixed version is ESM-only and breaks
  expo-router's URL parsing; the real fix is an Expo SDK upgrade (expo-router ≥ 58.0.13). Low risk (local DoS from
  a crafted deep link). Owner decides whether to upgrade after the hackathon.
- Injection text that literally prints a supplement name (e.g. "phylloquinone") still counts that name as on the label (grounded, and text search agrees). Erring toward an extra ask-your-pharmacist flag. The full-text scan also counts "magnesium" inside "magnesium stearate".
- Doses/timing inside verbatim source quotes (omega-3 "3–6 g/day", vitamin B6 "200 mg/day", vitamin E "400 IU/day",
  calcium/iron "within 4 hours", goldenseal "about 25 percent"). Orchestrator ruling meanwhile: quotes stay verbatim
  (ODS licence: unchanged), quoted and attributed; constitution 3 clarified to govern the app's own words. Owner may
  instead prefer dropping those rules or showing only the summary sentence.
- Estradiol is in the VA:HS200 "birth control pills" expansion (St. John's wort, chamomile) because an oral
  contraceptive contains it, so people on estradiol HRT also get that flag. Kept mechanically; owner or a
  pharmacist decides whether to remove it by hand.
- Contraceptive expansion leaves out ulipristal (Ella, emergency pill) via the hormone filter; and garlic's VA:BL110
  "anticoagulants" class includes antiplatelets eptifibatide/tirofiban. Both kept mechanical pending owner.
- "Other ingredients" excipients such as "calcium carbonate (coating)" are checked like actives (cautious extra
  flag); DGL still flags licorice (NCCIH notes glycyrrhizin-free products differ). v2 candidates.
- Vitamin D with thiazide diuretics covers only the three drugs its quote's brands name (chlorthalidone,
  indapamide, hydrochlorothiazide), recorded under VA:CV701; the class also has chlorothiazide and metolazone.
  Kept narrow per the "class-with-examples is not expanded" criterion; owner may widen it.
- Rule-table gaps: NCCIH names no specific drug for turmeric, Asian ginseng, melatonin, probiotics (no rules).
  Class-only statements without a clean public class were skipped (niacin/antidiabetes, chamomile & valerian/sedatives,
  echinacea/immunosuppressants, vitamin E/chemotherapy, ashwagandha). The no-flag message says the list is incomplete.

## Rule table supplements (chunk 1)
Vitamin K, calcium, magnesium, iron, zinc, potassium, vitamin E, vitamin D, vitamin A, vitamin B6, vitamin B12, folate,
niacin, vitamin C, omega-3, chromium, iodine, selenium, carnitine, thiamin, biotin (ODS); St. John's wort, ginkgo,
goldenseal, green tea, licorice, garlic, echinacea, cranberry, kava, coenzyme Q10, rhodiola, chamomile, yohimbe,
cinnamon (NCCIH).

## Finish gates
- 2026-11-22 code-quality sweep (read-only): before demo: unhandled permission rejections in src/dsld/scanner.native.tsx; two camera-permission flows (photo.tsx, scanner.native.tsx) to share one hook; amount stripper duplicated with different rules (src/ingredients/split.ts vs src/rules/vocabulary.ts). Later: duplicate download-failure sentence, dead CheckRequest type and CAMERA_* exports, two vacuous tests (build-config, sources-screen). Planned as chunk 12 (polish) after the security review.

- 2026-11-22 security review (read-only): no critical/high. M1 Firebase Analytics autolinked via remote-config
  (constitution 1) → disable collection (12a). M2 photo OCR text could reach the cloud unseen (a prescription bottle
  carries a patient name) → decided: a photo's text goes to the cloud only after the person confirms it (12b).
  Low: secret-scan patterns, Remote Config bounds/allow-list, acknowledgement tied to disclaimer version,
  decode-uri-component override, Android blockedPermissions (12a). History clean of secrets.

- 2026-11-22 chunk 11 notes: src/net does not refuse requests made before any store registers; safe because
  _layout opens the saved store at module load before any screen can make a request. "Read the source" links reveal
  to the browser which fact sheet was opened (public URL, no medication name) — product note for the owner.

- 2026-11-22 integration: npm run check green (657 tests); real build from main: web export OK, prebuild OK, gradle
  :app:assembleDebug BUILD SUCCESSFUL (107 MB APK, x86_64); placeholder google-services.json and android/ removed.
  The debug APK lists SYSTEM_ALERT_WINDOW from Expo's debug-only manifest (not in release). Break-it agents
  (hostile, unlucky, auditor) and an emulator run of the real APK in flight.

- 2026-11-22 break-it (hostile): CRITICAL web cross-tab staleness — a medication added in tab B is not forbidden in
  tab A (prompt leaked to cloud in twin, flag missed). HIGH substring matching: "Ery" matches "every" in the fixed
  system instruction → AI off with a false reason (also urea, RID, Alli, water, iron…). MEDIUM a saved "dsld"
  blocks the fixed DSLD URL path. MEDIUM-LOW bidi override in typed/DSLD text spoofs "safe"; emoji echo. LOW
  forward-nav RESET dev error; twin override only sticky after an AI call. → chunk 13 (break-it fixes).

- 2026-11-22 break-it (auditor): F1 61/79 quotes join non-adjacent sentences without "…" and order isn't
  checked; F2 no check that a rule's drugs are named in its quote or class; F3 no test that every rule renders on
  Sources → chunk 13a. F5 stale README/ARCHITECTURE fixed by orchestrator; F6 design.md now says quoted source
  advice stays unchanged. F7 one-line header splitter relies on the vocabulary scan (holds); "Vit. K" → 13a.
- 2026-11-22 emulator run of the real debug APK (twin mode): every flow worked, no crashes, SQLite persistence,
  permission re-ask, consent screen, real DSLD lookup, quick-check clears on background; 16k logcat lines contain
  no medication name. Issue: when a cloud answer has no ingredients the reason says it "couldn't be used" → 13b.
  The owner's physical phone was connected and was not touched.

- 2026-11-22 break-it (unlucky): HIGH network drop on one DSLD label fetch reported as "not found"; HIGH label
  reading has no timeout/cancel; MEDIUM blocked store shows "None saved yet" and blames the label; MEDIUM odd DSLD
  entries dropped silently; LOW SQLite-open failure advice can't work; LOW storage-full advice. Held: DSLD 30 s
  deadline and Cancel, disclaimer save failure, no-AI fallback, fail-closed result, reload mid-flow.
- Break-it fixes in flight: 13a (rule table integrity), 13b (privacy guard, cross-tab, reading timeouts),
  13c (barcode errors, display sanitising, storage messages).

- 2026-11-22 live re-check of break-it fixes (web): cross-tab leak, Ery false trip, dsld path block, bidi spoof,
  reading Cancel, unreadable-store wording all fixed in the running app.

- 2026-11-21 sealed-suite judging run 1 (main 506dfe1): 10 pass, 2 fail (no-flags-never-safe 5, sources-screen 8),
  1 not-run (photo-label-android). Panel (3 judges): first-impression and flag-wording pass 3-0.
- Run 2 (cdf3230): sources-screen pass 9; no-flags-never-safe fail 7. Owner decided (2026-11-21, "Yes, add it"):
  show "No interactions found in Label Check's list..." when no ingredient is recognised, alongside "nothing
  could be checked" and the not-safe line. Spec done-list 7 updated.
- Run 3 (a0c386d): no-flags-never-safe pass 9, no gap.
- Run 4 (1948317, debug APK on the emulator, twin mode): photo-label-android pass 8. Not shown: text read from a
  real photographed label, and on-device AI on the photo route (the emulator has neither). Photo not kept anywhere.

- 2026-11-22 owner's phone (Galaxy S26 Ultra SM-S948U1, Android 16, AICore present), owner-approved: debug APK of
  main (arm64) with a placeholder google-services.json, Metro in firebase mode. App Check, anonymous Auth and Remote
  Config failed on the placeholder key and blocked nothing (bundled defaults used). Owner photographed two real
  labels: ML Kit read them and Gemini Nano extracted on device (badge "Read on this phone"); grounding dropped 1 and 4
  model names not on the label. Measured on device: 147 input tokens, 72 decode steps, first token about 0.3 s,
  about 4.1 s decode at about 35 tokens/s. The vocabulary scan adds magnesium for a "Magnesium (as Magnesium
  Bisglycinate Chelate (TRAACS))" line even when the model splits it. No saved medication name in about 69,000 logcat
  lines. Cosmetic: a split bracket leaves a "Bisglycinate Chelate (TRAACS)" row; an OCR misread "(for colon." row.
  Not yet shown on the phone: real Firebase (cloud fallback, App Check, Remote Config), the EAS preview build.

## v2 list
