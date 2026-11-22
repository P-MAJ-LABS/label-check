/**
 * Barcode lookup in the NIH Dietary Supplement Label Database (spec/product.md done-list 5, flow 4;
 * twins/dsld.md). Sends the barcode digits only, through src/net. Backend by
 * `EXPO_PUBLIC_DSLD_MODE`: the public API (empty or `real`) or the fixtures (`twin`).
 */
export { barcodeDigits, comparableDigits, dsldSearchText, expandUpcE, lookupDigits, type Symbology } from './barcode';
export { dsldMode, lookupBarcode } from './lookup';
export { BarcodeScanner } from './scanner';
export { type DsldErrorCode, DsldError, type DsldProduct, type LookupResult } from './types';
export {
  checkProduct,
  failureMessage,
  INVALID_NUMBER,
  LOOKUPS_OFF,
  lookupsEnabled,
  type LookupState,
  NAME_NOT_GIVEN,
  NOT_FOUND,
  REFUSED,
  REFUSED_LIST_UNREADABLE,
  shownFailure,
  SOME_INGREDIENTS_UNREADABLE,
  UNREACHABLE,
  UNREADABLE,
  useBarcodeLookup,
} from './useBarcodeLookup';
