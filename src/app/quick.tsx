/**
 * Quick check for someone else (spec/product.md done-list 9, flow 6): a staff member enters a
 * customer's medications for this check only, then checks a label by any method against that list,
 * never their own saved one. The list is held in memory (src/meds `quickCheckList`), never saved.
 *
 * "Leaving" (the list is cleared): this screen unmounts (back to home), or anything other than a
 * check step is opened above it (home, My medications, Settings…), watched through the root
 * stack's `state` event, which reaches this screen even while it is covered. Going on to
 * type/photo/barcode, review and the result, and back again (the result's "Check another label"
 * returns here for the same customer), stays in quick check and keeps the list. Backgrounding the
 * app clears it too (in src/meds), except during a system dialog wrapped in `whileSystemDialog`.
 */
import { type Href, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { startCheck } from '../check';
import { type AddResult, quickCheckList, stillInQuickCheck, useQuickCheckList } from '../meds';
import { type Theme, useTheme } from '../theme';
import type { MedicationChoice, StoredMedication } from '../types';
import { Banner, Button, MedSearch, Screen } from '../ui';

const QUICK_BANNER = 'Not saved. Cleared when you leave.';

/** What to tell the person after an add, or null when it was simply added. */
function addMessage(result: AddResult): string | null {
  if (result.status === 'duplicate') return `${result.medication.displayName} is already in this list.`;
  if (result.status === 'too-short') return "Type at least 3 letters to add a name that isn't in the list.";
  return null;
}

/** Clears the quick-check list when the person leaves quick check (see the file comment). */
function useClearOnLeave(): void {
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener('state', (event) => {
        if (!stillInQuickCheck(event.data.state.routes.map((route) => route.name))) quickCheckList().clear();
      }),
    [navigation],
  );
  // Only on unmount: re-subscribing above (a new navigation object) must not clear the list.
  useEffect(() => () => quickCheckList().clear(), []);
}

export default function QuickRoute() {
  const theme = useTheme();
  const router = useRouter();
  const list = quickCheckList();
  const medications = useQuickCheckList(list);
  const [message, setMessage] = useState<string | null>(null);
  useClearOnLeave();

  const add = (choice: MedicationChoice) => setMessage(addMessage(list.add(choice)));
  // The result reads this list each time it renders, so a list cleared meanwhile is never checked.
  const begin = (href: Href) => {
    startCheck({ kind: 'quick', read: () => list.list() });
    router.push(href);
  };

  return (
    <Screen title="Quick check">
      <Banner tone="quick" text={QUICK_BANNER} />
      {message !== null ? <Banner tone="notice" text={message} /> : null}
      <Text accessibilityRole="header" style={text(theme, 'heading')}>
        The customer&apos;s medications
      </Text>
      {medications.length === 0 ? (
        <Text style={text(theme, 'muted')}>None added yet. Add each medicine the customer takes.</Text>
      ) : (
        <View style={{ gap: theme.space.s }}>
          {medications.map((m) => (
            <QuickRow key={m.id} medication={m} onRemove={() => list.remove(m.id)} />
          ))}
        </View>
      )}
      <MedSearch onPick={add} unrecognised="use" />

      <Text accessibilityRole="header" style={text(theme, 'heading')}>
        Check a label
      </Text>
      <Button label="Scan label" onPress={() => begin('/check/photo')} />
      <Button label="Scan barcode" onPress={() => begin('/check/barcode')} />
      <Button label="Type ingredients" onPress={() => begin('/check/type')} />
    </Screen>
  );
}

/** One entered medication: its name, a note if it can't be checked, Remove. */
function QuickRow({ medication, onRemove }: { medication: StoredMedication; onRemove: () => void }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        { gap: theme.space.s, padding: theme.space.m, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface },
      ]}
    >
      <View style={[styles.grow, { gap: theme.space.xs }]}>
        <Text style={text(theme, 'body')}>{medication.displayName}</Text>
        {medication.rxcui === null ? <Text style={text(theme, 'muted')}>Not recognised — can&apos;t be checked</Text> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${medication.displayName}`}
        onPress={onRemove}
        style={[styles.center, { minHeight: theme.minTouch, minWidth: theme.minTouch, paddingHorizontal: theme.space.s }]}
      >
        <Text style={[text(theme, 'body'), { color: theme.colors.accent }]}>Remove</Text>
      </Pressable>
    </View>
  );
}

function text(theme: Theme, kind: 'body' | 'muted' | 'heading') {
  const size = kind === 'heading' ? theme.type.heading : theme.type.body;
  return {
    color: kind === 'muted' ? theme.colors.textMuted : theme.colors.text,
    fontSize: size.size,
    lineHeight: size.lineHeight,
    fontWeight: kind === 'heading' ? ('700' as const) : ('400' as const),
  };
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
