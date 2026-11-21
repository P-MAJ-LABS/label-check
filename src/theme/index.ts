/**
 * The one theme (spec/design.md). Light is the default (constitution 9): only an explicit dark
 * system setting switches to dark; "no preference" stays light.
 */
import { useColorScheme } from 'react-native';

import { darkTheme, lightTheme, type Theme } from './tokens';

export { darkTheme, lightTheme, type ColorTokens, type Theme } from './tokens';

export function themeFor(scheme: string | null | undefined): Theme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}

export function useTheme(): Theme {
  return themeFor(useColorScheme());
}
