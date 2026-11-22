/**
 * The result (spec/product.md done-list 6, 7, 8): flags from the rule table only, or the no-flags
 * message in its exact words; what was checked and what was not; where the list came from; and the
 * disclaimer footer, always visible. Never "safe", never a check mark, never green (constitution 3).
 */
import { Link, useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import {
  type CheckOutcome,
  NO_FLAGS,
  NONE_CHECKABLE,
  NOT_COMPLETE,
  notCheckedSentence,
  unrecognisedSentence,
  useCheckOutcome,
} from '../check';
import { type Theme, useTheme } from '../theme';
import { Button, DisclaimerFooter, FlagCard, RanOnBadge, Screen } from '../ui';

type Checked = Extract<CheckOutcome, { kind: 'checked' }>;

/** Shown when the check ran against quick check's list, so nobody reads it as their own (done-list 9). */
const QUICK_LIST_CHECKED = 'Checked against the medications you entered for this quick check.';

function textStyles(theme: Theme) {
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  return {
    body,
    heading: { ...body, fontSize: theme.type.heading.size, lineHeight: theme.type.heading.lineHeight, fontWeight: '700' as const },
    link: { ...body, color: theme.colors.accent, textDecorationLine: 'underline' as const },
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
    result.notChecked.map((m) => m.medicationName),
    unreadable,
  );
  return (
    <>
      {outcome.list === 'quick' ? <Text style={s.body}>{QUICK_LIST_CHECKED}</Text> : null}
      {result.flags.map((flag) => (
        <FlagCard key={`${flag.medicationId}:${flag.rule.id}`} flag={flag} />
      ))}
      {result.flags.length === 0 && checkedCount > 0 ? (
        <View style={{ gap: theme.space.s }}>
          <Text style={s.heading}>{NO_FLAGS}</Text>
          <Text style={s.body}>{NOT_COMPLETE}</Text>
        </View>
      ) : null}
      {checkedCount === 0 ? <Text style={s.heading}>{NONE_CHECKABLE}</Text> : null}
      {notChecked !== null ? <Section title="Medications not checked" text={notChecked} theme={theme} /> : null}
      <Section
        title="Ingredients checked"
        text={result.recognised.length > 0 ? result.recognised.join(', ') : "None of these ingredients are in Label Check's list."}
        theme={theme}
      />
      {result.unrecognised.length > 0 ? (
        <Section title="Not recognised (not checked)" text={unrecognisedSentence(result.unrecognised)} theme={theme} />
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
          <Link href="/meds" accessibilityRole="link" style={s.link}>
            My medications
          </Link>
        </>
      );
    case 'no-medications':
      return outcome.list === 'saved' ? (
        <>
          <Text style={s.body}>
            You haven&apos;t saved any medications, so there was nothing to check these ingredients against.
          </Text>
          <Link href="/meds" accessibilityRole="link" style={s.link}>
            Add your medications in My medications
          </Link>
        </>
      ) : (
        <>
          <Text style={s.body}>
            No medications were entered for this quick check, so there was nothing to check these ingredients against.
          </Text>
          <Link href="/quick" accessibilityRole="link" style={s.link}>
            Back to quick check
          </Link>
        </>
      );
  }
}

export default function ResultRoute() {
  const theme = useTheme();
  const router = useRouter();
  const outcome = useCheckOutcome();
  const reading = outcome.kind === 'nothing-read' ? null : outcome.reading;
  return (
    <Screen title="Result" footer={<DisclaimerFooter />}>
      {reading !== null ? <RanOnBadge ranOn={reading.ranOn} /> : null}
      {reading !== null && reading.productName !== null ? (
        <Text style={textStyles(theme).body}>{reading.productName}</Text>
      ) : null}
      {outcome.kind === 'checked' ? (
        <CheckedBody outcome={outcome} theme={theme} />
      ) : (
        <NotCheckedBody outcome={outcome} theme={theme} />
      )}
      {/* Home starts the next check, which forgets this one. */}
      <Button label="Check another label" variant="secondary" onPress={() => router.replace('/')} />
    </Screen>
  );
}
