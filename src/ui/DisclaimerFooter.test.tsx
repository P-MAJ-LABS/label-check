import { render, screen } from '@testing-library/react-native';

import { DISCLAIMER_LINE, DisclaimerFooter } from './DisclaimerFooter';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Link: ({ href, children, ...rest }: { href: string; children: string }) => (
      <Text {...rest} testID={`link:${href}`}>
        {children}
      </Text>
    ),
  };
});

describe('DisclaimerFooter', () => {
  it('is one line that links to the full disclaimer', async () => {
    await render(<DisclaimerFooter />);
    expect(screen.getByText(DISCLAIMER_LINE)).toBeTruthy();
    expect(DISCLAIMER_LINE).not.toMatch(/safe|no risk|\bOK\b/i);
    expect(screen.getByTestId('link:/settings')).toHaveTextContent('Full disclaimer');
  });
});
