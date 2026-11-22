/** Picks the DSLD backend from `EXPO_PUBLIC_DSLD_MODE`: empty or `real` → the public API, `twin` → fixtures. */
import { realLookup } from './real';
import { twinLookup } from './twin';
import type { LookupResult } from './types';

export type DsldMode = 'real' | 'twin';

/** Read with the literal name so Expo inlines it at build time (.env.example documents it). */
export function dsldMode(): DsldMode {
  const raw = process.env.EXPO_PUBLIC_DSLD_MODE?.trim() ?? '';
  if (raw === '' || raw === 'real') return 'real';
  if (raw === 'twin') return 'twin';
  console.warn(`[dsld] EXPO_PUBLIC_DSLD_MODE is "${raw}"; expected empty, "real" or "twin". Using the real database.`);
  return 'real';
}

/**
 * Looks a barcode up in NIH DSLD (twins/dsld.md). Rejects with a DsldError only. `signal` stops a
 * real lookup early (cancel, screen gone); the real lookup also stops itself after 30 s.
 */
export function lookupBarcode(upc: string, signal?: AbortSignal): Promise<LookupResult> {
  return dsldMode() === 'twin' ? twinLookup(upc) : realLookup(upc, signal);
}
