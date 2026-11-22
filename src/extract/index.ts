/**
 * Label text → ingredient names: on device, then the cloud if Remote Config allows it (and, for
 * text the person has not read, once they agree), then text search (spec/architecture.md
 * "Pipeline"). Reports where it ran and why it fell back. Names are normalised with the rule
 * table's vocabulary (src/rules); the model never decides interactions.
 */
export {
  type CloudConsentNeeded,
  type CloudUse,
  extractIngredients,
  type ExtractOptions,
  isReadingCancelled,
  needsCloudConsent,
} from './extract';
