# Product: Label Check

## Summary

Label Check helps a nutrition-store customer, or the staff member helping them, find out whether a
supplement contains an ingredient that a trusted public source says can interact with a medication they
take. The person keeps their medication list on their own phone. They scan a supplement label with the
camera, scan its barcode, or type its ingredients. The phone reads the label with an on-device model
(Gemini Nano through Firebase AI Logic hybrid inference), turns it into a list of ingredients, and checks
those against the person's medications using a cited rule table built from NIH Office of Dietary
Supplements (ODS) and NCCIH public-domain fact sheets. Each match is shown as "Ask your pharmacist
about …" with the source's own sentence and link. The app never diagnoses and never says a product is
safe. The medication list never leaves the phone; the cloud only ever sees label text or a barcode.

## Primary user and job

- **Customer** (primary): an adult who takes one or more prescription or over-the-counter medicines and
  is choosing a supplement in the owner's shop or at home. Job: "Before I buy this, tell me if there's
  something I should ask my pharmacist about."
- **Staff member** (secondary): helps a customer at the counter on the staff member's own phone. Job:
  "Check this label against what the customer tells me they take, without keeping their medicines on my
  phone." (Quick check mode.)

## Done-list

Each item is checkable on the running app.

1. **First run:** a disclaimer screen explains what the app does and does not do (not medical advice,
   list incomplete, never says safe, ask a pharmacist) and must be acknowledged once before use. The
   disclaimer text comes from Remote Config with a bundled default.
2. **My medications:** the person adds a medication by typing; suggestions come from a list bundled in
   the app (RxNorm prescribable drug names, generic and brand), searched on the phone with no network.
   Choosing a brand stores its active ingredient(s) too (e.g. a brand of warfarin stores warfarin). A name
   not in the list can be saved, marked "not recognised: can't be checked". Medications can be removed,
   and "Remove all" (with a confirm) clears them. The list survives an app restart.
3. **Check by typing:** the person types or pastes an ingredient list and gets a result.
4. **Check by label photo (Android):** the person photographs a label; text is read on the phone; the
   model turns it into ingredient names; the person sees the extracted list, can edit it (add, remove,
   fix a name), then runs the check.
5. **Check by barcode:** the person scans a barcode (Android camera) or types the barcode number (any
   platform). The app looks the product up in the NIH Dietary Supplement Label Database (DSLD), sending
   only the barcode number, and shows the product name and ingredients for confirmation. Not found →
   says so and offers photo or typing instead.
