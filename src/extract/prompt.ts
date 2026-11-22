/**
 * The extraction prompt and the defensive reading of the model's answer. The system instruction
 * carries the task and the rule table's supplement vocabulary; the user part is the label text and
 * nothing else (spec/architecture.md "Pipeline" step 2). The model lists names; it is never asked
 * about interactions (constitution 2).
 */
import type { Vocabulary } from '../rules';

/** The system instruction for one vocabulary. Holds no label text and no medication data. */
export function buildSystemInstruction(vocabulary: Vocabulary): string {
  const names = vocabulary.supplements.map(({ name, synonyms }) =>
    synonyms.length > 0 ? `- ${name} (also written: ${synonyms.join(', ')})` : `- ${name}`,
  );
  return [
    'You read the text of a dietary supplement label and list its ingredients.',
    'Reply with JSON only, in exactly this shape: {"ingredients": ["name", "name"]}.',
    'List every ingredient named on the label, in label order, including the "Other ingredients".',
    'Write each name as the label writes it, without amounts, units, % Daily Value, serving sizes or headers.',
    'Do not add anything that is not on the label. Do not comment on safety, doses or interactions.',
    'When a label name is a spelling of one of these supplements, you may write the name before the brackets instead:',
    ...names,
  ].join('\n');
}

/** The text between the first code fence pair, or the whole answer when there is none. */
function unfenced(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  return fenced?.[1] ?? text;
}

/** JSON.parse that reports failure as `undefined` (an unusable answer is a normal outcome, not an error). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** The outermost `{…}` (or `[…]`) in text that may carry prose around it. */
function outermost(text: string, open: string, close: string): unknown {
  const start = text.indexOf(open);
  const end = text.lastIndexOf(close);
  return start === -1 || end <= start ? undefined : parseJson(text.slice(start, end + 1));
}

function asNames(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return null;
  const names = value.map((item: string) => item.trim()).filter((item) => item !== '');
  return names.length > 0 ? names : null;
}

/**
 * The ingredient names in a model answer: `{"ingredients": [...]}`, tolerating code fences and
 * prose around it (and a bare array). Null when the answer is unusable: not JSON, the wrong shape,
 * or no names at all (a label with text always names something, so an empty list is a failure,
 * never "no ingredients").
 */
export function parseIngredientAnswer(text: string): string[] | null {
  const body = unfenced(text);
  const object = outermost(body, '{', '}');
  if (typeof object === 'object' && object !== null && !Array.isArray(object)) {
    return 'ingredients' in object ? asNames(object.ingredients) : null;
  }
  return asNames(outermost(body, '[', ']'));
}
