/**
 * Check by barcode (spec/product.md done-list 5, flow 4): scan (Android camera) or type the
 * barcode number, look it up in the NIH label database, show the product, then review its
 * ingredients. Not found, unreachable or turned off → say so and offer the label photo or typing.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import {
  BarcodeScanner,
  checkProduct,
  type DsldProduct,
  INVALID_NUMBER,
  LOOKUPS_OFF,
  lookupsEnabled,
  NOT_FOUND,
  useBarcodeLookup,
} from '../../dsld';
import { whileSystemDialog } from '../../meds';
import { useTheme } from '../../theme';
import { Banner, Button, RanOnBadge, Screen } from '../../ui';

const TITLE = 'Scan barcode';

/** The ways on when the database can't help: photograph the label or type it. */
function Alternatives({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const router = useRouter();
  return (
    <>
      <Banner tone="notice" text={message} />
      <Button label="Scan the label instead" onPress={() => router.push('/check/photo')} />
      <Button label="Type ingredients" variant="secondary" onPress={() => router.push('/check/type')} />
      {onRetry === undefined ? null : <Button label="Try another number" variant="secondary" onPress={onRetry} />}
    </>
  );
}

/** The product the database found, with the ingredients the check will read, for confirmation. */
function FoundProduct(props: { product: DsldProduct; ingredients: string[]; checkId: number; onAnother: () => void }) {
  const { product, ingredients, checkId, onAnother } = props;
  const theme = useTheme();
  const router = useRouter();
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  const muted = { ...body, color: theme.colors.textMuted };
  return (
    <Screen title={TITLE}>
      <Text style={[body, { fontWeight: '600' }]}>{product.productName === '' ? 'Unnamed product' : product.productName}</Text>
      {product.brand === '' ? null : <Text style={muted}>{product.brand}</Text>}
      <RanOnBadge ranOn="label-database" />
      <Text style={muted}>Ingredients listed for this product:</Text>
      <View style={{ gap: theme.space.xs }}>
        {ingredients.map((name) => (
          <Text key={name} style={body}>{name}</Text>
        ))}
      </View>
      {ingredients.length === 0 ? <Text style={body}>The database lists no ingredients for this product. You can add them on the next screen.</Text> : null}
      <Button
        label="Check these ingredients"
        onPress={() => {
          // False when a newer check has started since this lookup: its reading was dropped.
          if (checkProduct(product, ingredients, checkId)) router.push('/check/review');
        }}
      />
      <Button label="Look up a different barcode" variant="secondary" onPress={onAnother} />
    </Screen>
  );
}

export default function ScanBarcodeRoute() {
  const theme = useTheme();
  const { state, lookUp, reset } = useBarcodeLookup();
  const [number, setNumber] = useState('');
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  const muted = { ...body, color: theme.colors.textMuted };

  if (!lookupsEnabled()) {
    return (
      <Screen title={TITLE}>
        <Alternatives message={LOOKUPS_OFF} />
      </Screen>
    );
  }

  if (state.status === 'found') {
    return <FoundProduct product={state.product} ingredients={state.ingredients} checkId={state.checkId} onAnother={reset} />;
  }

  if (state.status === 'not-found') {
    return (
      <Screen title={TITLE}>
        <Alternatives message={NOT_FOUND} onRetry={reset} />
      </Screen>
    );
  }

  if (state.status === 'failed') {
    return (
      <Screen title={TITLE}>
        <Alternatives message={state.message} onRetry={reset} />
      </Screen>
    );
  }

  const looking = state.status === 'looking';
  return (
    <Screen title={TITLE}>
      {looking ? null : <BarcodeScanner onScanned={lookUp} aroundSystemDialog={whileSystemDialog} />}
      <Text style={muted}>Type the number printed under the barcode.</Text>
      <TextInput
        accessibilityLabel="Type the barcode number"
        placeholder="Type the barcode number"
        placeholderTextColor={theme.colors.textMuted}
        keyboardType="number-pad"
        inputMode="numeric"
        editable={!looking}
        value={number}
        onChangeText={setNumber}
        onSubmitEditing={() => lookUp(number)}
        style={[
          body,
          {
            minHeight: theme.minTouch,
            paddingHorizontal: theme.space.m,
            borderWidth: 1,
            borderRadius: theme.radius.control,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          },
        ]}
      />
      {state.status === 'invalid' ? <Banner tone="notice" text={INVALID_NUMBER} /> : null}
      <Button label={looking ? 'Looking up…' : 'Look up'} onPress={() => lookUp(number)} disabled={looking} />
      {looking ? <Button label="Cancel" variant="secondary" onPress={reset} /> : null}
    </Screen>
  );
}
