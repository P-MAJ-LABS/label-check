#!/usr/bin/env node
/**
 * Rule-table gate (constitution 2 and 12; spec/product.md "The rule table"). Fails `npm run check`
 * when data/interactions.json has:
 *
 * - any structural problem (src/rules/validate.ts, the same code the app validates with: unique
 *   ids, lower-case drug ingredients and synonyms, https ODS / NCCIH URLs whose host matches the
 *   publisher, ISO dates, non-empty verbatim quote);
 * - a quote that is not an honest cut of the source (src/rules/quote.ts): its pieces must be whole
 *   sentences or whole lines of the raw section text kept in data/sources/ (whitespace normalised
 *   only), in the source's order, with " … " exactly where the source has words between two pieces;
 * - a rule whose title or retrieval date disagrees with its source file;
 * - a missing anchor rule (Vitamin K with warfarin from ODS, St. John's wort with digoxin from NCCIH);
 * - a rule drug the rule may not cover (product.md "Which drugs a rule covers"): each must be named
 *   in the quote (as written; in a salt, ester or acid form, src/rules/drugNames.ts drugNameForms; or by a brand of
 *   data/rxnorm-lexicon.json named in the quote), or be a member of the rule's rxClassId in the
 *   class snapshot data/sources/classes/<source>-<id>.json (after the snapshot's recorded filter);
 * - a rule drug that reaches no ingredient of data/rxnorm-lexicon.json (compared salt-insensitively,
 *   src/rules/drugNames.ts), unless NOT_IN_LEXICON lists it with the reason it is absent.
 *
 * Usage: node scripts/check-rules.mjs [path/to/interactions.json] [--report] [--classes=<dir>]
 *   --report prints every rule drug, whether it resolves, and how each rule's drugs are covered.
 *   --classes reads the class snapshots from <dir> instead of data/sources/classes (for tests).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drugKey, drugNameForms } from "../src/rules/drugNames.ts";
import { normaliseSourceText, quoteProblem } from "../src/rules/quote.ts";
import { PUBLISHER_HOSTS, isIsoDate, validateRuleTable } from "../src/rules/validate.ts";

const REPO = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const ARGS = process.argv.slice(2);
const REPORT = ARGS.includes("--report");
const TABLE = resolve(ARGS.find((a) => !a.startsWith("--")) ?? join(REPO, "data/interactions.json"));
const SOURCES = join(REPO, "data/sources");
const CLASSES_ARG = ARGS.find((a) => a.startsWith("--classes="));
const CLASSES = CLASSES_ARG ? resolve(CLASSES_ARG.slice("--classes=".length)) : join(SOURCES, "classes");
const LEXICON = join(REPO, "data/rxnorm-lexicon.json");
const RXNAV_HOST = "rxnav.nlm.nih.gov";

const ANCHORS = [
	{ supplement: "vitamin k", drug: "warfarin", publisher: "ODS" },
	{ supplement: "st. john's wort", drug: "digoxin", publisher: "NCCIH" },
];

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
		byUrl.set(s.url, { ...s, text: normaliseSourceText(s.text ?? "") });
	}
	return byUrl;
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
		const problem = quoteProblem(r.sourceQuote, s.text);
		if (problem) errors.push(`rule ${r.id}: sourceQuote is not an honest cut of ${r.sourceUrl}: ${problem}`);
	}
}

/**
 * Rule drugs genuinely absent from RxNorm Current Prescribable Content (so from the bundled lexicon):
 * no stored medication can carry them. Each needs its reason; any other unresolvable drug fails.
 */
const NOT_IN_LEXICON = {
	phenprocoumon: "not marketed in the US (named by ODS as used in some European countries)",
	acenocoumarol: "not marketed in the US (named by ODS as used in some European countries)",
	tioclomarol: "not marketed in the US (named by ODS as used in some European countries)",
	cefoperazone: "withdrawn from the US market",
	gemifloxacin: "withdrawn from the US market",
	pivampicillin: "never marketed in the US",
	indinavir: "discontinued in the US",
};

/** Every rule drug must reach a lexicon ingredient (salt-insensitively, as the matcher compares). */
function checkLexicon(rules, lexicon, errors) {
	const known = new Set(lexicon.entries.flatMap((e) => e.ingredients).map(drugKey));
	const drugs = [...new Set(rules.flatMap((r) => r.drugIngredients))].sort();
	const report = [];
	for (const drug of drugs) {
		const resolves = known.has(drugKey(drug));
		const allowed = NOT_IN_LEXICON[drug];
		if (resolves && allowed) errors.push(`${drug} is in NOT_IN_LEXICON but the lexicon has it: remove it from the list`);
		if (!resolves && !allowed) errors.push(`${drug} resolves to no ingredient in data/rxnorm-lexicon.json`);
		report.push(`${resolves ? "ok      " : "absent  "}${drug}${allowed ? `  (${allowed})` : ""}`);
	}
	for (const drug of Object.keys(NOT_IN_LEXICON))
		if (!drugs.includes(drug)) errors.push(`${drug} is in NOT_IN_LEXICON but no rule names it`);
	return report;
}

