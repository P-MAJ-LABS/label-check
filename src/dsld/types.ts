/** The barcode lookup's contract (twins/dsld.md "Contract"). */

/** A product the label database knows by this barcode. */
export type DsldProduct = {
  found: true;
  productName: string;
  /** Empty when the database gives no brand. */
  brand: string;
  /** Ingredient names as the database lists them, in label order. */
  ingredients: string[];
  dsldId: string;
  /**
   * How many of the database's ingredient entries had no name that could be read (not text, or
   * missing); left out when every entry was read. The screen says some couldn't be read.
   */
  unreadableIngredients?: number;
};

export type LookupResult = DsldProduct | { found: false };

/**
 * `ERR_NETWORK`: the database could not be reached (offline, timed out, server error), or
 * Label Check refused to send the request (`refused`: src/net's medication guard).
 * `ERR_BAD_RESPONSE`: it answered with something that is not the expected JSON.
 */
export type DsldErrorCode = 'ERR_NETWORK' | 'ERR_BAD_RESPONSE';

export class DsldError extends Error {
  override name = 'DsldError';
  constructor(
    readonly code: DsldErrorCode,
    message: string,
    /** True when src/net refused to send the request; nothing left the phone. */
    readonly refused = false,
  ) {
    super(message);
  }
}

