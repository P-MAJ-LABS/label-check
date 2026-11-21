# 0002. Expo SDK 56 + React Native Firebase + a local Kotlin module

**Status:** Accepted (2026-11-21) · Supersedes: — · Superseded by: —

## Context

The app runs on Android (a Galaxy S26 Ultra with Gemini Nano) and, secondarily, in Chrome. It needs
Firebase AI Logic hybrid inference (on-device first, cloud fallback) reporting where each answer
ran, ML Kit text recognition on device, App Check, anonymous Auth and Remote Config. The owner's
Pocket Builder already runs this combination on Expo SDK 56. Real alternatives were a native
Kotlin app (no web target, a second codebase for the demo) and Flutter (no shared setup with the
owner's working project).

## Decision

- Expo SDK 56, Expo Router and strict TypeScript: one codebase for Android and web.
- React Native Firebase (`app`, `app-check`, `auth`, `remote-config`) on Android, the Firebase JS SDK
  on web, behind platform pairs (`x.native.ts` / `x.web.ts`) with one interface per concern.
- A local Expo module `modules/label-ai` in Kotlin (chunk 5) for Firebase AI Logic on device and ML
  Kit text recognition; it shares the React Native Firebase default app, so App Check is installed
  once, in `src/firebase`.
- Pocket Builder's proven Android pins, as config plugins: the Kotlin Gradle plugin at 2.3.20
  (`plugins/withKotlinGradlePlugin.js`; firebase-ai-ondevice's ML Kit libraries carry Kotlin 2.4
  metadata that the stock compiler cannot read) and the Firebase BoM at 35.2.0
  (`plugins/withFirebaseBom.js`; one version of every Firebase library).
- Jest (jest-expo) with Testing Library for tests; ESLint (eslint-config-expo) for lint.

## Consequences

Android and web share all logic; only Firebase and AI calls differ per platform, and
`tests/platform-boundaries.test.ts` keeps each SDK on its side. The Android build depends on the
two pins; an Expo SDK upgrade must re-check them.

## Revisit when

Expo or React Native Firebase ship a Kotlin compiler and Firebase BoM that make the pins redundant,
or Firebase AI Logic's on-device API becomes available from the JS SDK on Android.
