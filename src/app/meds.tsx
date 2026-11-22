/**
 * My medications (spec/product.md done-list 2, flow 2): the saved list, adding by offline name
 * search, removing one, and "Remove all" with a confirmation. The list lives on this phone only.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { medicationStore, useMedications } from '../meds';
import { type Theme, useTheme } from '../theme';
import type { MedicationChoice, StoredMedication } from '../types';
import { Banner, Button, MedSearch, Screen } from '../ui';

const SAVE_FAILED = "That medication couldn't be saved on this phone. Try again.";
const REMOVE_FAILED = "That couldn't be removed from this phone. Try again.";

/** Runs a store write; on failure logs why (never the name) and shows the person `message`. */
function writer(setError: (message: string | null) => void) {
  return (write: Promise<unknown>, message: string) => {
    setError(null);
    write.catch((error: unknown) => {
      console.error('[meds] write failed:', error instanceof Error ? error.message : error);
      setError(message);
    });
  };
}

export default function MedsRoute() {
  const theme = useTheme();
  const store = medicationStore();
  const { medications, loadError } = useMedications(store);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = writer(setError);

  const add = (choice: MedicationChoice) => run(store.add(choice), SAVE_FAILED);
  const remove = (id: string) => run(store.remove(id), REMOVE_FAILED);

  return (
    <Screen title="My medications">
      {loadError !== null ? <Banner tone="notice" text={loadError} /> : null}
      {error !== null ? <Banner tone="notice" text={error} /> : null}
      <Text style={text(theme, 'muted')}>Kept on this phone only. Label checks look for interactions with these.</Text>

      {adding ? (
        <View style={{ gap: theme.space.s }}>
          <Text accessibilityRole="header" style={text(theme, 'heading')}>
            Add a medication
          </Text>
          <MedSearch onPick={add} autoFocus />
        </View>
      ) : (
        <Button label="Add" onPress={() => setAdding(true)} />
      )}

      {medications.length === 0 ? (
        <Text style={text(theme, 'muted')}>
          No medications saved yet. Add the medicines you take so label checks can compare against them.
        </Text>
      ) : (
        <View style={{ gap: theme.space.s }}>
          {medications.map((m) => (
            <MedRow key={m.id} medication={m} onRemove={() => remove(m.id)} />
          ))}
          <RemoveAll count={medications.length} onConfirm={() => run(store.removeAll(), REMOVE_FAILED)} />
        </View>
      )}
    </Screen>
  );
}

/** One saved medication: its name (a brand shows its generic in brackets), the tag if unrecognised, Remove. */
function MedRow({ medication, onRemove }: { medication: StoredMedication; onRemove: () => void }) {
  const theme = useTheme();
  const recognised = medication.rxcui !== null;
  return (
    <View
      style={[
        styles.row,
        { gap: theme.space.s, padding: theme.space.m, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface },
      ]}
    >
      <View style={[styles.grow, { gap: theme.space.xs }]}>
        <Text style={text(theme, 'body')}>{medication.displayName}</Text>
        {recognised ? null : (
          <Text
            style={[
              text(theme, 'caption'),
              styles.tag,
              {
                borderColor: theme.colors.border,
                borderRadius: theme.radius.pill,
                paddingHorizontal: theme.space.s,
                backgroundColor: theme.colors.background,
              },
            ]}
          >
            Not recognised — can&apos;t be checked
          </Text>
        )}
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

/** "Remove all", then a confirmation: Cancel keeps the list. */
function RemoveAll({ count, onConfirm }: { count: number; onConfirm: () => void }) {
  const theme = useTheme();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <Button label="Remove all" variant="secondary" onPress={() => setConfirming(true)} />;
  return (
    <View
      style={{
        gap: theme.space.s,
        padding: theme.space.m,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.card,
      }}
    >
      <Text style={text(theme, 'body')}>
        {`Remove all ${count === 1 ? '1 medication' : `${count} medications`} from this phone? This can't be undone.`}
      </Text>
      <Button
        label="Yes, remove all"
        variant="secondary"
        onPress={() => {
          setConfirming(false);
          onConfirm();
        }}
      />
      <Button label="Cancel" variant="secondary" onPress={() => setConfirming(false)} />
    </View>
  );
}

function text(theme: Theme, kind: 'body' | 'muted' | 'heading' | 'caption') {
  const size = kind === 'heading' ? theme.type.heading : kind === 'caption' ? theme.type.caption : theme.type.body;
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
  tag: { alignSelf: 'flex-start', borderWidth: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
