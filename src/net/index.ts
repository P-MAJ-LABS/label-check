/** The only network entry point (see netFetch.ts). Adapters (src/dsld, …) import it from here. */
export {
  containsForbiddenTerm,
  type ForbiddenTermsProvider,
  NetError,
  type NetErrorCode,
  netFetch,
  type NetRequest,
  registerForbiddenTerms,
} from './netFetch';
