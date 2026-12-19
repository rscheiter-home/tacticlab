import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Totals } from '../../data/progressRepo';
import { addDays, smoothedAccuracy, type Streaks } from '../../domain/stats';
import { categoryByKey } from '../../domain/themes';
import type { WeakTheme } from '../../services/trainer';
import { useApp } from '../../state/AppContext';
import { BarChart, LineChart } from '../../ui/charts';
import {
  Card,
  Divider,
  EmptyState,
  ProgressBar,
  Row,
  Screen,
  SectionTitle,
  Segmented,
  Stat,
  T,
} from '../../ui/components';
import { GameplayStats } from '../../ui/game/GameplayStats';
import { space } from '../../ui/theme';

interface Data {
  totals: Totals;
  streaks: Streaks;
  history: number[];
  days: { label: string; value: number; secondary: number }[];
  weekAttempts: number;
  themes: WeakTheme[];
  rushBest: number | null;
  rushRuns: number;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function fmtDuration(ms: number | null): string {
  if (ms === null) return '–';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

type ProgressView = 'puzzles' | 'games';

/** Puzzle and gameplay progress are independent; this screen only switches between them. */
export default function ProgressScreen() {
  const params = useLocalSearchParams<{ view?: string; at?: string }>();
  const [view, setView] = useState<ProgressView>('puzzles');
  const asked = params.view;
  useEffect(() => {
    // Opened from Play with a wish for the gameplay half.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (asked === 'games') setView('games');
  }, [asked, params.at]);
  return (
    <Screen>
      <T variant="display">Progress</T>
      <View style={{ marginTop: space.md }}>
        <Segmented<ProgressView>
          options={[
            { value: 'puzzles', label: 'Puzzles' },
            { value: 'games', label: 'Gameplay' },
          ]}
          value={view}
          onChange={setView}
          testID="progress-view"
        />
      </View>
      {view === 'puzzles' ? <PuzzleProgress /> : <GameplayStats />}
    </Screen>
  );
}

function PuzzleProgress() {
  const { trainer, player, dataVersion, colors: c } = useApp();
  const [data, setData] = useState<Data | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const today = trainer.today();
        const from = addDays(today, -13);
        const [totals, streaks, hist, activity, themes, best, runs] = await Promise.all([
          trainer.progress.totals(),
          trainer.streaks(),
          trainer.progress.ratingHistory(300),
          trainer.progress.dailyActivity(from),
          trainer.weakThemes(3),
          trainer.progress.personalBest('rush'),
          trainer.progress.rushRuns(1000),
        ]);
        const byDay = new Map(activity.map((a) => [a.day, a]));
        const days = Array.from({ length: 14 }, (_, i) => {
          const d = addDays(from, i);
          const a = byDay.get(d);
          const wd = new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' });
          return { label: wd, value: a?.attempts ?? 0, secondary: a?.solved ?? 0 };
        });
        if (!alive) return;
        setData({
          totals,
          streaks,
          history: hist.map((h) => h.rating),
          days,
          weekAttempts: days.slice(7).reduce((s, d) => s + d.value, 0),
          themes,
          rushBest: best?.score ?? null,
          rushRuns: runs.length,
        });
      })();
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trainer, dataVersion]),
  );

  if (!data) return null;
  const t = data.totals;
  const history = data.history.length > 0 ? data.history : [player.rating];
  const peak = Math.round(Math.max(...history));
  const strengths = [...data.themes].sort((a, b) => a.weakness - b.weakness).slice(0, 3);
  const weaknesses = data.themes.filter((w) => w.weakness > 0.3).slice(0, 3);

  return (
    <>
      {t.attempts === 0 ? (
        <EmptyState
          glyph="📈"
          title="Your stats will appear here"
          message="Solve a few puzzles to see your rating trend, accuracy and strongest themes."
        />
      ) : (
        <>
          <Card style={{ marginTop: space.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View>
                <T variant="overline" muted>
                  Puzzle rating
                </T>
                <T variant="display" style={{ fontVariant: ['tabular-nums'] }}>
                  {Math.round(player.rating)}
                </T>
              </View>
              <T variant="caption" muted>
                Peak {peak}
                {player.games < 20 ? ' · provisional' : ''}
              </T>
            </View>
            {history.length > 1 && (
              <View style={{ marginTop: space.md }}>
                <LineChart values={history} label={`Rating history, currently ${Math.round(player.rating)}`} />
              </View>
            )}
            <T variant="caption" muted style={{ marginTop: space.sm }}>
              TacticLab estimate from rated puzzles. Not a Lichess or FIDE rating.
            </T>
          </Card>

          <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.md }}>
            <Card style={{ flex: 1 }}>
              <Stat label="Current streak" value={`${data.streaks.current}d`} hint={`Best ${data.streaks.longest}d`} />
            </Card>
            <Card style={{ flex: 1 }}>
              <Stat label="This week" value={String(data.weekAttempts)} hint="puzzles" />
            </Card>
          </View>

          <SectionTitle>Activity · last 14 days</SectionTitle>
          <Card>
            <BarChart bars={data.days} label="Puzzles attempted and solved per day, last 14 days" />
            <View style={{ flexDirection: 'row', gap: space.lg, marginTop: space.sm }}>
              <Legend color={c.chart} opacity={1} label="Solved" />
              <Legend color={c.chart} opacity={0.3} label="Attempted" />
            </View>
          </Card>

          <SectionTitle>Accuracy</SectionTitle>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <Stat
                label="First-try accuracy"
                value={t.firstTryAttempts ? pct(t.firstTrySolved / t.firstTryAttempts) : '–'}
              />
              <Stat label="Overall" value={pct(t.solved / t.attempts)} hint="clean solves" />
            </View>
            <View style={{ flexDirection: 'row', marginTop: space.lg }}>
              <Stat
                label="Puzzles solved"
                value={t.completed.toLocaleString()}
                hint={`of ${t.attempts.toLocaleString()} attempt${t.attempts === 1 ? '' : 's'}`}
              />
              <Stat label="Avg. solve time" value={fmtDuration(t.avgSolveMs)} />
            </View>
            <View style={{ flexDirection: 'row', marginTop: space.lg }}>
              <Stat label="Hints used" value={pct(t.hintAttempts / t.attempts)} hint="of attempts" />
              <Stat label="Time trained" value={fmtDuration(t.totalMs)} />
            </View>
          </Card>

          {data.themes.length > 0 && (
            <>
              <SectionTitle>Where to improve</SectionTitle>
              <Card style={{ paddingVertical: space.xs }}>
                {(weaknesses.length ? weaknesses : data.themes.slice(0, 3)).map((w, i) => (
                  <ThemeRow key={w.theme} w={w} first={i === 0} />
                ))}
              </Card>
              {strengths.length > 0 && (
                <>
                  <SectionTitle>Strengths</SectionTitle>
                  <Card style={{ paddingVertical: space.xs }}>
                    {strengths.map((w, i) => (
                      <ThemeRow key={w.theme} w={w} first={i === 0} />
                    ))}
                  </Card>
                </>
              )}
            </>
          )}

          <SectionTitle>Puzzle Rush</SectionTitle>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Personal best" value={data.rushBest !== null ? String(data.rushBest) : '–'} />
              <Stat label="Runs played" value={String(data.rushRuns)} />
            </View>
          </Card>
        </>
      )}
    </>
  );
}

function ThemeRow({ w, first }: { w: WeakTheme; first: boolean }) {
  const c = useApp().colors;
  const acc = smoothedAccuracy(w.solved, w.attempts);
  return (
    <View>
      {!first && <Divider />}
      <Row
        title={categoryByKey(w.theme)?.label ?? w.theme}
        subtitle={`${w.solved} of ${w.attempts} solved`}
        right={
          <View style={{ width: 70 }}>
            <ProgressBar value={acc} color={acc < 0.5 ? c.danger : acc < 0.7 ? c.warning : c.success} />
          </View>
        }
      />
    </View>
  );
}

function Legend({ color, opacity, label }: { color: string; opacity: number; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color, opacity }} />
      <T variant="caption" muted>
        {label}
      </T>
    </View>
  );
}
