import { StyleSheet, Text, View } from 'react-native';

import { type Theme, useTheme } from '../theme';
import type { RanOn } from '../types';

/** The badge words for each way a list was obtained (spec/product.md done-list 8; constitution 4). */
export const RAN_ON_LABELS: Record<RanOn, string> = {
  'on-device': 'Read on this phone',
  cloud: "Read in Google's cloud",
  'text-search': 'Matched by text search (no AI)',
  'label-database': 'From NIH label database',
};

/** A small outline phone, drawn with views (no icon font, no emoji: design.md). */
function PhoneIcon({ theme }: { theme: Theme }) {
  return <View style={[styles.phone, { borderColor: theme.colors.textMuted }]} />;
}

/** A small filled cloud: two bumps on a rounded base. */
function CloudIcon({ theme }: { theme: Theme }) {
  const fill = { backgroundColor: theme.colors.textMuted };
  return (
    <View style={styles.cloud}>
      <View style={[styles.cloudSmall, fill]} />
      <View style={[styles.cloudBig, fill]} />
      <View style={[styles.cloudBase, fill]} />
    </View>
  );
}

/**
 * A small pill saying where a step ran: the phone or Google's cloud (from the SDK's reported
 * inference source, passed in as `ranOn`), or that no AI was used.
 */
export function RanOnBadge({ ranOn }: { ranOn: RanOn }) {
  const theme = useTheme();
  const label = RAN_ON_LABELS[ranOn];
  return (
    <View
      accessibilityLabel={label}
      style={[
        styles.pill,
        {
          gap: theme.space.xs,
          paddingHorizontal: theme.space.s,
          paddingVertical: theme.space.xs,
          borderRadius: theme.radius.pill,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
        },
      ]}
    >
      {ranOn === 'on-device' ? <PhoneIcon theme={theme} /> : null}
      {ranOn === 'cloud' ? <CloudIcon theme={theme} /> : null}
      <Text style={{ color: theme.colors.text, fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  phone: { width: 9, height: 14, borderWidth: 1.5, borderRadius: 2 },
  cloud: { width: 16, height: 11 },
  cloudSmall: { position: 'absolute', left: 1, top: 4, width: 7, height: 7, borderRadius: 4 },
  cloudBig: { position: 'absolute', left: 5, top: 0, width: 9, height: 9, borderRadius: 5 },
  cloudBase: { position: 'absolute', left: 0, bottom: 0, width: 16, height: 5, borderRadius: 3 },
});
