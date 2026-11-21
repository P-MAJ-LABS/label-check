import { Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '../theme';

type Props = {
  label: string;
  onPress: () => void;
  /** One primary action per screen (design.md); everything else is secondary. */
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
};

/** A full-width button at least 48 dp tall (design.md "Density"). */
export function Button({ label, onPress, variant = 'primary', disabled = false }: Props) {
  const theme = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: theme.minTouch,
          borderRadius: theme.radius.control,
          paddingHorizontal: theme.space.m,
          paddingVertical: theme.space.s,
          backgroundColor: primary ? theme.colors.accent : theme.colors.surface,
          borderColor: primary ? theme.colors.accent : theme.colors.border,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: primary ? theme.colors.onAccent : theme.colors.accent,
          fontSize: theme.type.body.size,
          lineHeight: theme.type.body.lineHeight,
          fontWeight: '600',
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: '100%', alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
