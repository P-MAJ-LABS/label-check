import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { lightTheme } from '../theme';
import { Banner, Button, Screen } from './index';

describe('Button', () => {
  it('is a full-width button at least 48 dp tall that calls onPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Check" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Check' });
    expect(button).toHaveStyle({ minHeight: lightTheme.minTouch, width: '100%' });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    await render(<Button label="Check" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Banner', () => {
  it('uses the light blue quick-check colors', async () => {
    await render(<Banner tone="quick" text="Not saved. Cleared when you leave." />);
    expect(screen.getByText('Not saved. Cleared when you leave.')).toHaveStyle({ color: lightTheme.colors.text });
    expect(screen.root).toHaveStyle({ backgroundColor: lightTheme.colors.quickBackground });
  });
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

describe('Screen', () => {
  it('announces its title as a header', async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <Screen title="Sources" />
      </SafeAreaProvider>,
    );
    expect(screen.getByRole('header', { name: 'Sources' })).toBeTruthy();
  });
});
