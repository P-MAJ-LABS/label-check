import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { lightTheme } from '../theme';
import { TextLink } from './TextLink';

describe('TextLink', () => {
  it('renders inside the real router, has a 48 dp target, and navigates', async () => {
    // The real expo-router Link: its asChild slot throws on a style array, which a mock would hide.
    await renderRouter({
      index: () => <TextLink href="/next" label="Full disclaimer" size="caption" underline />,
      next: () => <Text>Next screen</Text>,
    });
    const link = screen.getByRole('link', { name: 'Full disclaimer' });
    expect(link).toHaveStyle({ minHeight: lightTheme.minTouch });
    await fireEvent.press(link);
    expect(await screen.findByText('Next screen')).toBeTruthy();
  });
});