6. **Result with flags:** for each rule that matches a label ingredient and a stored medication, one
   amber card: "Ask your pharmacist about taking <supplement ingredient> with <medication>", the source
   sentence verbatim in quotation marks, the source name (e.g. "NIH Office of Dietary Supplements,
   Vitamin K fact sheet"), a link that opens the source page, and "retrieved <date>". Cards are ordered
   by medication, then ingredient. The result also lists which label ingredients were checked and which
   were not recognised.
7. **Result with no flags:** reads "No interactions found in Label Check's list for these ingredients
   and your medications", followed by "This list is not complete. It does not mean this product is safe
   for you. Ask your pharmacist." Never a check mark, never green, never "safe". The "No interactions
   found" sentence appears whenever at least one saved medication can be checked; if no label ingredient
   is recognised it is followed by a plain "None of these ingredients are in Label Check's list, so nothing
   could be checked" (owner decision, 2026-11-21). If no medication can be checked, the result says so
   instead of "No interactions found". Every result without a flag ends with "This list is not complete.
   It does not mean this product is safe for you. Ask your pharmacist."
8. **Where it ran:** every step that used AI shows a badge: "Read on this phone" or "Read in Google's
   cloud", taken from the SDK's reported inference source. Steps without AI say "Matched by text search
   (no AI)" or "From NIH label database".
9. **Quick check (staff) mode:** a separate entry point where medications are entered for one check
   only. They are held in memory, never written to storage, and are cleared when the person leaves quick
   check or the app goes to the background. The screen says so.
10. **Sources screen:** lists every rule in the table with its source sentence, link and retrieval date,
    the rule-table version, and credits for ODS, NCCIH, DSLD and RxNorm with their reuse terms.
11. **On-device model status:** a settings row shows whether the on-device model is ready, downloadable,
    downloading (with progress) or unavailable, and lets the person start the download. When it is
    unavailable, label reading uses the cloud if Remote Config allows it, otherwise text search.
12. **Graceful failure:** with no network and no on-device model, a typed check still works by text
    search; a photo check says the label can't be read right now and offers typing; every error is a
    sentence the person can act on.
13. **Privacy guarantee:** no network request and no cloud prompt ever contains a stored or quick-check
    medication name (proved by a test over the adapters).

## Core flows

### Flow 1: First run
1. Open app → disclaimer screen. 2. Tap "I understand" → home. Next launch goes straight to home.

### Flow 2: Add medications
1. Home → "My medications" → "Add". 2. Type "warf" → suggestions include "warfarin" within 300 ms, no
   network. 3. Tap it → listed. 4. Type a brand name → suggestion shows "Brand (generic)" → tap → listed
   with its generic. 5. Type "zzqx" → "Save as unrecognised" → listed with the not-recognised tag.

### Flow 3: Check a label by photo
1. Home → "Scan label" → camera. 2. Take photo → "Reading label…" → extracted ingredient list with a
   where-it-ran badge. 3. Edit if needed → "Check". 4. Result screen (flows into done-list 6/7).
   If the phone cannot read the label itself, the recognised text is shown first and goes to Google's cloud
   only after the person taps "Send to Google's cloud" (a photo may hold a name, e.g. a pharmacy sticker);
   they can instead use text search (no AI) or edit the text first.

### Flow 4: Check by barcode
1. Home → "Scan barcode" (or type number). 2. "Looking up…" → product name + ingredients, badge "From NIH
   label database" → "Check". Not found → message plus "Scan label instead" and "Type ingredients".

### Flow 5: Check by typing
1. Home → "Type ingredients" → paste text → "Check". The text is split into ingredients (on-device
   model if ready, otherwise cloud if allowed, otherwise deterministic text search), shown for editing,
   then checked.

### Flow 6: Quick check
1. Home → "Quick check for someone else". 2. Add medications (same search) → banner "Not saved. Cleared
   when you leave." 3. Check a label by any method. 4. Leave → medications gone.

## Data model

- **StoredMedication** (on phone only): `id` (generated), `displayName`, `rxcui` (nullable),
  `ingredients` (RxNorm ingredient names, lower case; empty when not recognised), `addedAt`.
- **MedicationLexicon** (bundled, read-only): RxNorm prescribable names → `{rxcui, name, kind: generic |
  brand, ingredients[]}`.
- **InteractionRule** (bundled, read-only, versioned): `id`, `supplement` (canonical ingredient name),
  `supplementSynonyms[]`, `drugIngredients[]` (RxNorm ingredient names), `drugClassLabel` (the source's
  own words, e.g. "warfarin and other anticoagulants"), `sourceQuote` (verbatim), `sourceTitle`,
  `sourceUrl`, `retrieved` (date), `publisher` (ODS | NCCIH).
- **CheckRequest** (in memory): ingredients (strings), how they were obtained, where AI ran.
- **CheckResult** (in memory, never stored): matched flags, recognised and unrecognised ingredients.
- Nothing about checks is stored or sent. There is no check history in v1.

## The rule table (`data/interactions.json`)

- **Sources:** the "Interactions with Medications" sections of NIH ODS Health Professional fact sheets
  (via the ODS API or page) and the safety sections of NCCIH herb pages. Nothing else.
- **One rule per source statement.** `sourceQuote` is the source's sentence(s) copied exactly, whitespace
  aside. The quote must name the supplement's interaction with the drug(s) in the rule.
- **Which drugs a rule covers:** drugs the quote names explicitly (e.g. NCCIH St. John's wort names
  digoxin). Where the quote names only a class ("blood thinners", "birth control pills"), the rule may
  expand it to RxNorm ingredients through a public RxClass class (MED-RT or VA class), recording the class
  id; otherwise the rule covers only drugs named. Never expanded by judgement.
- **Coverage for v1:** at least the vitamins, minerals and botanicals with medication interactions in
  the ODS Health Professional fact sheets and NCCIH pages for the 25 supplements most sold in a typical
  nutrition store, chosen by the builder and listed in the ledger. Two anchor rules must exist: Vitamin K
  with warfarin (ODS Vitamin K), and St. John's wort with digoxin (NCCIH St. John's wort).
- The owner (or a pharmacist) reviews the table before the demo; until then the Sources screen shows
  "Rule table not yet reviewed by a pharmacist" (Remote Config `rules_reviewed`, default false).

## Out of scope (v1)

- Drug-drug interactions; food interactions; doses, timing or severity advice.
- Check history, accounts beyond anonymous Auth, syncing medications anywhere, sharing results.
- iOS builds. Chrome web is a secondary target for typed and barcode checks (no camera on web).
- A Firestore database (none is created). Cloud Functions or any server the owner must deploy.
- Pharmacist chat, store inventory, pricing, purchases, ads, analytics.
- Languages other than English.
- Rule-table updates over the air (the table ships in the app; Remote Config only carries text and
  switches).
