/**
 * Design tokens from spec/design.md: a calm, clean pharmacy counter. White background, very light
 * grey surfaces, one teal accent, amber for flags, light blue for the quick-check banner. No green,
 * no red/green pairs. Every screen styles itself from these tokens only.
 */

export type ColorTokens = {
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  /** Primary actions, links and focus. */
  accent: string;
  onAccent: string;
  /** Interaction flag cards (design.md "Flags"). Text on them stays `text`. */
  flagBackground: string;
  flagBorder: string;
  /** Quick check banner (design.md "Quick check"). */
  quickBackground: string;
  quickBorder: string;
};

export type Theme = {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  space: typeof space;
  radius: typeof radius;
  type: typeof type;
  /** Smallest height of anything tappable (design.md: buttons at least 48 dp). */
  minTouch: number;
  /** Web is a centred column this wide (design.md). */
  webColumnWidth: number;
};

/** 16 is the gutter (design.md "Density"). */
export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 32 } as const;

export const radius = { control: 12, card: 12, pill: 999 } as const;

/**
 * System font; sizes in sp, line height 1.4 (design.md "Type"). Text keeps the system font scale
 * (React Native's default `allowFontScaling`).
 */
export const type = {
  title: { size: 28, lineHeight: 39 },
  heading: { size: 22, lineHeight: 31 },
  body: { size: 17, lineHeight: 24 },
  /** Badges and small print only. */
  caption: { size: 15, lineHeight: 21 },
} as const;

const lightColors: ColorTokens = {
  background: '#FFFFFF',
  surface: '#F5F7F8',
  border: '#D9E0E3',
  // Dark grey: AA on white, on #F5F7F8, on the amber card and on the blue banner.
  text: '#1F2933',
  textMuted: '#52606D',
  accent: '#0F766E',
  onAccent: '#FFFFFF',
  flagBackground: '#FFF7E6',
  flagBorder: '#F59E0B',
  quickBackground: '#EFF6FF',
  quickBorder: '#BFDBFE',
};

const darkColors: ColorTokens = {
  background: '#101415',
  surface: '#1A2123',
  border: '#2E3A3D',
  text: '#E8EEF0',
  textMuted: '#A7B4B8',
  // Lighter teal so links and buttons keep AA contrast on the dark background.
  accent: '#2DD4BF',
  onAccent: '#0B1F1D',
  flagBackground: '#33260C',
  flagBorder: '#F59E0B',
  quickBackground: '#162236',
  quickBorder: '#2B4A7A',
};

const base = { space, radius, type, minTouch: 48, webColumnWidth: 480 };

export const lightTheme: Theme = { ...base, scheme: 'light', colors: lightColors };

export const darkTheme: Theme = { ...base, scheme: 'dark', colors: darkColors };
