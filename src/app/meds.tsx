/**
 * My medications (spec/product.md done-list 2, flow 2): the saved list, adding by offline name
 * search, removing one, and "Remove all" with a confirmation. The list lives on this phone only.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type AddResult, isStorageFull, logMedsError, medicationStore, STORAGE_FULL, useMedications } from '../meds';
import { type Theme, useTheme } from '../theme';
import type { MedicationChoice, StoredMedication } from '../types';
import { Banner, Button, MedSearch, Screen } from '../ui';

const SAVE_FAILED = "That medication couldn't be saved on this phone. Try again.";
const REMOVE_FAILED = "That couldn't be removed from this phone. Try again.";

/** What to tell the person after an add, or null when it was simply added. */
function addMessage(result: AddResult): string | null {
  if (result.status === 'duplicate') return `${result.medication.displayName} is already in your list.`;
  if (result.status === 'too-short') return "Type at least 3 letters to save a name that isn't in the list.";
  return null;
}

function unreadableMessage(count: number): string {
  const what = count === 1 ? '1 saved medication' : `${count} saved medications`;
  return `${what} couldn't be read and ${count === 1 ? "isn't" : "aren't"} shown. Remove all clears ${count === 1 ? 'it' : 'them'}; then add your medications again.`;
}

/**
 * Runs a store write and shows `message(result)`; on failure logs a fixed line (never the name) and
 * shows `failed`, or that the phone's storage is full when it is.
 */
function writer(setMessage: (message: string | null) => void) {
  return <T,>(write: Promise<T>, failed: string, message: (result: T) => string | null = () => null) => {
    setMessage(null);
    write.then(
      (result) => setMessage(message(result)),
      (error: unknown) => {
        logMedsError('a medication list change could not be written', error);
        setMessage(isStorageFull(error) ? STORAGE_FULL : failed);
      },
    );
  };
}

export default function MedsRoute() {
  const theme = useTheme();
  const store = medicationStore();
  const { medications, loadError, unreadable, storageUnavailable } = useMedications(store);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = writer(setMessage);

  const add = (choice: MedicationChoice) => run(store.add(choice), SAVE_FAILED, addMessage);
  const remove = (id: string) => run(store.remove(id), REMOVE_FAILED);
  const anythingStored = medications.length > 0 || unreadable > 0 || loadError !== null;

  return (
    <Screen title="My medications">
      {loadError !== null ? <Banner tone="notice" text={loadError} /> : null}
      {unreadable > 0 ? <Banner tone="notice" text={unreadableMessage(unreadable)} /> : null}
      {message !== null ? <Banner tone="notice" text={message} /> : null}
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

      {medications.length === 0 && !anythingStored ? (
        <Text style={text(theme, 'muted')}>
          No medications saved yet. Add the medicines you take so label checks can compare against them.
        </Text>
      ) : (
        <View style={{ gap: theme.space.s }}>
          {medications.map((m) => (
            <MedRow key={m.id} medication={m} onRemove={() => remove(m.id)} />
          ))}
          {/* Storage that won't open can't be cleared either: loadError says what to do instead. */}
          {storageUnavailable === true ? null : (
            <RemoveAll
              count={unreadable === 0 && loadError === null ? medications.length : null}
              onConfirm={() => run(store.removeAll(), REMOVE_FAILED)}
            />
          )}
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

/**
 * "Remove all", then a confirmation: Cancel keeps the list. `count` is null when some saved records
 * can't be read, so the number is unknown.
 */
function RemoveAll({ count, onConfirm }: { count: number | null; onConfirm: () => void }) {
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
        {`Remove ${count === null ? 'every saved medication' : count === 1 ? 'your 1 medication' : `all ${count} medications`} from this phone? This can't be undone.`}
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
