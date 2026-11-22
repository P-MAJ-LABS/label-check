/**
 * Home (spec/design.md "Home"): three big ways to check a label, the My medications row with its
 * count, a smaller quick-check entry, and Sources / Settings in the header. Starting any check
 * forgets the last one and checks against the saved list.
 */
import { type Href, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { startCheck } from '../check';
import { useMedications } from '../meds';
import { useTheme } from '../theme';
import { Banner, Screen, TextLink } from '../ui';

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

/** The row's count. A list that can't be read is never "None saved yet": it may hold medications. */
function medicationCount(count: number, unreadableList: boolean): string {
  if (unreadableList) return "Can't be read";
  return count === 0 ? 'None saved yet' : count === 1 ? '1 saved' : `${count} saved`;
}

export default function HomeRoute() {
  const theme = useTheme();
  const router = useRouter();
  const { medications, loadError } = useMedications();
  const count = medicationCount(medications.length, loadError !== null);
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
          <TextLink href="/sources" label="Sources" />
          <TextLink href="/settings" label="Settings" />
        </View>
      }
    >
      <BigAction label="Scan label" hint="Take a photo of the ingredients" onPress={() => begin('/check/photo')} />
      <BigAction label="Scan barcode" hint="Look the product up by its barcode" onPress={() => begin('/check/barcode')} />
      <BigAction label="Type ingredients" hint="Type or paste the ingredient list" onPress={() => begin('/check/type')} />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`My medications, ${count}`}
        onPress={() => router.push('/meds')}
        style={[
          styles.row,
          { minHeight: theme.minTouch, padding: theme.space.m, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        <Text style={[body, styles.grow, { color: theme.colors.text, fontWeight: '600' }]}>My medications</Text>
        <Text style={[body, { color: theme.colors.textMuted }]}>{`${count}  ›`}</Text>
      </Pressable>
      {/* The same sentence My medications shows: nothing is sent until the list can be read. */}
      {loadError !== null ? <Banner tone="notice" text={loadError} /> : null}

      <TextLink href="/quick" label="Quick check for someone else" size="caption" align="center" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  tile: { width: '100%', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  grow: { flex: 1 },
});
