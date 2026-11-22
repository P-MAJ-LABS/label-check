/**
 * Settings (spec/product.md done-list 11): the on-device model's status in plain words, its
 * download with progress, whether label reading may use Google's cloud (Remote Config, read-only),
 * the full disclaimer, Sources, and the app version. Errors are the adapter's sentences, never codes.
 */
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ai, AiError, type ModelStatus } from '../ai';
import { getConfig } from '../firebase';
import { type Theme, useTheme } from '../theme';
import { Banner, Button, Screen } from '../ui';

/** How labels are read without the on-device model; Google's cloud is named only when Remote Config allows it. */
function fallback(cloudAllowed: boolean): string {
  return cloudAllowed
    ? "labels will be read in Google's cloud when allowed, otherwise by text search"
    : 'labels will be read by text search (no AI)';
}

/** What the person reads for each status; `progress` is 0..1 or null while downloading. */
function statusWords(status: ModelStatus, progress: number | null, cloudAllowed: boolean): string {
  switch (status) {
    case 'ready':
      return 'Ready on this phone';
    case 'downloadable':
      return 'Can be downloaded';
    case 'downloading':
      return progress === null ? 'Downloading\u2026' : `Downloading\u2026 ${Math.round(progress * 100)}%`;
    case 'unavailable':
      return `Not available on this phone \u2014 ${fallback(cloudAllowed)}`;
  }
}

type Model =
  | { kind: 'checking' }
  | { kind: 'known'; status: ModelStatus; progress: number | null }
  | { kind: 'failed'; message: string };

const STATUS_FAILED = "Couldn't check the on-device model right now.";

/** A sentence for the person from anything the adapter rejected with; the code goes to the log only. */
function sentence(error: unknown, fallback: string): string {
  console.warn('[settings] on-device model:', error instanceof AiError ? `${error.code} ${error.detail ?? ''}` : error);
  return error instanceof AiError ? error.message : fallback;
}

/** The model's status now; never rejects (a failure becomes a sentence). */
async function readModel(): Promise<Model> {
  try {
    return { kind: 'known', status: await ai.status(), progress: null };
  } catch (error) {
    return { kind: 'failed', message: sentence(error, STATUS_FAILED) };
  }
}

function useModel() {
  const [model, setModel] = useState<Model>({ kind: 'checking' });
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const mounted = useRef(true);
  const safeSet = (next: Model) => {
    if (mounted.current) setModel(next);
  };

  const refresh = useCallback(async () => {
    const next = await readModel();
    if (mounted.current) setModel(next);
  }, []);

  useEffect(() => {
    mounted.current = true;
    readModel().then((next) => {
      if (mounted.current) setModel(next);
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  const download = async () => {
    setDownloadError(null);
    safeSet({ kind: 'known', status: 'downloading', progress: null });
    try {
      await ai.download(({ fraction }) => safeSet({ kind: 'known', status: 'downloading', progress: fraction }));
    } catch (error) {
      const message = sentence(error, "The on-device model didn't finish downloading. Try again.");
      if (mounted.current) setDownloadError(message);
    }
    await refresh();
  };

  return { model, downloadError, download };
}

export default function SettingsRoute() {
  const theme = useTheme();
  const router = useRouter();
  const { model, downloadError, download } = useModel();
  const cloudAllowed = getConfig().cloud_fallback_enabled;
  const version = Constants.expoConfig?.version ?? 'unknown';

  return (
    <Screen title="Settings">
      <Section title="On-device model">
        <Text style={text(theme, 'body')}>
          {model.kind === 'checking'
            ? 'Checking\u2026'
            : model.kind === 'failed'
              ? `${model.message} Meanwhile, ${fallback(cloudAllowed)}.`
              : statusWords(model.status, model.progress, cloudAllowed)}
        </Text>
        {downloadError !== null ? <Banner tone="notice" text={downloadError} /> : null}
        {model.kind === 'known' && model.status === 'downloadable' ? (
          <Button label="Download" onPress={() => void download()} />
        ) : null}
      </Section>

      <Section title="Reading labels in Google's cloud">
        <Text style={text(theme, 'body')}>
          {cloudAllowed
            ? "Allowed. When the on-device model can't read a label, the label text is sent to Google's cloud. Your medications never are."
            : 'Not allowed. Labels are read on this phone, or by text search.'}
        </Text>
        <Text style={text(theme, 'muted')}>Set by Label Check; it can&apos;t be changed here.</Text>
      </Section>

      <Section title="About">
        <Button label="Read the full disclaimer" variant="secondary" onPress={() => router.push('/welcome')} />
        <Button label="Sources and credits" variant="secondary" onPress={() => router.push('/sources')} />
        <Text style={text(theme, 'muted')}>{`Label Check version ${version}`}</Text>
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.s }}>
      <Text accessibilityRole="header" style={[text(theme, 'heading'), { fontWeight: '700' }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function text(theme: Theme, kind: 'heading' | 'body' | 'muted') {
  const size = kind === 'heading' ? theme.type.heading : theme.type.body;
  return {
    color: kind === 'muted' ? theme.colors.textMuted : theme.colors.text,
    fontSize: size.size,
    lineHeight: size.lineHeight,
  };
}
