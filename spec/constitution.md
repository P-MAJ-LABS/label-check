# Constitution

Rules every chunk respects, whatever seems clever at the time. Each chunk brief carries them.

1. **The medication list never leaves the phone.** It is not sent in any network request, AI prompt
   (cloud or on-device-with-cloud-fallback), log, crash report, analytics event, Firestore document or
   Remote Config parameter. A test proves no outbound request or cloud prompt can contain a stored
   medication name. Android cloud backup is off for the app's data (`allowBackup: false`).
2. **Interaction flags come only from the cited rule table** (`data/interactions.json`). The model
   extracts and normalizes ingredient names; it never decides whether an interaction exists, how serious
   it is, or what to do. Every flag shows the source's sentence verbatim (ODS public-use policy: content
   unchanged), the source name, its link and the date it was retrieved.
3. **Never diagnose, never reassure.** No screen says or implies "safe", "no risk", "OK to take", a
   dose, or a severity the source did not state. A check with no flags says that no interaction was found
   *in this app's list*, and that the list is incomplete. Every flag is phrased as "Ask your pharmacist
   about …". No green check marks or red/green safety colors. This governs the app's own words; a source's
   sentence (rule 2) is shown unchanged even when it mentions an amount or timing, always inside quotation
   marks with its attribution, visibly separate from the app's words.
4. **Every AI result shows where it ran**: on this phone, or in Google's cloud, read from the SDK's
   reported inference source, never assumed. Results that used no AI (text search, barcode database)
   say that instead.
5. **Cloud calls carry de-identified label data only**: label text, ingredient names, or a barcode
   number. Every cloud call goes through one adapter per service, so it can be swapped for a twin, and
   every Firebase call is covered by App Check.
6. **The app keeps working without AI.** If the on-device model is unavailable and cloud fallback is off
   or fails, the person can still type or correct ingredients and get a check by deterministic text
   matching. Errors reach the person as plain words they can act on; nothing fails silently.
7. **Identity is a generated ID.** Stored medications are keyed by a generated ID, not by name. Firebase
   Auth is anonymous only; no email, phone or name is ever collected.
8. **No secrets or personal data in the repo.** `google-services.json`, `.env*`, debug tokens and
   keystores are git-ignored; `.env.example` is committed. A secret scan runs in `check`.
9. **Light theme by default**; dark follows the system setting.
10. **Size caps:** at most 400 code lines per file and 100 per function (comments are free), enforced
    by the build.
11. **Phone builds use the EAS `preview` profile only.** Nothing is deployed, pushed, published or made
    public by an agent.
12. **Licensed data only.** Everything bundled or fetched is public domain or under a licence that
    allows this use (NIH ODS, NCCIH, NIH DSLD, RxNorm Current Prescribable Content), and the Sources
    screen and README credit each one. Nothing from MedlinePlus herb pages, Natural Medicines,
    DrugBank or supp.ai.
