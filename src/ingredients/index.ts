/**
 * The deterministic label splitter: the no-AI path of src/extract, and the AI twin's answer. Pure
 * code: no AI, no network. Normalising a name to the rule table's vocabulary is src/rules' job.
 */
export { displayNames, displayText, withoutControlsOrEmoji } from './display';
export { joinLineBreakHyphens, splitLabelText, stripAmounts } from './split';
