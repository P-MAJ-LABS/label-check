# Label Check

Label Check helps a nutrition-store customer, or the staff member helping them, find out whether a
supplement contains an ingredient that a trusted public source says can interact with a medication
they take. The medication list stays on the phone. A label is read by typing, a photo (read on the
phone with Gemini Nano through Firebase AI Logic hybrid inference) or a barcode (NIH Dietary
Supplement Label Database), and its ingredients are checked against a cited rule table built from
NIH Office of Dietary Supplements and NCCIH fact sheets. Each match is shown as "Ask your pharmacist
about …" with the source's own sentence and link. The app never diagnoses and never says a product
is safe.

Status: every planned feature is built and tested (`spec/ledger.md` has the chunk-by-chunk record). It runs
against stand-ins for Firebase until the owner's Firebase project is added (see below). Android is the main
target; Chrome is a secondary target for typed and barcode checks.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run web          # Expo dev server, opens the web app (AI twin mode, no Firebase needed)
npm run check        # secrets scan, typecheck (Android and web), lint, tests, structure checks
npm test             # tests only
```

Without any configuration the app runs in **twin mode**: `EXPO_PUBLIC_AI_MODE` defaults to `twin` in
a development build, the AI is the deterministic twin in `twins/ai.md`, no Firebase call is made,
and Remote Config values come from the bundled defaults. `.env.example` lists every variable; copy
it to `.env` to change one (restart with `npx expo start --clear`).

A release build set to `EXPO_PUBLIC_AI_MODE=twin` refuses to start and shows why.

## Connect your Firebase project (owner, once)

1. In the [Firebase console](https://console.firebase.google.com/), create a project (the Spark plan
   is enough) and enable **Authentication → Anonymous**, **AI Logic** (Gemini Developer API),
   **App Check** and **Remote Config**. No Firestore database is needed.
2. **Android:** add an Android app with package name `app.labelcheck`, download its
   `google-services.json` and put it at the repo root. It is git-ignored; never commit it.
   `app.config.ts` picks it up when the file exists (or from the path in `GOOGLE_SERVICES_JSON`).
3. **Web:** add a web app and copy its config values into `.env`:
   `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`,
   `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_APP_ID` (and optionally
   `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`, `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`). Set all four
   required ones or none. Set `EXPO_PUBLIC_AI_MODE=firebase` to use the real services.
4. **App Check:** register the Android app (Play Integrity) and the web app. Development builds and
   the preview APK use the debug provider (`docs/adr/0005-app-check-provider-by-mode.md`): on first
   run the SDK prints a debug token (web: browser console; Android: logcat tag
   `DebugAppCheckProvider`). Add it under App Check → Manage debug tokens.
5. **Remote Config (optional):** parameters `cloud_model`, `cloud_fallback_enabled`,
   `dsld_lookup_enabled`, `disclaimer_text`, `ondevice_max_chars`, `rules_reviewed`. Missing or
   malformed values fall back to the defaults in `src/firebase/config.ts`.

## Build the preview APK

Phone builds use the EAS `preview` profile only.

```sh
npm install -g eas-cli
eas login
eas init             # links the EAS project; add the printed id to app.config.ts as extra.eas.projectId
eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret
eas build -p android --profile preview    # same as: npm run build:android
```

The preview profile (`eas.json`) builds an installable APK with App Check in debug mode. Install it,
open it once, register the debug token from logcat in the Firebase console, and restart the app.

## Project layout

Start with [AGENTS.md](AGENTS.md) (rules and commands) and [ARCHITECTURE.md](ARCHITECTURE.md)
(what owns what). The product spec is in `spec/`; decisions are in `docs/adr/`.

## Data credits

- **NIH Office of Dietary Supplements (ODS)** Health Professional fact sheets: public domain; quoted
  unchanged under the ODS public-use policy, with a link to each page. <https://ods.od.nih.gov/>
- **NCCIH** (National Center for Complementary and Integrative Health) herb pages: public domain.
  <https://www.nccih.nih.gov/>
- **NIH Dietary Supplement Label Database (DSLD)**: public domain, queried through its public API
  with only the barcode number. <https://dsld.od.nih.gov/>
- **RxNorm** Current Prescribable Content from the U.S. National Library of Medicine, via the RxNav
  API (no UMLS licence needed). This product uses publicly available data from the U.S. National
  Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services;
  NLM is not responsible for the product and does not endorse or recommend this or any other product.

Label Check is not medical advice. Its interaction list is not complete. Ask your pharmacist.

## License

[Apache-2.0](LICENSE). Copyright 2026 Peter Manrique.
