import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { APP_NAME } from '../../config';
import type { Streaks } from '../../domain/stats';
import type { WorkoutMinutes } from '../../domain/training';
import type { WorkoutRow } from '../../data/progressRepo';
import { useApp } from '../../state/AppContext';
import { Card, ProgressBar, Screen, SectionTitle, Segmented, T } from '../../ui/components';
import { radius, space } from '../../ui/theme';

export default function TrainScreen() {
  const { trainer, player, settings, updateSettings, colors: c, dataVersion } = useApp();
  const [streaks, setStreaks] = useState<Streaks>({ current: 0, longest: 0 });
  const [due, setDue] = useState(0);
  const [workout, setWorkout] = useState<WorkoutRow | null>(null);
  const [rushBest, setRushBest] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const [s, counts, w, best] = await Promise.all([
          trainer.streaks(),
          trainer.progress.reviewCounts(Date.now()),
          trainer.todayWorkout(),
          trainer.progress.personalBest('rush'),
        ]);
        if (!alive) return;
        setStreaks(s);
        setDue(counts.due);
        setWorkout(w);
        setRushBest(best?.score ?? null);
      })();
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trainer, dataVersion]),
  );

  const startWorkout = async () => {
    if (starting) return;
    setStarting(true);
    try {
      let w = workout;
      if (!w || (w.minutes !== settings.workoutMinutes && w.completedIds.length === 0)) {
        w = await trainer.buildWorkout(settings.workoutMinutes);
        setWorkout(w);
      }
      router.push({ pathname: '/session', params: { mode: 'workout', day: w.day } });
    } finally {
      setStarting(false);
    }
  };

  const workoutDone = workout ? workout.completedIds.length >= workout.puzzleIds.length : false;
  const workoutStarted = workout ? workout.completedIds.length > 0 : false;

  return (
    <Screen>
      <View style={styles.topRow}>
        <T variant="display">{APP_NAME}</T>
        <View style={[styles.chip, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={{ fontSize: 14 }}>🔥</Text>
          <T variant="caption" style={{ fontVariant: ['tabular-nums'] }}>
            {streaks.current}
          </T>
        </View>
      </View>
      <T muted style={{ marginTop: 2 }}>
        Puzzle rating{' '}
        <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
          {Math.round(player.rating)}
        </T>
        {player.games < 20 ? '  ·  provisional' : ''}
      </T>

      <Card
        onPress={() => router.push({ pathname: '/session', params: { mode: 'adaptive' } })}
        accessibilityLabel="Start adaptive training"
        testID="start-adaptive"
        style={[styles.hero, { backgroundColor: c.accent, borderColor: c.accent }]}
      >
        <T variant="overline" color={c.accentText} style={{ opacity: 0.8 }}>
          Adaptive training
        </T>
        <T variant="title" color={c.accentText} style={{ marginTop: space.xs }}>
          Start training
        </T>
        <T color={c.accentText} style={{ opacity: 0.85, marginTop: space.xs }}>
          Puzzles matched to your level, getting harder as you improve.
        </T>
        <View style={[styles.heroCta, { backgroundColor: c.accentText }]}>
          <Text style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}>Play ▶</Text>
        </View>
      </Card>

      <SectionTitle>Today</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T variant="heading">Daily workout</T>
            <T variant="caption" muted style={{ marginTop: 2 }}>
              {workoutDone
                ? 'Done for today. Nice work!'
                : workoutStarted
                  ? `${workout!.completedIds.length} of ${workout!.puzzleIds.length} puzzles done`
                  : 'Reviews, weak themes and fresh puzzles.'}
            </T>
          </View>
        </View>
        {workout && workoutStarted && (
          <View style={{ marginTop: space.md }}>
            <ProgressBar value={workout.completedIds.length / Math.max(1, workout.puzzleIds.length)} />
          </View>
        )}
        {!workoutStarted && (
          <View style={{ marginTop: space.md }}>
            <Segmented<WorkoutMinutes>
              options={[
                { value: 5, label: '5 min' },
                { value: 10, label: '10 min' },
                { value: 15, label: '15 min' },
              ]}
              value={settings.workoutMinutes}
              onChange={(m) => updateSettings({ workoutMinutes: m })}
            />
          </View>
        )}
        {!workoutDone && (
          <Card
            onPress={startWorkout}
            testID="start-workout"
            accessibilityLabel={workoutStarted ? 'Continue daily workout' : 'Start daily workout'}
            style={{
              marginTop: space.md,
              backgroundColor: c.accentSoft,
              borderColor: c.accentSoft,
              paddingVertical: space.md,
              alignItems: 'center',
            }}
          >
            <T variant="bodyStrong" color={c.accent}>
              {starting ? 'Preparing…' : workoutStarted ? 'Continue workout' : 'Start workout'}
            </T>
          </Card>
        )}
      </Card>

      {due > 0 && (
        <Card
          onPress={() => router.push({ pathname: '/session', params: { mode: 'review' } })}
          style={{ marginTop: space.md, flexDirection: 'row', alignItems: 'center' }}
          testID="start-review"
          accessibilityLabel={`Review ${due} mistakes`}
        >
          <View style={{ flex: 1 }}>
            <T variant="heading">Review mistakes</T>
            <T variant="caption" muted style={{ marginTop: 2 }}>
              {due} puzzle{due === 1 ? '' : 's'} due for review
            </T>
          </View>
          <View style={[styles.badge, { backgroundColor: c.dangerSoft }]}>
            <T variant="bodyStrong" color={c.danger}>
              {due}
            </T>
          </View>
        </Card>
      )}

      <SectionTitle>More ways to train</SectionTitle>
      <View style={styles.grid}>
        <ModeTile
          glyph="⏱"
          title="Puzzle Rush"
          subtitle={rushBest !== null ? `Best: ${rushBest}` : '3 minutes, 3 lives'}
          onPress={() => router.push('/rush')}
          testID="mode-rush"
        />
        <ModeTile
          glyph="🧩"
          title="Themes"
          subtitle="Forks, pins, mates…"
          onPress={() => router.navigate('/explore')}
          testID="mode-themes"
        />
        <ModeTile
          glyph="🎛"
          title="Custom"
          subtitle="Your own mix"
          onPress={() => router.push('/custom')}
          testID="mode-custom"
        />
        <ModeTile
          glyph="★"
          title="Bookmarks"
          subtitle="Saved puzzles"
          onPress={() => router.push({ pathname: '/session', params: { mode: 'bookmarks' } })}
          testID="mode-bookmarks"
        />
      </View>
      <T variant="caption" muted center style={{ marginTop: space.xl }}>
        Puzzle rating is a TacticLab training estimate, not a Lichess or FIDE rating.
      </T>
    </Screen>
  );
}

function ModeTile({
  glyph,
  title,
  subtitle,
  onPress,
  testID,
}: {
  glyph: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Card onPress={onPress} style={styles.tile} accessibilityLabel={title} testID={testID}>
      <Text style={{ fontSize: 24 }}>{glyph}</Text>
      <T variant="bodyStrong" style={{ marginTop: space.sm }}>
        {title}
      </T>
      <T variant="caption" muted numberOfLines={1}>
        {subtitle}
      </T>
    </Card>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: { marginTop: space.xl, padding: space.xl, borderRadius: radius.xl },
  heroCta: {
    alignSelf: 'flex-start',
    marginTop: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    borderRadius: radius.pill,
  },
  badge: {
    minWidth: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47.5%', flexGrow: 1 },
});