/** Lexicon brand names by the comparison key of each ingredient they contain. */
function brandsByDrug(lexicon) {
	const out = new Map();
	for (const e of lexicon.entries.filter((x) => x.kind === "brand"))
		for (const ingredient of e.ingredients) out.set(drugKey(ingredient), [...(out.get(drugKey(ingredient)) ?? []), e.name]);
	return out;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `term` appears in `text` as whole words, case-insensitively. */
const namesWord = (text, term) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(term)}(?![\\p{L}\\p{N}])`, "iu").test(text);

/** data/sources/classes/<source>-<id>.json for "VA:HS200"; the members a rule may cover, or null. */
function loadClass(classId, errors) {
	const file = `${classId.replace(":", "-")}.json`;
	const where = `data/sources/classes/${file}`;
	if (!existsSync(join(CLASSES, file))) return null;
	const c = JSON.parse(readFileSync(join(CLASSES, file), "utf8"));
	const host = typeof c.url === "string" && URL.canParse(c.url) ? new URL(c.url).host : "";
	if (c.classId !== classId) errors.push(`${where}: classId is ${c.classId}, not ${classId}`);
	if (host !== RXNAV_HOST || !isIsoDate(c.retrieved)) errors.push(`${where}: needs the ${RXNAV_HOST} url it was read from and its retrieved date`);
	if (!Array.isArray(c.members) || c.members.length === 0) errors.push(`${where}: members must be a non-empty list`);
	if (!c.filter) return new Set(c.members ?? []);
	// The filter is recorded with its own class lists, so whether it was applied is checked, not trusted.
	const keep = new Set((c.filter.keepIfIn ?? []).flatMap((k) => k.members ?? []));
	const expected = (c.members ?? []).filter((m) => keep.has(m));
	if (!c.filter.rule || JSON.stringify(expected) !== JSON.stringify(c.filter.kept))
		errors.push(`${where}: filter.kept must be exactly the members found in filter.keepIfIn (${expected.join(", ")})`);
	return new Set(expected);
}

/** How the quote names `drug`, or null: as written, in a salt/ester/acid form, or by one of its brands. */
function namedBy(quote, drug, brands) {
	const form = drugNameForms(drug).find((f) => namesWord(quote, f));
	if (form) return form === drug ? "named" : `named as ${form}`;
	const brand = (brands.get(drugKey(drug)) ?? []).find((b) => namesWord(quote, b));
	return brand ? `named by brand ${brand}` : null;
}

/** Each rule drug is named by the quote or is a member of the rule's recorded class (product.md). */
function checkCoverage(rules, lexicon, errors) {
	const brands = brandsByDrug(lexicon);
	const classes = new Map();
	const report = [];
	for (const r of rules) {
		if (r.rxClassId && !classes.has(r.rxClassId)) classes.set(r.rxClassId, loadClass(r.rxClassId, errors));
		const members = r.rxClassId ? classes.get(r.rxClassId) : null;
		if (r.rxClassId && !members) errors.push(`rule ${r.id}: no class snapshot data/sources/classes/${r.rxClassId.replace(":", "-")}.json`);
		for (const drug of r.drugIngredients) {
			const how = namedBy(r.sourceQuote, drug, brands) ?? (members?.has(drug) ? `in ${r.rxClassId}` : null);
			if (!how)
				errors.push(`rule ${r.id}: ${drug} is neither named in the quote nor a member of ${r.rxClassId ?? "a recorded class"}`);
			report.push(`${r.id}: ${drug} (${how ?? "NOT COVERED"})`);
		}
	}
	const used = new Set([...classes.keys()].map((id) => `${id.replace(":", "-")}.json`));
	const files = existsSync(CLASSES) ? readdirSync(CLASSES).filter((f) => f.endsWith(".json")) : [];
	for (const f of files) if (!used.has(f)) errors.push(`data/sources/classes/${f}: no rule uses this class`);
	return report;
}

function checkAnchors(rules, errors) {
	for (const a of ANCHORS) {
		const hit = rules.some((r) => r.supplement === a.supplement && r.publisher === a.publisher && r.drugIngredients.includes(a.drug));
		if (!hit) errors.push(`anchor missing: ${a.supplement} with ${a.drug} (${a.publisher})`);
	}
}

const errors = [];
let drugReport = [];
let coverageReport = [];
const result = validateRuleTable(JSON.parse(readFileSync(TABLE, "utf8")));
if (!result.ok) errors.push(...result.errors);
else {
	const lexicon = JSON.parse(readFileSync(LEXICON, "utf8"));
	checkAgainstSources(result.table.rules, loadSources(errors), errors);
	checkAnchors(result.table.rules, errors);
	drugReport = checkLexicon(result.table.rules, lexicon, errors);
	coverageReport = checkCoverage(result.table.rules, lexicon, errors);
}

if (REPORT) {
	console.log(`Rule drugs against data/rxnorm-lexicon.json:\n  ${drugReport.join("\n  ")}`);
	console.log(`How each rule covers its drugs:\n  ${coverageReport.join("\n  ")}`);
}
if (errors.length > 0) {
	console.error(`check-rules: ${errors.length} problem(s) in ${TABLE}:\n  ${errors.join("\n  ")}`);
	process.exit(1);
}
const { rules, version } = result.table;
console.log(`check-rules: ${rules.length} rules, ${new Set(rules.map((r) => r.supplement)).size} supplements, table ${version}: OK`);
