/**
 * The result (spec/product.md done-list 6, 7, 8): flags from the rule table only, or the no-flags
 * message in its exact words; what was checked and what was not; where the list came from; and the
 * disclaimer footer, always visible. Never "safe", never a check mark, never green (constitution 3).
 */
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import {
  addedByPersonSentence,
  type CheckOutcome,
  mayShowNoFlags,
  NO_FLAGS,
  NONE_CHECKABLE,
  NONE_RECOGNISED,
  NOT_COMPLETE,
  notCheckedSentence,
  unrecognisedSentence,
  useCheckFlow,
  useCheckOutcome,
} from '../check';
import { displayNames, displayText } from '../ingredients';
import { type Theme, useTheme } from '../theme';
import { Button, DisclaimerFooter, FlagCard, RanOnBadge, Screen, TextLink } from '../ui';

type Checked = Extract<CheckOutcome, { kind: 'checked' }>;

/** Shown when the check ran against quick check's list, so nobody reads it as their own (done-list 9). */
const QUICK_LIST_CHECKED = 'Checked against the medications you entered for this quick check.';

function textStyles(theme: Theme) {
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  return {
    body,
    heading: { ...body, fontSize: theme.type.heading.size, lineHeight: theme.type.heading.lineHeight, fontWeight: '700' as const },
  };
}

/** A small heading and one paragraph under it. */
function Section({ title, text, theme }: { title: string; text: string; theme: Theme }) {
  const s = textStyles(theme);
  return (
    <View style={{ gap: theme.space.xs }}>
      <Text accessibilityRole="header" style={[s.body, { fontWeight: '700' }]}>
        {title}
      </Text>
      <Text style={s.body}>{text}</Text>
    </View>
  );
}

/** What a real check found: flag cards or the no-flags words, then what was and wasn't checked. */
function CheckedBody({ outcome, theme }: { outcome: Checked; theme: Theme }) {
  const s = textStyles(theme);
  const { result, checkedCount, unreadable } = outcome;
  const notChecked = notCheckedSentence(
    displayNames(result.notChecked.map((m) => m.medicationName)),
    unreadable,
  );
  return (
    <>
      {outcome.list === 'quick' ? <Text style={s.body}>{QUICK_LIST_CHECKED}</Text> : null}
      {result.flags.map((flag) => (
        <FlagCard key={`${flag.medicationId}:${flag.rule.id}`} flag={flag} />
      ))}
      {mayShowNoFlags(result.flags.length, result.recognised.length, checkedCount) ? (
        <View style={{ gap: theme.space.s }}>
          <Text style={s.heading}>{NO_FLAGS}</Text>
          <Text style={s.body}>{NOT_COMPLETE}</Text>
        </View>
      ) : null}
      {result.recognised.length === 0 ? <Text style={s.heading}>{NONE_RECOGNISED}</Text> : null}
      {checkedCount === 0 ? <Text style={s.heading}>{NONE_CHECKABLE}</Text> : null}
      {result.flags.length === 0 && !mayShowNoFlags(0, result.recognised.length, checkedCount) ? (
        <Text style={s.body}>{NOT_COMPLETE}</Text>
      ) : null}
      {notChecked !== null ? <Section title="Medications not checked" text={notChecked} theme={theme} /> : null}
      {result.recognised.length > 0 ? (
        <Section title="Ingredients checked" text={displayNames(result.recognised).join(', ')} theme={theme} />
      ) : null}
      {result.unrecognised.length > 0 ? (
        <Section title="Not recognised (not checked)" text={unrecognisedSentence(displayNames(result.unrecognised))} theme={theme} />
      ) : null}
    </>
  );
}

/** Every state that is not a real check says plainly what is missing and where to fix it. */
function NotCheckedBody({ outcome, theme }: { outcome: Exclude<CheckOutcome, Checked>; theme: Theme }) {
  const s = textStyles(theme);
  switch (outcome.kind) {
    case 'nothing-read':
    case 'no-ingredients':
      return <Text style={s.body}>There are no ingredients to check yet. Start a check from the home screen.</Text>;
    case 'medications-unreadable':
      return (
        <>
          <Text style={s.body}>{`${outcome.message} Nothing was checked.`}</Text>
          <TextLink href="/meds" label="My medications" underline />
        </>
      );
    case 'no-medications':
      return outcome.list === 'saved' ? (
        <>
          <Text style={s.body}>
            You haven&apos;t saved any medications, so there was nothing to check these ingredients against.
          </Text>
          <TextLink href="/meds" label="Add your medications in My medications" underline />
        </>
      ) : (
        <>
          <Text style={s.body}>
            No medications were entered for this quick check, so there was nothing to check these ingredients against.
          </Text>
          {/* Back to the quick-check screen already in the stack: a second one would clear the list when it closes. */}
          <TextLink href="/quick" label="Back to quick check" underline dismissTo />
        </>
      );
  }
}

export default function ResultRoute() {
  const theme = useTheme();
  const router = useRouter();
  const outcome = useCheckOutcome();
  const quick = useCheckFlow().medications.kind === 'quick';
  const reading = outcome.kind === 'nothing-read' ? null : outcome.reading;
  // Names as read or typed, shown without bidi controls or emoji (they could spoof a sentence).
  const addedByPerson = reading === null ? null : addedByPersonSentence(displayNames(reading.addedByPerson));
  const productName = reading === null || reading.productName === null ? '' : displayText(reading.productName);
  return (
    <Screen title="Result" footer={<DisclaimerFooter />}>
      {reading !== null ? <RanOnBadge ranOn={reading.ranOn} /> : null}
      {/* The badge covers what was read; names the person typed are said to be theirs (constitution 4). */}
      {addedByPerson !== null ? <Text style={textStyles(theme).body}>{addedByPerson}</Text> : null}
      {productName !== '' ? <Text style={textStyles(theme).body}>{productName}</Text> : null}
      {outcome.kind === 'checked' ? (
        <CheckedBody outcome={outcome} theme={theme} />
      ) : (
        <NotCheckedBody outcome={outcome} theme={theme} />
      )}
      {/* Home starts the next check, which forgets this one. A quick check goes back to the quick-check
          screen in the stack, keeping the customer's list for their next label (leaving it clears it). */}
      <Button
        label="Check another label"
        variant="secondary"
        onPress={() => (quick ? router.dismissTo('/quick') : router.replace('/'))}
      />
    </Screen>
  );
}
