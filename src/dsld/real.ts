/**
 * The real NIH DSLD lookup (twins/dsld.md "Real call"), over netFetch only. The search request
 * carries the barcode's digits and nothing else (constitution 5).
 *
 * What the live v9 API returns (checked by hand 2026-11-21; it differs from twins/dsld.md):
 * - `search-filter` answers `{hits: [{_id, _source: {fullName, brandName, allIngredients: [{name}]}}], stats}`.
 *   Its hits carry NO `upcSku`, and `q=<bare digits>` finds nothing: the UPC is matched only as the
 *   quoted phrase DSLD stores (see `dsldSearchText`).
 * - `label/<id>` carries `upcSku` ("6 69439 85731 1"), `fullName`, `brandName`, `ingredientRows`
 *   and `otheringredients.ingredients`; an unknown id answers a JSON array.
 * So a hit is kept only when its `upcSku` (in the hit, or else from its label) has the scanned
 * digits. Hits are also accepted in Elasticsearch's `{hits: {hits: [...]}}` form and flat (no
 * `_source`), the shapes twins/dsld.md and older API versions describe.
 */
import { NetError, netFetch } from '../net';
import { comparableDigits, dsldSearchText } from './barcode';
import { type DsldProduct, DsldError, type LookupResult } from './types';

const API = 'https://api.ods.od.nih.gov/dsld/v9';
/** A whole lookup (search plus label confirmations) that has not finished in this long is unreachable. */
export const LOOKUP_DEADLINE_MS = 30_000;

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** GET `url` and parse its JSON. Every failure becomes a DsldError the screen can word. */
async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  if (signal.aborted) throw new DsldError('ERR_NETWORK', 'DSLD lookup stopped (deadline or cancelled).');
  let body: string;
  try {
    const response = await netFetch(url, { signal });
    if (!response.ok) {
      const unreachable = response.status >= 500 || response.status === 429;
      throw new DsldError(unreachable ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE', `DSLD answered HTTP ${response.status}.`);
    }
    body = await response.text();
  } catch (error) {
    if (error instanceof DsldError) throw error;
    if (error instanceof NetError) throw new DsldError('ERR_NETWORK', error.message, true);
    throw new DsldError('ERR_NETWORK', `DSLD could not be reached (${error instanceof Error ? error.name : typeof error}).`);
  }
  try {
    return JSON.parse(body);
  } catch {
    // The body is the database's, never the person's: only that it was not JSON is reported.
    throw new DsldError('ERR_BAD_RESPONSE', 'DSLD answered with something that is not JSON.');
  }
}

/** One search hit, flattened: its id and its fields (from `_source` when present). */
type Hit = { id: string; fields: Json };

function hitsOf(body: unknown): Hit[] {
  if (!isRecord(body)) throw new DsldError('ERR_BAD_RESPONSE', 'DSLD search answer is not an object.');
  const outer = body.hits;
  const list = Array.isArray(outer) ? outer : isRecord(outer) && Array.isArray(outer.hits) ? outer.hits : null;
  if (list === null) throw new DsldError('ERR_BAD_RESPONSE', 'DSLD search answer has no hits list.');
  return list.filter(isRecord).map((hit) => {
    const fields = isRecord(hit._source) ? hit._source : hit;
    const id = hit._id ?? fields.id;
    return { id: typeof id === 'number' || typeof id === 'string' ? String(id) : '', fields };
  });
}

/** Names of a list of `{name}` objects, skipping anything else. */
const names = (list: unknown): string[] => (Array.isArray(list) ? list.filter(isRecord).map((i) => text(i.name)) : []);

/** The label's ingredients when a search hit has none: its ingredient rows, then its other ingredients. */
function labelIngredients(label: Json): string[] {
  const other = isRecord(label.otheringredients) ? label.otheringredients.ingredients : undefined;
  return [...names(label.ingredientRows), ...names(other)];
}

function product(id: string, fields: Json, label: Json | null): DsldProduct {
  const fromHit = names(fields.allIngredients);
  const ingredients = fromHit.length > 0 || label === null ? fromHit : labelIngredients(label);
  return {
    found: true,
    productName: text(fields.fullName) || (label === null ? '' : text(label.fullName)),
    brand: text(fields.brandName) || (label === null ? '' : text(label.brandName)),
    ingredients: [...new Set(ingredients.filter((name) => name !== ''))],
    dsldId: id,
  };
}

/** The label's record, or null when DSLD has none for this id (it answers an array then). */
async function fetchLabel(id: string, signal: AbortSignal): Promise<Json | null> {
  if (!/^\d+$/.test(id)) return null;
  const label = await getJson(`${API}/label/${id}`, signal);
  return isRecord(label) ? label : null;
}

/** Aborts with the caller's signal (cancel, screen gone) or at the lookup deadline. */
function lookupSignal(outer: AbortSignal | undefined): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, LOOKUP_DEADLINE_MS);
  if (outer?.aborted) abort();
  outer?.addEventListener('abort', abort);
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', abort);
    },
  };
}

/** The hit whose label has these digits, or null. A label that fails to load skips its hit. */
async function confirmedHit(hits: Hit[], digits: string, signal: AbortSignal): Promise<LookupResult> {
  let failed: DsldError | null = null;
  let answered = 0;
  for (const { id, fields } of hits) {
    if (typeof fields.upcSku === 'string') {
      answered += 1;
      if (comparableDigits(fields.upcSku) === digits) return product(id, fields, null);
      continue;
    }
    // The live API leaves upcSku out of search hits: read it from the hit's label.
    let label: Json | null;
    try {
      label = await fetchLabel(id, signal);
    } catch (error) {
      // Refused by src/net, or out of time: the whole lookup stops. Any other failure (a 404, a
      // 5xx, a broken answer) skips this hit; the lookup fails only if every label failed.
      if (!(error instanceof DsldError) || error.refused || signal.aborted) throw error;
      console.warn(`[dsld] a label could not be read (${error.code}); trying the next hit.`);
      failed = error;
      continue;
    }
    answered += 1;
    if (label !== null && typeof label.upcSku === 'string' && comparableDigits(label.upcSku) === digits) {
      return product(id, fields, label);
    }
  }
  if (failed !== null && answered === 0) throw failed;
  return { found: false };
}

export async function realLookup(upc: string, outer?: AbortSignal): Promise<LookupResult> {
  const digits = comparableDigits(upc);
  if (digits === '') return { found: false };
  const { signal, done } = lookupSignal(outer);
  try {
    const query = new URLSearchParams({ q: dsldSearchText(upc), size: '5' });
    const hits = hitsOf(await getJson(`${API}/search-filter?${query.toString()}`, signal));
    return await confirmedHit(hits, digits, signal);
  } finally {
    done();
  }
}
