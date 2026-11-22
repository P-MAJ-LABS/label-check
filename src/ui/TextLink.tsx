import { type Href, Link } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '../theme';

type Props = {
  href: Href;
  label: string;
  /** `caption` for small print (footer, secondary entries); the tap target stays 48 dp either way. */
  size?: 'body' | 'caption';
  /** `center` for a link on its own line. */
  align?: 'start' | 'center';
  underline?: boolean;
  /** Go back to `href` if it is already in the stack (popping what is above it) instead of opening it again. */
  dismissTo?: boolean;
};

/**
 * An in-app text link in the accent color whose tap target is at least 48 dp tall
 * (design.md "Density") whatever its text size.
 */
export function TextLink({ href, label, size = 'body', align = 'start', underline = false, dismissTo = false }: Props) {
  const theme = useTheme();
  const type = size === 'caption' ? theme.type.caption : theme.type.body;
  return (
    <Link href={href} dismissTo={dismissTo} asChild>
      <Pressable
        accessibilityRole="link"
        // Link's asChild slot refuses a style array: it must be one flat object.
        style={StyleSheet.flatten([
          styles.target,
          { minHeight: theme.minTouch, paddingHorizontal: theme.space.xs },
          align === 'center' ? styles.center : styles.start,
        ])}
      >
        <Text
          style={{
            color: theme.colors.accent,
            fontSize: type.size,
            lineHeight: type.lineHeight,
            textDecorationLine: underline ? 'underline' : 'none',
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  target: { justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  center: { alignSelf: 'center' },
});
