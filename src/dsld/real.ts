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

/** Ingredient names read from the database, and how many entries had no name that could be read. */
type Names = { names: string[]; skipped: number };

/**
 * The names in a list of `{name}` objects (a bare string entry counts as its name). An entry
 * whose name is missing or not text is skipped and counted, so the screen can say so; a
 * field that is there but is not a list counts as one skipped entry.
 */
function names(list: unknown): Names {
  if (list === undefined || list === null) return { names: [], skipped: 0 };
  if (!Array.isArray(list)) return { names: [], skipped: 1 };
  const read: Names = { names: [], skipped: 0 };
  for (const entry of list) {
    const name = typeof entry === 'string' ? entry : isRecord(entry) ? entry.name : undefined;
    // A blank name is an empty row, not a lost ingredient: dropped without counting.
    if (typeof name !== 'string') read.skipped += 1;
    else if (name.trim() !== '') read.names.push(name.trim());
  }
  return read;
}

/** The label's ingredients when a search hit has none: its ingredient rows, then its other ingredients. */
function labelIngredients(label: Json): Names {
  const other = isRecord(label.otheringredients) ? label.otheringredients.ingredients : undefined;
  const rows = names(label.ingredientRows);
  const rest = names(other);
  return { names: [...rows.names, ...rest.names], skipped: rows.skipped + rest.skipped };
}

function product(id: string, fields: Json, label: Json | null): DsldProduct {
  const fromHit = names(fields.allIngredients);
  const read = fromHit.names.length > 0 || label === null ? fromHit : labelIngredients(label);
  const found: DsldProduct = {
    found: true,
    // Empty when the database gives no name as text: the screen says so rather than inventing one.
    productName: text(fields.fullName) || (label === null ? '' : text(label.fullName)),
    brand: text(fields.brandName) || (label === null ? '' : text(label.brandName)),
    ingredients: [...new Set(read.names)],
    dsldId: id,
  };
  return read.skipped > 0 ? { ...found, unreadableIngredients: read.skipped } : found;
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

/**
 * The hit whose label has these digits. A label that fails to load skips its hit, so a later hit
 * can still match; but when none matched and any label failed, the product may be the one that
 * could not be checked, so the lookup fails (with a network failure when there was one) instead
 * of answering "not found".
 */
async function confirmedHit(hits: Hit[], digits: string, signal: AbortSignal): Promise<LookupResult> {
  let failed: DsldError | null = null;
  for (const { id, fields } of hits) {
    if (typeof fields.upcSku === 'string') {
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
      if (failed === null || failed.code !== 'ERR_NETWORK') failed = error;
      continue;
    }
    if (label !== null && typeof label.upcSku === 'string' && comparableDigits(label.upcSku) === digits) {
      return product(id, fields, label);
    }
  }
  if (failed !== null) throw failed;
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
