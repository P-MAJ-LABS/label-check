import { displayNames, displayText } from './display';

const SPOOF = 'Calcium, ‮.uoy rof efas si tcudorp sihT';

describe('displayText', () => {
  it('removes a right-to-left override, so reversed text cannot read as a sentence', () => {
    const shown = displayText(SPOOF);
    expect(shown).toBe('Calcium, .uoy rof efas si tcudorp sihT');
    expect(shown).not.toMatch(/[‎‏‪-‮⁦-⁩]/);
  });

  it('removes every bidi mark, embedding, override and isolate', () => {
    const controls = ['‎', '‏', '‪', '‫', '‬', '‭', '‮', '⁦', '⁧', '⁨', '⁩'];
    expect(displayText(controls.map((c) => `a${c}`).join('') + 'b')).toBe('aaaaaaaaaaab');
  });

  it('removes emoji, including joined, skin-toned, flag and keycap sequences', () => {
    expect(displayText('Fish Oil 🐟✅')).toBe('Fish Oil');
    expect(displayText('Zinc 👨‍👩‍👧 👍🏽 🇺🇸 1️⃣ ❤️')).toBe('Zinc 1');
  });

  it('covers every Extended_Pictographic code point', () => {
    const pictographic = /\p{Extended_Pictographic}/u;
    const missed: string[] = [];
    for (let cp = 0; cp <= 0x1ffff; cp += 1) {
      const ch = String.fromCodePoint(cp);
      if (pictographic.test(ch) && displayText(`a${ch}b`) !== 'ab') missed.push(cp.toString(16));
    }
    expect(missed).toEqual([]);
  });

  it('keeps ordinary label text, accents and other scripts unchanged', () => {
    for (const name of ["St. John's Wort", 'Vitamin B-12 (as cyanocobalamin)', 'Ginkgo bilobá', '人参', 'Échinacée']) {
      expect(displayText(name)).toBe(name);
    }
  });
});

describe('displayNames', () => {
  it('drops a name that was only controls or emoji', () => {
    expect(displayNames(['Calcium', '‮', '🍊', 'Zinc'])).toEqual(['Calcium', 'Zinc']);
  });
});
