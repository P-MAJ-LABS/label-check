import { buildVocabulary } from '../rules';
import type { InteractionRule } from '../types';
import { buildSystemInstruction, parseIngredientAnswer } from './prompt';

describe('parseIngredientAnswer', () => {
  it('reads the JSON asked for', () => {
    expect(parseIngredientAnswer('{"ingredients": ["Vitamin K", " Calcium "]}')).toEqual(['Vitamin K', 'Calcium']);
  });

  it('tolerates code fences and prose around the JSON', () => {
    const answer = 'Here you go:\n```json\n{"ingredients": ["Zinc", "Copper"]}\n```\nLet me know if you need more.';
    expect(parseIngredientAnswer(answer)).toEqual(['Zinc', 'Copper']);
    expect(parseIngredientAnswer('Sure! {"ingredients": ["Iron"]} Hope that helps.')).toEqual(['Iron']);
  });

  it('accepts a bare array', () => {
    expect(parseIngredientAnswer('["Kava", "Ginkgo"]')).toEqual(['Kava', 'Ginkgo']);
  });

  it.each([
    ['not JSON', 'Vitamin K, Calcium'],
    ['broken JSON', '{"ingredients": ["Vitamin K",'],
    ['wrong shape', '{"items": ["Vitamin K"]}'],
    ['non-string names', '{"ingredients": ["Vitamin K", 5]}'],
    ['no names at all', '{"ingredients": []}'],
    ['only blank names', '{"ingredients": ["  "]}'],
  ])('is null for an unusable answer: %s', (_case, answer) => {
    expect(parseIngredientAnswer(answer)).toBeNull();
  });
});

describe('buildSystemInstruction', () => {
  const rule = (supplement: string, supplementSynonyms: string[]): InteractionRule => ({
    id: supplement,
    supplement,
    supplementSynonyms,
    drugIngredients: ['warfarin'],
    drugClassLabel: 'warfarin',
    rxClassId: null,
    sourceQuote: 'quote',
    sourceTitle: 'title',
    sourceUrl: 'https://ods.od.nih.gov/',
    retrieved: '2026-01-01',
    publisher: 'ODS',
  });

  it('asks for JSON names only and lists the vocabulary with its synonyms', () => {
    const system = buildSystemInstruction(buildVocabulary([rule('vitamin k', ['phylloquinone']), rule('kava', [])]));
    expect(system).toContain('{"ingredients": ["name", "name"]}');
    expect(system).toContain('without amounts');
    expect(system).toContain('- kava\n');
    expect(system).toContain('- vitamin k (also written: phylloquinone)');
  });

  it('carries no drug names: the model is never asked about interactions', () => {
    const system = buildSystemInstruction(buildVocabulary([rule('vitamin k', [])]));
    expect(system).not.toMatch(/warfarin/i);
    expect(system).toContain('Do not comment on safety, doses or interactions.');
  });
});
