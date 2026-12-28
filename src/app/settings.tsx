import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { APP_NAME, PRIVACY_URL, SOURCE_URL } from '../config';
import { DATASET_INFO } from '../data/datasetInfo';
import { ImportError } from '../domain/exportFormat';
import type { EvalPerspective } from '../domain/analysis/perspective';
import { STARTING_LEVELS } from '../domain/rating';
import { localDay } from '../domain/stats';
import type { Appearance, BoardThemeKey } from '../domain/settings';
import type { Difficulty } from '../domain/training';
import { useApp } from '../state/AppContext';
import { Board } from '../ui/board/Board';
import { Button, Card, Divider, Row, Screen, SectionTitle, Segmented, SwitchRow, T } from '../ui/components';
import { BackHeader } from '../ui/components/ScreenHeader';
import { Sheet } from '../ui/components/Sheet';
import { BOARD_THEMES, radius, space } from '../ui/theme';

const PREVIEW_FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const appVersion = Constants.expoConfig?.version ?? '1.0.0';

export default function SettingsScreen() {
  const { trainer, settings, updateSettings, colors: c, bumpData, refreshPlayer, player } = useApp();
  const [busy, setBusy] = useState<null | 'export' | 'import'>(null);
  const [levelOpen, setLevelOpen] = useState(false);
  const [meta, setMeta] = useState<Record<string, string>>({});

  useEffect(() => {
    void trainer.puzzles.meta().then(setMeta);
  }, [trainer]);

  const exportData = async () => {
    setBusy('export');
    try {
      const data = await trainer.exportProgress(appVersion, APP_NAME);
      const stamp = localDay(Date.now());
      const file = new File(Paths.cache, `tacticlab-progress-${stamp}.json`);
      if (file.exists) file.delete();
      file.create();
      await file.write(JSON.stringify(data));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Export progress',
          UTI: 'public.json',
        });
      } else {
        Alert.alert('Export saved', file.uri);
      }
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // Without a player the tabs lead to the welcome screen, but only once they are in front again.
  const backToTabs = async () => {
    await refreshPlayer();
    if (router.canDismiss()) router.dismissAll();
  };

  const importData = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'public.json', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const uri = res.assets[0].uri;
    Alert.alert(
      'Replace your progress?',
      'Importing replaces all current progress on this device with the file contents.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import',
          style: 'destructive',
          onPress: async () => {
            setBusy('import');
            try {
              const n = await trainer.importProgress(await new File(uri).text());
              updateSettings(await trainer.settings());
              bumpData();
              if (!(await trainer.player()).onboarded) await backToTabs();
              Alert.alert(
                'Import complete',
                `Your progress was restored, with ${n.toLocaleString()} puzzle ${n === 1 ? 'try' : 'tries'}.`,
              );
            } catch (e) {
              Alert.alert(
                'Import failed',
                e instanceof ImportError ? e.message : `Unexpected error: ${(e as Error).message}`,
              );
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const reset = () =>
    Alert.alert(
      'Reset all progress?',
      'This permanently deletes your puzzle and gameplay ratings, history, games, reviews and saved puzzles on this device. Settings are kept. Consider exporting first.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await trainer.resetProgress();
            bumpData();
            await backToTabs();
          },
        },
      ],
    );

  const clearAnalysis = () =>
    Alert.alert(
      'Clear analysis data?',
      'Deletes stored engine results to free space. Your games, ratings and puzzle progress stay. Games can be analyzed again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => void trainer.progress.clearEngineData().then(bumpData),
        },
      ],
    );

  const setLevel = async (rating: number) => {
    setLevelOpen(false);
    await trainer.completeOnboarding(rating);
    bumpData();
  };

  return (
    <Screen stacked>
      <BackHeader title="Settings" />

      <SectionTitle>Appearance</SectionTitle>
      <Segmented<Appearance>
        options={[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        value={settings.appearance}
        onChange={(appearance) => updateSettings({ appearance })}
        testID="appearance"
      />

      <SectionTitle>Board</SectionTitle>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(Object.keys(BOARD_THEMES) as BoardThemeKey[]).map((k) => {
          const th = BOARD_THEMES[k];
          const sel = settings.boardTheme === k;
          return (
            <Pressable
              key={k}
              onPress={() => updateSettings({ boardTheme: k })}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={`${th.label} board`}
              style={{ flex: 1, alignItems: 'center', gap: 6 }}
            >
              <View
                style={{
                  borderRadius: radius.sm + 2,
                  padding: 2,
                  borderWidth: 2,
                  borderColor: sel ? c.accent : 'transparent',
                }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: radius.sm,
                    overflow: 'hidden',
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                  }}
                >
                  {[0, 1, 2, 3].map((i) => (
                    <View
                      key={i}
                      style={{ width: 26, height: 26, backgroundColor: i === 0 || i === 3 ? th.light : th.dark }}
                    />
                  ))}
                </View>
              </View>
              <T variant="caption" muted={!sel}>
                {th.label}
              </T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ alignItems: 'center', marginTop: space.lg }}>
        <View style={{ borderRadius: radius.md, overflow: 'hidden' }}>
          <Board
            fen={PREVIEW_FEN}
            orientation="w"
            size={192}
            theme={BOARD_THEMES[settings.boardTheme]}
            movable={null}
            lastMove={{ from: 'b8', to: 'c6' }}
            showCoordinates={settings.showCoordinates}
            animate={false}
          />
        </View>
      </View>
      <Card style={{ marginTop: space.lg, paddingVertical: space.xs }}>
        <SwitchRow
          title="Board coordinates"
          value={settings.showCoordinates}
          onChange={(v) => updateSettings({ showCoordinates: v })}
        />
        <Divider />
        <SwitchRow
          title="Piece animations"
          subtitle="Turn off to reduce motion"
          value={settings.animations}
          onChange={(v) => updateSettings({ animations: v })}
        />
      </Card>

      <SectionTitle>Engine scores</SectionTitle>
      <Segmented<EvalPerspective>
        options={[
          { value: 'player', label: 'My side' },
          { value: 'white', label: "White's side" },
        ]}
        value={settings.evalPerspective}
        onChange={(evalPerspective) => updateSettings({ evalPerspective })}
        testID="eval-perspective"
      />
      <T variant="caption" muted style={{ marginTop: space.sm }}>
        {settings.evalPerspective === 'player'
          ? 'Plus means you are better, whichever color you play.'
          : 'Plus means White is better, also when you play Black. Most chess books and sites do this.'}{' '}
        1.00 is worth about one pawn. M3 means a forced checkmate in 3 moves.
      </T>

      <SectionTitle>Training</SectionTitle>
      <T variant="caption" muted style={{ marginBottom: space.sm }}>
        How hard puzzles are, compared with your puzzle rating
      </T>
      <Segmented<Difficulty>
        options={[
          { value: 'easier', label: 'Easier' },
          { value: 'normal', label: 'Balanced' },
          { value: 'harder', label: 'Harder' },
        ]}
        value={settings.difficulty}
        onChange={(difficulty) => updateSettings({ difficulty })}
      />
      <Card style={{ marginTop: space.md, paddingVertical: space.xs }}>
        <SwitchRow
          title="Auto-advance"
          subtitle="Go to the next puzzle by itself when you solve one without a mistake or hint"
          value={settings.autoNext}
          onChange={(v) => updateSettings({ autoNext: v })}
        />
        <Divider />
        <SwitchRow title="Sound effects" value={settings.sound} onChange={(v) => updateSettings({ sound: v })} />
        <Divider />
        <SwitchRow title="Vibration" value={settings.haptics} onChange={(v) => updateSettings({ haptics: v })} />
        <Divider />
        <Row
          title="Set my puzzle rating"
          subtitle={`Now ${Math.round(player.rating)}`}
          onPress={() => setLevelOpen(true)}
          testID="set-level"
        />
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        <Row
          title={busy === 'export' ? 'Exporting…' : 'Export progress'}
          subtitle="Save a backup file, also for moving to another device"
          onPress={exportData}
          testID="export"
        />
        <Divider />
        <Row
          title={busy === 'import' ? 'Importing…' : 'Import progress'}
          subtitle="Restore from a backup file"
          onPress={importData}
          testID="import"
        />
        <Divider />
        <Row
          title="Clear analysis data"
          subtitle="Frees space. Your games and ratings stay"
          onPress={clearAnalysis}
          testID="clear-analysis"
        />
        <Divider />
        <Row
          title="Reset progress"
          subtitle="Erase ratings, history, games, reviews and saved puzzles"
          onPress={reset}
          right={<T color={c.danger}>Reset</T>}
        />
      </Card>
      <T variant="caption" muted style={{ marginTop: space.sm }}>
        Everything stays on this device. {APP_NAME} has no accounts, ads, analytics or tracking.
      </T>

      <SectionTitle>About</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        <Row title="Version" right={<T muted>{appVersion}</T>} />
        <Divider />
        <Row
          title="Puzzles"
          subtitle={`${DATASET_INFO.puzzleCount.toLocaleString()} puzzles, selected ${meta['built_at']?.slice(0, 10) ?? ''}`}
          right={<T muted>Public domain</T>}
        />
        <Divider />
        <Row
          title="Puzzle source: Lichess open database"
          subtitle="database.lichess.org"
          onPress={() => void Linking.openURL('https://database.lichess.org/#puzzles')}
        />
        <Divider />
        <Row
          title="Source code"
          subtitle={`${APP_NAME} is free software under the GPL-3.0`}
          onPress={() => void Linking.openURL(SOURCE_URL)}
        />
        <Divider />
        <Row
          title="Privacy policy"
          subtitle="Opens in your browser"
          onPress={() => void Linking.openURL(PRIVACY_URL)}
          testID="privacy-policy"
        />
        <Divider />
        <Row
          title="Analysis engine: Stockfish 19"
          subtitle="GPL-3.0. License and source code"
          onPress={() => router.push('/engine-license')}
          testID="engine-license"
        />
        <Divider />
        <Row
          title="Credits"
          subtitle="Chess pieces by Colin M.L. Burnett (BSD). Rules by chess.js (BSD-2). Not affiliated with Lichess."
        />
      </Card>
      {/* A sheet, not an alert: Android alerts show three buttons at most. */}
      <Sheet
        visible={levelOpen}
        onClose={() => setLevelOpen(false)}
        title="Set your puzzle rating"
        testID="level-sheet"
      >
        <T muted style={{ marginBottom: space.md }}>
          This replaces your current puzzle rating. Your history and gameplay rating stay.
        </T>
        {STARTING_LEVELS.map((l, i) => (
          <View key={l.label}>
            {i > 0 && <Divider />}
            <Row
              title={l.label}
              subtitle={`Puzzle rating ${l.rating}`}
              onPress={() => void setLevel(l.rating)}
              testID={`set-level-${i}`}
            />
          </View>
        ))}
        <Button
          title="Cancel"
          variant="secondary"
          onPress={() => setLevelOpen(false)}
          style={{ marginTop: space.md }}
          testID="set-level-cancel"
        />
      </Sheet>
    </Screen>
  );
}
