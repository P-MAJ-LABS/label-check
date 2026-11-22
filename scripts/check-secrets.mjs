#!/usr/bin/env node
/**
 * Committed-secrets guard (constitution 8: the repo will be public). Scans every file git tracks
 * (`git ls-files`, so ignored local files such as google-services.json and .env are
 * not read) and fails on:
 *
 * - files that must never be committed: google-services*.json, GoogleService-Info*.plist (any
 *   variant, e.g. google-services (1).json), keystores and key files, real .env files;
 * - private key blocks (PEM / OpenSSH);
 * - well-known credential shapes wherever they appear: GitHub tokens (ghp_, gho_, ghs_, ghu_,
 *   ghr_), OpenAI keys (sk-, sk-proj-), Google OAuth client secrets (GOCSPX-) and access tokens
 *   (ya29.), AWS access key ids (AKIA...), Slack tokens (xoxb-, xoxp-, xoxa-, xoxs-);
 * - a Google API key anywhere (the Firebase web config is public by design, but it lives in the
 *   git-ignored .env as EXPO_PUBLIC_FIREBASE_*, never in a tracked file);
 * - a UUID or long opaque value assigned to a name that says token, secret, password or key
 *   (an App Check debug token is a UUID), in JSON, env, YAML or code.
 *
 * Usage: node scripts/check-secrets.mjs
 * A line that must hold such a value on purpose (a documented test fixture) can carry the
 * marker `secrets:allow`; use it rarely and say why on the same line.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const ALLOW_MARKER = "secrets:" + "allow";

const FORBIDDEN_FILES = [
	[/(^|\/)google-services[^/]*\.json$/i, "Firebase Android config (git-ignored; EAS gets it as a file variable)"],
	[/(^|\/)GoogleService-Info[^/]*\.plist$/i, "Firebase iOS config"],
	[/\.(jks|keystore|p12|p8|pem|key)$/i, "keystore or key file"],
	[/(^|\/)\.env(\.[\w-]+)?$/, "env file with real values (only .env.example is committed)"],
];
const ALLOWED_FILES = new Set([".env.example"]);

// Built from parts so this file does not match itself.
const PRIVATE_KEY = new RegExp("-----BEGIN [A-Z ]*" + "PRIVATE KEY-----");
const GOOGLE_API_KEY = new RegExp("AI" + "za[0-9A-Za-z_-]{35}");
const GOOGLE_KEY_ALLOWED_IN = new Set([]);
// Credential shapes that are secrets wherever they appear, named or not. Not preceded by a letter
// or digit, so "disk-" or "risk-" never starts an OpenAI match.
const TOKEN_SHAPES = [
	[new RegExp("(?<![A-Za-z0-9])gh" + "[pousr]_[A-Za-z0-9]{30,}"), "GitHub token"],
	[new RegExp("(?<![A-Za-z0-9])s" + "k-(?:proj-)?[A-Za-z0-9_-]{20,}"), "OpenAI API key"],
	[new RegExp("GOC" + "SPX-[A-Za-z0-9_-]{20,}"), "Google OAuth client secret"],
	[new RegExp("(?<![A-Za-z0-9])ya" + "29\\.[0-9A-Za-z_-]{20,}"), "Google OAuth access token"],
	[new RegExp("(?<![A-Z0-9])AK" + "IA[0-9A-Z]{16}(?![A-Z0-9])"), "AWS access key id"],
	[new RegExp("xo" + "x[bpas]-[0-9A-Za-z-]{10,}"), "Slack token"],
];

const SECRET_NAME = String.raw`[\w.-]*(?:token|secret|password|passwd|api[_-]?key|private[_-]?key|debug[_-]?key)[\w.-]*`;
const UUID = String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`;
const OPAQUE = String.raw`[A-Za-z0-9_\-+/=]{24,}`;
// NAME = value, NAME: value, "NAME": "value", NAME="value" …
const ASSIGNED_SECRET = new RegExp(
	String.raw`["']?(${SECRET_NAME})["']?\s*[:=]\s*["'\x60]?(${UUID}|${OPAQUE})["'\x60]?`,
	"i",
);
// Long opaque runs that are not secrets: hashes in lockfiles, integrity fields.
const NOT_SECRET_VALUE = /^(sha\d+-|[0-9a-f]{40,}$)/i;
const SKIP_CONTENT = [/^package-lock\.json$/, /\.(png|jpg|jpeg|gif|ico|ttf|otf|woff2?|apk|aab|jar)$/i];

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
	.split("\0")
	.filter(Boolean);

const problems = [];
for (const file of files) {
	for (const [pattern, why] of FORBIDDEN_FILES) {
		if (pattern.test(file) && !ALLOWED_FILES.has(file)) problems.push(`${file}: tracked ${why}`);
	}
	if (SKIP_CONTENT.some((p) => p.test(file))) continue;
	let text;
	try {
		if (statSync(file).size > 2 * 1024 * 1024) continue;
		text = readFileSync(file, "utf8");
	} catch {
		continue; // listed by git but deleted in the working tree
	}
	text.split(/\r?\n/).forEach((line, i) => {
		if (line.includes(ALLOW_MARKER)) return;
		const at = `${file}:${i + 1}`;
		if (PRIVATE_KEY.test(line)) problems.push(`${at}: private key block`);
		for (const [pattern, what] of TOKEN_SHAPES) {
			if (pattern.test(line)) problems.push(`${at}: ${what}`);
		}
		if (GOOGLE_API_KEY.test(line) && !GOOGLE_KEY_ALLOWED_IN.has(file)) {
			problems.push(`${at}: Google API key (the web config belongs in the git-ignored .env)`);
		}
		const m = ASSIGNED_SECRET.exec(line);
		const publicWebKey = GOOGLE_KEY_ALLOWED_IN.has(file) && GOOGLE_API_KEY.test(m?.[2] ?? "");
		if (m && !NOT_SECRET_VALUE.test(m[2]) && !publicWebKey) {
			problems.push(`${at}: value assigned to "${m[1]}" looks like a secret (${m[2].slice(0, 4)}…)`);
		}
	});
}

if (problems.length) {
	console.error(`check-secrets: ${problems.length} possible secret(s) in tracked files:`);
	for (const p of problems) console.error(`  ${p}`);
	console.error(
		"Remove it from the repo (and rotate it if it was ever pushed). Real values belong in git-ignored files, " +
			"EAS environment variables or the Firebase console (constitution 8).",
	);
	process.exit(1);
}
console.log(`check-secrets: OK (${files.length} tracked files scanned)`);
