# 0003. Generated-id identity, and medication data on the device only

**Status:** Accepted (2026-11-21) · Supersedes: — · Superseded by: —

## Context

A medication list is health information. The product promise (constitution 1) is that it never
leaves the phone. Firebase AI Logic still needs a per-install identity for its per-user rate limits.
Alternatives were: sync the list to Firestore under an account (rejected: the list would leave the
phone), key medications by name (rejected: a name is the sensitive value itself, and duplicates
collide), or no Auth at all (rejected: no per-install rate limit on cloud AI).

## Decision

- Stored medications are keyed by a generated id, never by name (constitution 7). They live in
  SQLite on Android and `localStorage` on web, nowhere else. Android cloud backup is off
  (`allowBackup: false` in `app.config.ts`).
- Firebase Auth is anonymous only. No email, phone or name is collected, and nothing is tied to the
  uid. No Firestore database exists.
- Defence in depth: every request goes through `netFetch` (`src/net`), which refuses any request
  whose URL, headers or body contains a current medication name; ESLint forbids `fetch` anywhere
  else. The medication stores register their names as forbidden terms.

## Consequences

Uninstalling the app, or losing the phone, loses the list; that is the price of the promise. There
is no sync and no account recovery. A test over the adapters (chunk 11) proves no request or cloud
prompt contains a stored or quick-check medication name.

## Revisit when

The owner asks for sync across devices; that would need a new ADR and a change to the constitution.
