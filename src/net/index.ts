/** The only network entry point (see netFetch.ts). Adapters (src/dsld, …) import it from here. */
export {
  BLOCK_ALL_REQUESTS,
  containsForbiddenTerm,
  type ForbiddenTermsProvider,
  NetError,
  type NetErrorCode,
  netFetch,
  type NetRequest,
  refusalFor,
  registerForbiddenTerms,
  termsIn,
} from './netFetch';
