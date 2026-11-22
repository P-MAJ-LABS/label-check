/**
 * Structural validation of the rule table (data/interactions.json). One implementation, used two
 * ways: the app narrows the bundled JSON through it (src/rules/table.ts), and
 * `scripts/check-rules.mjs` imports this file directly (Node strips the types), adding the checks
 * that need the repo (verbatim quotes against data/sources/, the anchor rules).
 *
 * Self-contained on purpose: only type imports, so Node can load it without a build step.
 */
import type { InteractionRule, RulePublisher } from '../types';

/** The bundled table: versioned, with the date its sources were read. */
export type RuleTable = {
  version: string;
  /** Date the table's sources were retrieved, YYYY-MM-DD. */
  retrieved: string;
  rules: InteractionRule[];
};

export type RuleTableValidation = { ok: true; table: RuleTable } | { ok: false; errors: string[] };

/** Constitution 12: these hosts only, each tied to its publisher. */
export const PUBLISHER_HOSTS: Record<RulePublisher, string> = {
  ODS: 'ods.od.nih.gov',
  NCCIH: 'www.nccih.nih.gov',
};

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isLower = (s: string) => s === s.toLowerCase();

/** A real calendar date written YYYY-MM-DD. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function stringList(v: unknown, where: string, errors: string[]): string[] {
  if (!Array.isArray(v) || v.length === 0) {
    errors.push(`${where} must be a non-empty list`);
    return [];
  }
  const out: string[] = [];
  for (const item of v) {
    if (!isText(item)) errors.push(`${where} has an empty or non-text entry`);
    else if (!isLower(item) || item !== item.trim()) errors.push(`${where} entry "${item}" must be lower case and trimmed`);
    else if (out.includes(item)) errors.push(`${where} lists "${item}" twice`);
    else out.push(item);
  }
  return out;
}

function publisherOf(v: unknown): RulePublisher | null {
  return v === 'ODS' || v === 'NCCIH' ? v : null;
}

function checkUrl(url: string, publisher: RulePublisher | null, where: string, errors: string[]): void {
  let host: string;
  let protocol: string;
  try {
    ({ host, protocol } = new URL(url));
  } catch {
    errors.push(`${where}: sourceUrl "${url}" is not a URL`);
    return;
  }
  if (protocol !== 'https:') errors.push(`${where}: sourceUrl must be https`);
  const known = Object.values(PUBLISHER_HOSTS);
  if (!known.includes(host)) errors.push(`${where}: sourceUrl host ${host} is not ${known.join(' or ')}`);
  else if (publisher && PUBLISHER_HOSTS[publisher] !== host) errors.push(`${where}: publisher ${publisher} does not match ${host}`);
}

/** One rule, or null with the reasons added to `errors`. */
function validateRule(raw: unknown, index: number, errors: string[]): InteractionRule | null {
  const before = errors.length;
  if (!isObj(raw)) {
    errors.push(`rules[${index}] is not an object`);
    return null;
  }
  const where = `rule ${isText(raw.id) ? raw.id : `#${index}`}`;
  const { id, supplement, drugClassLabel, rxClassId, sourceQuote, sourceTitle, sourceUrl, retrieved } = raw;
  if (!isText(id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) errors.push(`${where}: id must be a lower-case slug`);
  if (!isText(supplement) || !isLower(supplement) || supplement !== supplement.trim())
    errors.push(`${where}: supplement must be lower case and non-empty`);
  const supplementSynonyms = stringList(raw.supplementSynonyms, `${where}: supplementSynonyms`, errors);
  if (typeof supplement === 'string' && supplementSynonyms.includes(supplement))
    errors.push(`${where}: supplementSynonyms repeats the supplement name`);
  const drugIngredients = stringList(raw.drugIngredients, `${where}: drugIngredients`, errors);
  if (!isText(drugClassLabel)) errors.push(`${where}: drugClassLabel is empty`);
  if (rxClassId !== null && !(typeof rxClassId === 'string' && /^(VA|MEDRT):[A-Z0-9]+$/.test(rxClassId)))
    errors.push(`${where}: rxClassId must be null or "VA:<id>" / "MEDRT:<id>"`);
  if (!isText(sourceQuote)) errors.push(`${where}: sourceQuote is empty`);
  else if (sourceQuote !== sourceQuote.trim() || /\s{2,}|[\n\t]/.test(sourceQuote))
    errors.push(`${where}: sourceQuote must have its whitespace normalised`);
  if (!isText(sourceTitle)) errors.push(`${where}: sourceTitle is empty`);
  const publisher = publisherOf(raw.publisher);
  if (!publisher) errors.push(`${where}: publisher must be ODS or NCCIH`);
  if (!isText(sourceUrl)) errors.push(`${where}: sourceUrl is empty`);
  else checkUrl(sourceUrl, publisher, where, errors);
  if (!isIsoDate(retrieved)) errors.push(`${where}: retrieved must be a YYYY-MM-DD date`);

  if (errors.length > before || !publisher) return null;
  return {
    id: String(id),
    supplement: String(supplement),
    supplementSynonyms,
    drugIngredients,
    drugClassLabel: String(drugClassLabel),
    rxClassId: typeof rxClassId === 'string' ? rxClassId : null,
    sourceQuote: String(sourceQuote),
    sourceTitle: String(sourceTitle),
    sourceUrl: String(sourceUrl),
    retrieved: String(retrieved),
    publisher,
  };
}

/** Rules for one supplement must agree on its synonyms; ids are unique. */
function checkAcrossRules(rules: InteractionRule[], errors: string[]): void {
  const ids = new Set<string>();
  const synonyms = new Map<string, string>();
  for (const r of rules) {
    if (ids.has(r.id)) errors.push(`rule id ${r.id} is used twice`);
    ids.add(r.id);
    const list = JSON.stringify(r.supplementSynonyms);
    const first = synonyms.get(r.supplement);
    if (first === undefined) synonyms.set(r.supplement, list);
    else if (first !== list) errors.push(`rule ${r.id}: supplementSynonyms differ from another "${r.supplement}" rule`);
  }
}

/** Narrows unknown JSON to a RuleTable, or lists every problem found. */
export function validateRuleTable(raw: unknown): RuleTableValidation {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['the table is not an object'] };
  if (!isText(raw.version)) errors.push('version is empty');
  if (!isIsoDate(raw.retrieved)) errors.push('retrieved must be a YYYY-MM-DD date');
  if (!Array.isArray(raw.rules) || raw.rules.length === 0) return { ok: false, errors: [...errors, 'rules must be a non-empty list'] };
  const entries: unknown[] = raw.rules;
  const rules = entries.flatMap((r, i) => validateRule(r, i, errors) ?? []);
  checkAcrossRules(rules, errors);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, table: { version: String(raw.version), retrieved: String(raw.retrieved), rules } };
}
