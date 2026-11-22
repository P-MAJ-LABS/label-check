import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { getRuleTable } from '../rules';
import { lightTheme } from '../theme';
import type { CheckFlag, InteractionRule } from '../types';
import { FlagCard, retrievedDate, supplementName } from './FlagCard';

function rule(id: string): InteractionRule {
  const found = getRuleTable().rules.find((r) => r.id === id);
  if (found === undefined) throw new Error(`rule ${id} missing from the bundled table`);
  return found;
}

function flag(r: InteractionRule, medicationName: string, drugIngredient: string): CheckFlag {
  return { rule: r, labelIngredient: r.supplement, supplement: r.supplement, medicationId: 'm1', medicationName, drugIngredient };
}

describe('FlagCard', () => {
  it('asks the pharmacist, quotes the source verbatim, attributes it, links it and dates it', async () => {
    const r = rule('vitamin-k-warfarin');
    await render(<FlagCard flag={flag(r, 'Coumadin (warfarin)', 'warfarin')} />);

    expect(screen.getByRole('header', { name: 'Ask your pharmacist about taking vitamin K with Coumadin (warfarin)' })).toBeTruthy();
    // The quote is the table's sentence unchanged, inside quotation marks.
    expect(screen.getByText(`“${r.sourceQuote}”`)).toBeTruthy();
    expect(screen.getByText('NIH Office of Dietary Supplements, Vitamin K: Fact Sheet for Health Professionals')).toBeTruthy();
    expect(screen.getByText(`Retrieved ${retrievedDate(r.retrieved)}`)).toBeTruthy();
    expect(retrievedDate('2026-11-21')).toBe('21 November 2026');

    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await fireEvent.press(screen.getByRole('link', { name: 'Read the source' }));
    expect(openURL).toHaveBeenCalledWith('https://ods.od.nih.gov/factsheets/VitaminK-HealthProfessional/');
  });

  it('names NCCIH in full for an NCCIH rule', async () => {
    const r = rule(getRuleTable().rules.find((x) => x.supplement === "st. john's wort" && x.drugIngredients.includes('digoxin'))?.id ?? '');
    await render(<FlagCard flag={flag(r, 'Lanoxin (digoxin)', 'digoxin')} />);
    expect(screen.getByRole('header', { name: "Ask your pharmacist about taking St. John's wort with Lanoxin (digoxin)" })).toBeTruthy();
    expect(screen.getByText(`National Center for Complementary and Integrative Health, ${r.sourceTitle}`)).toBeTruthy();
  });

  it('is amber with dark text, never red or green', async () => {
    await render(<FlagCard flag={flag(rule('vitamin-k-warfarin'), 'warfarin', 'warfarin')} />);
    expect(screen.root).toHaveStyle({ backgroundColor: lightTheme.colors.flagBackground, borderColor: lightTheme.colors.flagBorder });
  });

  it('writes supplement names as people do, changing nothing else', () => {
    expect(supplementName('vitamin b12')).toBe('vitamin B12');
    expect(supplementName('coenzyme q10')).toBe('coenzyme Q10');
    expect(supplementName("st. john's wort")).toBe("St. John's wort");
    expect(supplementName('omega-3 fatty acids')).toBe('omega-3 fatty acids');
  });
});
