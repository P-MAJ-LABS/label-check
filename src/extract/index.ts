/**
 * Label text → ingredient names: on device, then the cloud if Remote Config allows it, then text
 * search (spec/architecture.md "Pipeline"). Reports where it ran and why it fell back. Names are
 * normalised with the rule table's vocabulary (src/rules); the model never decides interactions.
 */
export { extractIngredients } from './extract';
