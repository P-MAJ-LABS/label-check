/**
 * Home (spec/design.md "Home"): three big ways to check a label, the My medications row with its
 * count, a smaller quick-check entry, and Sources / Settings in the header. Starting any check
 * forgets the last one and checks against the saved list.
 */
import { type Href, Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { startCheck } from '../check';
import { useMedications } from '../meds';
import { type Theme, useTheme } from '../theme';
import { Screen } from '../ui';

function HeaderLink({ href, label, theme }: { href: Href; label: string; theme: Theme }) {
  return (
    <Link
      href={href}
      accessibilityRole="link"
      style={{ color: theme.colors.accent, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight, padding: theme.space.xs }}
    >
      {label}
    </Link>
  );
}

/** One of the three big actions: a tall tile with a heading and a short line under it. */
function BigAction({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          gap: theme.space.xs,
          padding: theme.space.m,
          minHeight: theme.minTouch * 2,
          borderRadius: theme.radius.card,
          backgroundColor: theme.colors.accent,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={{ color: theme.colors.onAccent, fontSize: theme.type.heading.size, lineHeight: theme.type.heading.lineHeight, fontWeight: '700' }}>
        {label}
      </Text>
      <Text style={{ color: theme.colors.onAccent, fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight }}>
        {hint}
      </Text>
    </Pressable>
  );
}

function medicationCount(count: number): string {
  return count === 0 ? 'None saved yet' : count === 1 ? '1 saved' : `${count} saved`;
}

export default function HomeRoute() {
  const theme = useTheme();
  const router = useRouter();
  const { medications } = useMedications();
  const begin = (href: Href) => {
    startCheck();
    router.push(href);
  };
  const body = { fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };

  return (
    <Screen
      title="Label Check"
      actions={
        <View style={[styles.header, { gap: theme.space.s }]}>
          <HeaderLink href="/sources" label="Sources" theme={theme} />
          <HeaderLink href="/settings" label="Settings" theme={theme} />
        </View>
      }
    >
      <BigAction label="Scan label" hint="Take a photo of the ingredients" onPress={() => begin('/check/photo')} />
      <BigAction label="Scan barcode" hint="Look the product up by its barcode" onPress={() => begin('/check/barcode')} />
      <BigAction label="Type ingredients" hint="Type or paste the ingredient list" onPress={() => begin('/check/type')} />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`My medications, ${medicationCount(medications.length)}`}
        onPress={() => router.push('/meds')}
        style={[
          styles.row,
          { minHeight: theme.minTouch, padding: theme.space.m, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <Text style={[body, styles.grow, { color: theme.colors.text, fontWeight: '600' }]}>My medications</Text>
        <Text style={[body, { color: theme.colors.textMuted }]}>{`${medicationCount(medications.length)}  ›`}</Text>
      </Pressable>

      <Link
        href="/quick"
        accessibilityRole="link"
        style={{ color: theme.colors.accent, fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight, paddingVertical: theme.space.s, textAlign: 'center' }}
      >
        Quick check for someone else
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row' },
  tile: { width: '100%', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  grow: { flex: 1 },
});
