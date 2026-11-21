# 0005. App Check provider chosen by an explicit mode; debug provider in the preview APK

**Status:** Accepted (2026-11-21) · Supersedes: — · Superseded by: —

## Context

Constitution 5: every Firebase call is covered by App Check. Production providers are Play
Integrity (Android) and reCAPTCHA Enterprise (web). A sideloaded EAS preview APK cannot pass Play
Integrity under App Check's default settings (Pocket Builder's finding). The owner accepts debug
tokens for the preview APK (spec/architecture.md "External services"). Pocket Builder also learned
that every `EXPO_PUBLIC_` value is inlined into every bundle, so a debug token read from the
environment would ship.

## Decision

- `EXPO_PUBLIC_APP_CHECK_MODE` is `debug` or `production`. Unset, it is `debug` in a development
  build and `production` in every other build, so a release build is never silently on the debug
  provider. An unknown value stops startup.
- **No debug token is ever read from the environment or embedded in a bundle.** In debug mode the
  SDK makes its own: on web `FIREBASE_APPCHECK_DEBUG_TOKEN = true` (the SDK generates one per
  browser and prints it to the console); on Android the native debug provider logs one (logcat
  `DebugAppCheckProvider`). The owner registers it once in the Firebase console.
  `tests/env-example.test.ts` fails on any env read named like a token or secret.
- On web, debug mode installs a no-op custom provider, so no reCAPTCHA script loads with a
  placeholder key.
- Production: Play Integrity on Android; reCAPTCHA Enterprise on web with the site key from
  `EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` (public by design). A production web build without
  the key refuses to start.
- The EAS `preview` profile sets `EXPO_PUBLIC_APP_CHECK_MODE=debug` in `eas.json`, accepted by the
  owner. Startup logs that the debug provider runs in a release build.
- `firebaseReady()` resolves when the provider is installed (on Android the native setup finishes
  after `startFirebase()` returns) and rejects if setup failed or Firebase is off. Every Firebase
  call awaits it.

## Consequences

The preview APK gets App Check tokens once its debug secret is registered; each developer browser
registers its own token once. `tests/build-config.test.ts` pins the preview profile's env.

## Revisit when

The demo moves to a Play Console testing track (Play Integrity works there), or the owner creates
a reCAPTCHA Enterprise key for a public web deployment.
