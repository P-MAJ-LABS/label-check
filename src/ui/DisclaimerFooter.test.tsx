import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { lightTheme } from '../theme';
import { DISCLAIMER_LINE, DisclaimerFooter } from './DisclaimerFooter';

jest.mock('expo-router', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Link: ({ href, children }: { href: string; children: ReactNode }) => <View testID={`link:${href}`}>{children}</View>,
  };
});

describe('DisclaimerFooter', () => {
  it('is one line that links to the full disclaimer with a 48 dp target', async () => {
    await render(<DisclaimerFooter />);
    expect(screen.getByText(DISCLAIMER_LINE)).toBeTruthy();
    expect(DISCLAIMER_LINE).not.toMatch(/safe|no risk|\bOK\b/i);
    expect(screen.getByTestId('link:/welcome')).toHaveTextContent('Full disclaimer');
    expect(screen.getByRole('link', { name: 'Full disclaimer' })).toHaveStyle({ minHeight: lightTheme.minTouch });
  });
});
