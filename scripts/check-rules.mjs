#!/usr/bin/env node
/**
 * Rule-table gate (constitution 2 and 12; spec/product.md "The rule table"). Fails `npm run check`
 * when data/interactions.json has:
 *
 * - any structural problem (src/rules/validate.ts, the same code the app validates with: unique
 *   ids, lower-case drug ingredients and synonyms, https ODS / NCCIH URLs whose host matches the
 *   publisher, ISO dates, non-empty verbatim quote);
 * - a quote that is not the source's own words: every quote must split into whole sentences or
 *   whole lines of the raw section text kept in data/sources/ (whitespace normalised only);
 * - a rule whose title or retrieval date disagrees with its source file;
 * - a missing anchor rule (Vitamin K with warfarin from ODS, St. John's wort with digoxin from NCCIH).
 *
 * Usage: node scripts/check-rules.mjs [path/to/interactions.json]
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLISHER_HOSTS, isIsoDate, validateRuleTable } from "../src/rules/validate.ts";

const REPO = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const TABLE = resolve(process.argv[2] ?? join(REPO, "data/interactions.json"));
const SOURCES = join(REPO, "data/sources");

const ANCHORS = [
	{ supplement: "vitamin k", drug: "warfarin", publisher: "ODS" },
	{ supplement: "st. john's wort", drug: "digoxin", publisher: "NCCIH" },
];

const squash = (s) => s.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
/** A sentence or list line ends here: . ! ? : optionally followed by a closing bracket or quote. */
const ENDS_SENTENCE = /[.!?:]["')\]]?$/;

function loadSources(errors) {
	const byUrl = new Map();
	for (const file of readdirSync(SOURCES).filter((f) => f.endsWith(".json"))) {
		const s = JSON.parse(readFileSync(join(SOURCES, file), "utf8"));
		const where = `data/sources/${file}`;
		let host = "";
		try {
			host = new URL(s.url).host;
		} catch {
			errors.push(`${where}: url "${s.url}" is not a URL`);
		}
		if (!s.url?.startsWith("https://") || PUBLISHER_HOSTS[s.publisher] !== host)
			errors.push(`${where}: url must be https on ${PUBLISHER_HOSTS[s.publisher] ?? "an ODS or NCCIH host"}`);
		if (!s.title || !s.text?.trim()) errors.push(`${where}: title and text are required`);
		if (!isIsoDate(s.retrieved)) errors.push(`${where}: retrieved must be a YYYY-MM-DD date`);
		if (byUrl.has(s.url)) errors.push(`${where}: a second file for ${s.url}`);
		byUrl.set(s.url, { ...s, text: squash(s.text ?? "") });
	}
	return byUrl;
}

/** Where a piece may start in the source: a line start, or just after a finished sentence. */
function startsSegment(text, i) {
	return i === 0 || text[i - 1] === "\n" || (text[i - 1] === " " && ENDS_SENTENCE.test(text.slice(0, i - 1)));
}

function endsSegment(text, end, piece) {
	return end === text.length || text[end] === "\n" || (text[end] === " " && ENDS_SENTENCE.test(piece));
}

function isSegmentOf(text, piece) {
	for (let i = text.indexOf(piece); i >= 0; i = text.indexOf(piece, i + 1)) {
		if (startsSegment(text, i) && endsSegment(text, i + piece.length, piece)) return true;
	}
	return false;
}

/** The quote as whole source sentences/lines joined by single spaces, longest pieces first; null if it is not. */
function splitVerbatim(quote, text) {
	const pieces = [];
	let rest = quote;
	while (rest) {
		let cut = rest.length;
		while (cut > 0 && !isSegmentOf(text, rest.slice(0, cut))) cut = rest.lastIndexOf(" ", cut - 1);
		if (cut <= 0) return null;
		pieces.push(rest.slice(0, cut));
		rest = rest.slice(cut + 1);
	}
	return pieces;
}

function checkAgainstSources(rules, sources, errors) {
	for (const r of rules) {
		const s = sources.get(r.sourceUrl);
		if (!s) {
			errors.push(`rule ${r.id}: no audit file in data/sources/ for ${r.sourceUrl}`);
			continue;
		}
		if (s.title !== r.sourceTitle) errors.push(`rule ${r.id}: sourceTitle differs from the source file ("${s.title}")`);
		if (s.retrieved !== r.retrieved) errors.push(`rule ${r.id}: retrieved differs from the source file (${s.retrieved})`);
		if (s.publisher !== r.publisher) errors.push(`rule ${r.id}: publisher differs from the source file (${s.publisher})`);
		if (!splitVerbatim(r.sourceQuote, s.text)) errors.push(`rule ${r.id}: sourceQuote is not whole sentences of ${r.sourceUrl}`);
	}
}

function checkAnchors(rules, errors) {
	for (const a of ANCHORS) {
		const hit = rules.some((r) => r.supplement === a.supplement && r.publisher === a.publisher && r.drugIngredients.includes(a.drug));
		if (!hit) errors.push(`anchor missing: ${a.supplement} with ${a.drug} (${a.publisher})`);
	}
}

const errors = [];
const result = validateRuleTable(JSON.parse(readFileSync(TABLE, "utf8")));
if (!result.ok) errors.push(...result.errors);
else {
	checkAgainstSources(result.table.rules, loadSources(errors), errors);
	checkAnchors(result.table.rules, errors);
}

if (errors.length > 0) {
	console.error(`check-rules: ${errors.length} problem(s) in ${TABLE}:\n  ${errors.join("\n  ")}`);
	process.exit(1);
}
const { rules, version } = result.table;
console.log(`check-rules: ${rules.length} rules, ${new Set(rules.map((r) => r.supplement)).size} supplements, table ${version}: OK`);
