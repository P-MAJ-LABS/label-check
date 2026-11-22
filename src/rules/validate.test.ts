import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { getRuleTable, validateRuleTable } from './index';

const REPO = resolve(__dirname, '../..');
const bundled = (): { version: string; retrieved: string; rules: Record<string, unknown>[] } =>
  JSON.parse(readFileSync(join(REPO, 'data/interactions.json'), 'utf8'));

/** The bundled table with its first rule changed. */
function withFirstRule(change: Record<string, unknown>) {
  const table = bundled();
  table.rules[0] = { ...table.rules[0], ...change };
  return table;
}

describe('validateRuleTable', () => {
  it('accepts the bundled table', () => {
    const table = getRuleTable();
    expect(table.version).toBeTruthy();
    expect(table.rules.length).toBeGreaterThanOrEqual(20);
    expect(new Set(table.rules.map((r) => r.supplement)).size).toBeGreaterThanOrEqual(15);
  });

  it.each([
    ['a duplicate id', () => withFirstRule({ id: bundled().rules[1]?.id }), /used twice/],
    ['an http URL', () => withFirstRule({ sourceUrl: 'http://ods.od.nih.gov/factsheets/VitaminK-HealthProfessional/' }), /https/],
    ['another host', () => withFirstRule({ sourceUrl: 'https://medlineplus.gov/druginfo/herb_All.html' }), /host/],
    ['a publisher that does not match the URL', () => withFirstRule({ publisher: 'NCCIH' }), /does not match/],
    ['an upper-case drug ingredient', () => withFirstRule({ drugIngredients: ['Warfarin'] }), /lower case/],
    ['no drug ingredients', () => withFirstRule({ drugIngredients: [] }), /non-empty list/],
    ['an empty quote', () => withFirstRule({ sourceQuote: '  ' }), /sourceQuote is empty/],
    ['an impossible date', () => withFirstRule({ retrieved: '2026-02-30' }), /YYYY-MM-DD/],
    ['an unknown class id form', () => withFirstRule({ rxClassId: 'judgement' }), /rxClassId/],
    ['synonyms that differ between rules for one supplement', () => withFirstRule({ supplementSynonyms: ['phytonadione'] }), /differ/],
  ])('rejects %s', (_name, make, message) => {
    const result = validateRuleTable(make());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join('\n')).toMatch(message);
  });
});

describe('scripts/check-rules.mjs', () => {
  const run = (table?: unknown) => {
    const args = ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(REPO, 'scripts/check-rules.mjs')];
    if (table !== undefined) {
      const file = join(mkdtempSync(join(tmpdir(), 'rules-')), 'interactions.json');
      writeFileSync(file, JSON.stringify(table));
      args.push(file);
    }
    return spawnSync(process.execPath, args, { encoding: 'utf8' });
  };

  it('passes on the bundled table', () => {
    const r = run();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  const quote = String(bundled().rules[0]?.sourceQuote);
  it.each([
    ['a paraphrased quote', () => withFirstRule({ sourceQuote: quote.replace('can interact', 'may interact') }), /not whole sentences/],
    ['a quote trimmed mid-sentence', () => withFirstRule({ sourceQuote: quote.replace(/ \[7,8\]\.$/, '') }), /not whole sentences/],
    ['a missing anchor', () => withFirstRule({ drugIngredients: ['phenprocoumon'] }), /anchor missing: vitamin k with warfarin/],
    ['a title that differs from its source file', () => withFirstRule({ sourceTitle: 'Vitamin K' }), /sourceTitle differs/],
    [
      'a drug the lexicon does not have and the allow-list does not excuse',
      () => withFirstRule({ drugIngredients: ['warfarin', 'zzqxamine'] }),
      /zzqxamine resolves to no ingredient/,
    ],
  ])('fails on %s', (_name, make, message) => {
    const r = run(make());
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
  });
});
