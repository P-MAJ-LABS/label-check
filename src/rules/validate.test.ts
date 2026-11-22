import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

  /** The bundled table with rule `id` changed. */
  function withRule(id: string, change: (rule: Record<string, unknown>) => Record<string, unknown>) {
    const table = bundled();
    const i = table.rules.findIndex((r) => r.id === id);
    const rule = table.rules[i];
    if (rule === undefined) throw new Error(`no rule ${id}`);
    table.rules[i] = change(rule);
    return table;
  }
  const quoteOf = (id: string) => String(bundled().rules.find((r) => r.id === id)?.sourceQuote);
  const GAP = ' … ';

  it.each([
    [
      'the vitamin K anchor with its pieces reversed',
      () => withRule('vitamin-k-warfarin', (r) => ({ ...r, sourceQuote: quoteOf('vitamin-k-warfarin').split(GAP).reverse().join(GAP) })),
      /vitamin-k-warfarin: sourceQuote is not an honest cut.*not in the order of the source/,
    ],
    [
      'two distant sentences joined without the gap marker',
      () => withRule('vitamin-k-warfarin', (r) => ({ ...r, sourceQuote: quoteOf('vitamin-k-warfarin').replace(GAP, ' ') })),
      /vitamin-k-warfarin: sourceQuote is not an honest cut.*piece 1 is not whole sentences/,
    ],
    [
      'a gap marker between two sentences that are next to each other in the source',
      () =>
        withRule('vitamin-k-bile-acid-sequestrants', (r) => ({
          ...r,
          sourceQuote: quoteOf('vitamin-k-bile-acid-sequestrants').replace('bile acids. They', `bile acids.${GAP}They`),
        })),
      /vitamin-k-bile-acid-sequestrants: sourceQuote is not an honest cut.*next to each other in the source/,
    ],
    [
      'a quote (verbatim, whole sentences) that names none of the rule’s drugs',
      () =>
        withRule('calcium-lithium', (r) => ({
          ...r,
          sourceQuote: 'Calcium supplements may interact with medications, and some medications may affect calcium levels.',
        })),
      /rule calcium-lithium: lithium is neither named in the quote nor a member of a recorded class/,
    ],
    [
      'a drug neither named by the quote nor in the rule’s class',
      () => withRule('kava-benzodiazepines', (r) => ({ ...r, drugIngredients: [...(r.drugIngredients as string[]), 'warfarin'] })),
      /rule kava-benzodiazepines: warfarin is neither named in the quote nor a member of VA:CN302/,
    ],
    [
      'a class id with no committed class snapshot',
      () => withRule('kava-benzodiazepines', (r) => ({ ...r, rxClassId: 'VA:CN999' })),
      /rule kava-benzodiazepines: no class snapshot data\/sources\/classes\/VA-CN999\.json/,
    ],
  ])('fails on %s', (_name, make, message) => {
    const r = run(make());
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
  });

  it('keeps the contraceptive class to its recorded hormone filter', () => {
    const r = run(
      withRule('st-johns-wort-birth-control-pills', (rule) => ({ ...rule, drugIngredients: [...(rule.drugIngredients as string[]), 'ferrous fumarate'] })),
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/st-johns-wort-birth-control-pills: ferrous fumarate is neither named in the quote nor a member of VA:HS200/);
  });

  it('fails when a class snapshot says it kept a member its filter does not keep', () => {
    const dir = mkdtempSync(join(tmpdir(), 'classes-'));
    const classes = join(REPO, 'data/sources/classes');
    for (const file of readdirSync(classes)) copyFileSync(join(classes, file), join(dir, file));
    const snapshot = JSON.parse(readFileSync(join(dir, 'VA-HS200.json'), 'utf8'));
    snapshot.filter.kept = [...snapshot.filter.kept, 'ferrous fumarate'];
    writeFileSync(join(dir, 'VA-HS200.json'), JSON.stringify(snapshot));
    const args = ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(REPO, 'scripts/check-rules.mjs'), `--classes=${dir}`];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/VA-HS200\.json: filter\.kept must be exactly the members found in filter\.keepIfIn/);
  });

  it('covers drugs the quote names by brand or acid form, or through the recorded class (--report)', () => {
    const args = ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(REPO, 'scripts/check-rules.mjs'), '--report'];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('vitamin-k-bile-acid-sequestrants: cholestyramine resin (named by brand Questran)');
    expect(r.stdout).toContain('carnitine-anticonvulsants: valproate (named as valproic acid)');
    expect(r.stdout).toContain('st-johns-wort-birth-control-pills: drospirenone (in VA:HS200)');
    expect(r.stdout).not.toContain('NOT COVERED');
  });
});
