import { darkTheme, lightTheme, themeFor } from './index';

describe('theme', () => {
  it('is light unless the system explicitly asks for dark (constitution 9)', () => {
    expect(themeFor(null)).toBe(lightTheme);
    expect(themeFor(undefined)).toBe(lightTheme);
    expect(themeFor('light')).toBe(lightTheme);
    expect(themeFor('dark')).toBe(darkTheme);
  });

  it('uses the design.md colors in light mode', () => {
    expect(lightTheme.colors).toMatchObject({
      background: '#FFFFFF',
      surface: '#F5F7F8',
      accent: '#0F766E',
      flagBackground: '#FFF7E6',
      flagBorder: '#F59E0B',
      quickBackground: '#EFF6FF',
    });
  });

  it('keeps touch targets at 48 dp and body text at 17 sp', () => {
    expect(lightTheme.minTouch).toBeGreaterThanOrEqual(48);
    expect(lightTheme.type.body.size).toBe(17);
  });
});
