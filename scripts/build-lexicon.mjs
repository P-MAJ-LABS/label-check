#!/usr/bin/env node
/**
 * Builds data/rxnorm-lexicon.json: the medication names the app suggests on the phone
 * (spec/product.md done-list 2, data model MedicationLexicon).
 *
 * Source: RxNorm Current Prescribable Content through the public RxNav REST API
 * (https://rxnav.nlm.nih.gov/REST/Prescribe/...). No UMLS licence or key is needed (constitution 12).
 *
 *   generic  = IN  (single ingredient, name lower-cased, ingredients = [itself])
 *            + MIN (multiple-ingredient generic, e.g. "acetaminophen / hydrocodone",
 *                   ingredients = its related INs)
 *   brand    = BN  (display casing kept, ingredients = its related INs)
 *            + pack-only brands: a BPCK's bracketed brand when RxNorm has no BN for it
 *              (most oral contraceptives; see packBrands for the rule)
 *
 * Not filtered: Prescribable Content also holds allergenic extracts and excipient-like INs
 * ("johnson grass pollen extract", "synthetic beeswax"). RxNorm has no flag that separates them
 * (they carry no VA class, for instance), so they stay rather than be dropped by a hand-made list.
 * Discontinued brands (Coumadin, Alesse, Seasonique) are not in Prescribable Content and so not here.
 *
 * data/lexicon-must-haves.json lists names a customer is sure to type; the build fails if one is
 * missing or maps to other ingredients, and src/meds/lexicon.test.ts checks the bundled file too.
 *
 * Ingredients always come from RxNav's IN relations, never from splitting names: a MIN's name can
 * be made of precise ingredients (e.g. "amphetamine aspartate") that are not RxNorm INs.
 * A BN or MIN with no related IN is left out (it could not be checked) and counted in the log.
 *
 * NLM allows at most 20 requests/second per client; this script stays near 10/s, retries 429, 5xx
 * and network errors with exponential backoff, and fails the build (non-zero exit) if a request
 * still fails, so a partial lexicon is never written. It refuses to write if the RxNorm version
 * changed while it ran. Output is sorted, so a re-run on the same RxNorm version differs only in
 * the build date.
 *
 * This is a developer tool run from a laptop, not app code: app requests go through src/net.
 *
 * Usage: node scripts/build-lexicon.mjs   (or npm run build:lexicon)
 */
import { writeFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://rxnav.nlm.nih.gov/REST';
const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const OUT = resolve(DATA, 'rxnorm-lexicon.json');
/** Names a customer is sure to type; the build fails if one is missing (also tested over the bundled file). */
const MUST_HAVES = resolve(DATA, 'lexicon-must-haves.json');
const MIN_INTERVAL_MS = 100; // ~10 requests/second overall, half NLM's ceiling
const WORKERS = 4;
const MAX_ATTEMPTS = 6;

let nextSlot = 0;
let requestCount = 0;

/** Waits for this request's turn so requests start at most once per MIN_INTERVAL_MS. */
async function throttle() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_INTERVAL_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/** GET a JSON document from RxNav, throttled, retried with backoff. Throws after MAX_ATTEMPTS. */
async function getJson(path) {
  let lastError = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await throttle();
    requestCount++;
    try {
      const res = await fetch(`${API}${path}`, { headers: { Accept: 'application/json' } });
      if (res.ok) return await res.json();
      lastError = `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break; // a 4xx other than 429 will not get better
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    const backoff = 500 * 2 ** (attempt - 1);
    console.warn(`retry ${attempt}/${MAX_ATTEMPTS} in ${backoff} ms: ${path} (${lastError})`);
    await new Promise((r) => setTimeout(r, backoff));
  }
  throw new Error(`RxNav request failed: ${path} (${lastError})`);
}

async function rxnormVersion() {
  const v = await getJson('/version.json');
  if (typeof v.version !== 'string') throw new Error(`Unexpected /version.json: ${JSON.stringify(v)}`);
  return v.version;
}

/** All Prescribable concepts of one term type: [{rxcui, name}]. */
async function allConcepts(tty) {
  const json = await getJson(`/Prescribe/allconcepts.json?tty=${tty}`);
  const list = json?.minConceptGroup?.minConcept;
  if (!Array.isArray(list) || list.length === 0) throw new Error(`No ${tty} concepts returned`);
  return list.map((c) => ({ rxcui: String(c.rxcui), name: String(c.name) }));
}

/** Names of the Prescribable concepts of each term type related to one concept: {IN: [...], BN: [...]}. */
async function related(rxcui, ttys) {
  const json = await getJson(`/Prescribe/rxcui/${encodeURIComponent(rxcui)}/related.json?tty=${ttys.join('+')}`);
  const groups = json?.relatedGroup?.conceptGroup ?? [];
  const out = {};
  for (const tty of ttys) {
    out[tty] = groups
      .filter((g) => g.tty === tty)
      .flatMap((g) => g.conceptProperties ?? [])
      .map((p) => String(p.name));
  }
  return out;
}

/** The Prescribable IN names (lower case, sorted, unique) related to one concept. */
async function relatedIngredients(rxcui) {
  const { IN } = await related(rxcui, ['IN']);
  return uniqueSorted(IN.map((n) => n.toLowerCase()));
}

function uniqueSorted(names) {
  return [...new Set(names)].sort();
}

/**
 * Brands that exist only as a pack's name. RxNorm models many pill packs (most oral
 * contraceptives: Yaz, Sprintec, Junel …) as a BPCK such as
 * "{24 (drospirenone 3 MG / ethinyl estradiol 0.02 MG Oral Tablet) / 4 (inert ingredients …) } Pack [Yaz 28 Day]"
 * with no BN concept at all, so the BN pass never sees them.
 *
 * Rule: take each Prescribable BPCK with no related BN (a pack with a BN is already covered by
 * that BN). Its brand is the bracketed name cut before the first word that starts with a digit or
 * "(" ("Yaz 28 Day" → "Yaz", "Symdeko (100 MG / …" → "Symdeko"). Skip it when that name is
 * already a BN. Packs sharing a brand become one entry: the lowest pack rxcui, the union of their
 * INs, less RxNorm's "inert ingredients" (the placebo tablets).
 */
async function packBrands(bpcks, brandNames) {
  const rel = await mapPool(bpcks, (c) => related(c.rxcui, ['IN', 'BN']), 'BPCK');
  const byName = new Map();
  let covered = 0;
  bpcks.forEach((c, i) => {
    const { IN, BN } = rel[i];
    if (BN.length > 0) return void covered++;
    const name = packBrandName(c.name);
    if (!name || brandNames.has(name.toLowerCase())) return void covered++;
    const ingredients = IN.map((n) => n.toLowerCase()).filter((n) => n !== PLACEBO);
    if (ingredients.length === 0) throw new Error(`Pack ${c.rxcui} [${name}] has no related IN`);
    const seen = byName.get(name.toLowerCase());
    if (!seen) byName.set(name.toLowerCase(), { rxcui: c.rxcui, name, kind: 'brand', ingredients });
    else {
      if (Number(c.rxcui) < Number(seen.rxcui)) seen.rxcui = c.rxcui;
      seen.ingredients.push(...ingredients);
    }
  });
  const out = [...byName.values()].map((e) => ({ ...e, ingredients: uniqueSorted(e.ingredients) }));
  console.info(`BPCK: ${out.length} pack-only brands from ${bpcks.length - covered} packs; ${covered} packs already covered by a BN`);
  return out;
}

const PLACEBO = 'inert ingredients';

/** "… Pack [Tri-Lo-Sprintec 28 Day]" → "Tri-Lo-Sprintec"; null when there is no bracketed name. */
function packBrandName(packName) {
  const bracket = packName.match(/\[([^\]]+)\]\s*$/);
  if (!bracket) return null;
  const words = bracket[1].trim().split(/\s+/);
  const end = words.findIndex((w) => /^[\d(]/.test(w));
  const name = (end < 0 ? words : words.slice(0, end)).join(' ').replace(/[\s,\-/]+$/, '');
  return name.length > 0 ? name : null;
}

/** Fails the build when a name a customer is sure to type is missing or maps to the wrong ingredients. */
function checkMustHaves(entries) {
  const mustHaves = JSON.parse(readFileSync(MUST_HAVES, 'utf8')).entries;
  const problems = [];
  for (const m of mustHaves) {
    const hit = entries.find((e) => e.kind === m.kind && e.name.toLowerCase() === m.name.toLowerCase());
    if (!hit) problems.push(`missing ${m.kind} "${m.name}"`);
    else if (hit.ingredients.join('|') !== uniqueSorted(m.ingredients).join('|')) {
      problems.push(`"${m.name}" has ingredients [${hit.ingredients.join(', ')}], expected [${m.ingredients.join(', ')}]`);
    }
  }
  if (problems.length > 0) throw new Error(`Must-have check failed (data/lexicon-must-haves.json):\n  ${problems.join('\n  ')}`);
  console.info(`Must-haves: all ${mustHaves.length} present with the expected ingredients`);
}

/** Runs fn over items with WORKERS in flight (the throttle sets the real rate). */
async function mapPool(items, fn, label) {
  const out = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
      if (++done % 500 === 0) console.info(`${label}: ${done}/${items.length}`);
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  return out;
}

/** Entries that need an ingredient lookup (BN, MIN); drops those with none. */
async function withIngredients(concepts, kind, nameOf, label) {
  const ingredients = await mapPool(concepts, (c) => relatedIngredients(c.rxcui), label);
  const kept = [];
  const dropped = [];
  concepts.forEach((c, i) => {
    const ing = ingredients[i];
    if (ing.length === 0) dropped.push(c.name);
    else kept.push({ rxcui: c.rxcui, name: nameOf(c.name), kind, ingredients: ing });
  });
  if (dropped.length > 0) console.warn(`${label}: ${dropped.length} left out, no related IN: ${dropped.slice(0, 10).join('; ')}`);
  return kept;
}

function compareEntries(a, b) {
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  if (an !== bn) return an < bn ? -1 : 1;
  if (a.kind !== b.kind) return a.kind === 'generic' ? -1 : 1;
  return Number(a.rxcui) - Number(b.rxcui);
}

/** Compact, one entry per line: small, and a rebuild diffs by entry. */
function serialise(header, entries) {
  const lines = entries.map((e) => JSON.stringify(e));
  const head = JSON.stringify(header).slice(0, -1);
  return `${head},"entries":[\n${lines.join(',\n')}\n]}\n`;
}

async function main() {
  const started = Date.now();
  const version = await rxnormVersion();
  console.info(`RxNorm version ${version}`);

  const ins = await allConcepts('IN');
  const mins = await allConcepts('MIN');
  const bns = await allConcepts('BN');
  const bpcks = await allConcepts('BPCK');
  console.info(`Prescribable concepts: IN ${ins.length}, MIN ${mins.length}, BN ${bns.length}, BPCK ${bpcks.length}`);

  const generics = ins.map((c) => {
    const name = c.name.toLowerCase();
    return { rxcui: c.rxcui, name, kind: 'generic', ingredients: [name] };
  });
  const multi = await withIngredients(mins, 'generic', (n) => n.toLowerCase(), 'MIN');
  const brands = await withIngredients(bns, 'brand', (n) => n, 'BN');
  const packs = await packBrands(bpcks, new Set(bns.map((c) => c.name.toLowerCase())));

  const after = await rxnormVersion();
  if (after !== version) throw new Error(`RxNorm version changed during the build (${version} → ${after}); run it again`);

  const entries = [...generics, ...multi, ...brands, ...packs].sort(compareEntries);
  checkMustHaves(entries);
  const header = {
    source: 'RxNorm Current Prescribable Content, U.S. National Library of Medicine, via the RxNav REST API (https://rxnav.nlm.nih.gov/REST/Prescribe)',
    rxnormVersion: version,
    built: new Date().toISOString().slice(0, 10),
    generator: 'scripts/build-lexicon.mjs',
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, serialise(header, entries));

  const secs = ((Date.now() - started) / 1000).toFixed(0);
  const kb = (statSync(OUT).size / 1024).toFixed(0);
  console.info(
    `Wrote ${entries.length} entries (generic IN ${generics.length}, generic MIN ${multi.length}, ` +
      `brand BN ${brands.length}, brand from pack ${packs.length}), ` +
      `${kb} KiB, ${requestCount} requests, ${secs} s → ${OUT}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
