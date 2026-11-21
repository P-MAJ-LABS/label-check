# 0004. Tier: ready to deploy, on twins until the owner's Firebase project exists

**Status:** Accepted (2026-11-21) · Supersedes: — · Superseded by: —

## Context

The app targets an EAS `preview` APK backed by the owner's own Firebase project (Spark plan). That
project does not exist yet, and agents never create cloud resources, deploy or publish
(constitution 11). The build still has to be provable end to end.

## Decision

The build target is **ready to deploy**: every check green, the app running in the emulator and on
web against twins, and a documented one-step path for the owner (README) to add
`google-services.json` and the web config and build the preview APK.

- `EXPO_PUBLIC_AI_MODE=twin` selects the AI twin (`twins/ai.md`) and makes **no Firebase call at
  all**: Remote Config serves its bundled defaults (`src/firebase/config.ts`) and the logs say so.
  Unset, the mode is `twin` in a development build and `firebase` in any other build.
- A release build set to `twin` refuses at startup with a visible reason; twins never ship.
- In `firebase` mode without a Firebase project in the build (no `google-services.json` on
  Android, no `EXPO_PUBLIC_FIREBASE_*` on web), Firebase is `off`: the app runs on bundled defaults
  and says so in the logs. It never crashes for a missing project; a partial web config does stop
  startup, naming what is missing.
- The NIH DSLD API is public and read-only, so it is used for real; its twin is a fixture for tests
  and offline runs (`EXPO_PUBLIC_DSLD_MODE=twin`, chunk 7).
- `app.config.ts` sets `owner` but no EAS project id; the owner runs `eas init` once.

## Consequences

Every scenario can be judged without the owner's project. The real tier (the owner's phone against
the real project) is reached only after the owner follows the README, and reports say which tier
was proven.

## Revisit when

The owner's Firebase project and EAS project exist; then the preview APK is built and tested on the
phone against the real services.
