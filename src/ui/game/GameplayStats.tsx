import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import type { StoredRating } from '../../data/gameRepo';
import { gameStats, type Breakdown, type GameListItem, type Record3 } from '../../domain/game/gameStats';
import { PROVISIONAL_RATED_GAMES } from '../../domain/game/gameRating';
import type { GamePlayer } from '../../services/games';
import { useApp } from '../../state/AppContext';
import { LineChart } from '../charts';
import { Button, Card, Divider, EmptyState, Row, SectionTitle, Segmented, Stat, T } from '../components';
import { space, type } from '../theme';
import { formatDuration } from './format';

const DAY = 86_400_000;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–');
const one = (n: number | null) => (n === null ? '–' : n.toFixed(1));

/** Gameplay half of the Progress tab. Headline figures first, breakdowns on request. */
export function GameplayStats() {
  const { games, dataVersion } = useApp();
  const [data, setData] = useState<{
    items: GameListItem[];
    ratings: StoredRating[];
    player: GamePlayer;
    now: number;
  } | null>(null);
  const [days, setDays] = useState(0);
  const [details, setDetails] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void Promise.all([games.repo.list('finished'), games.repo.ratings(), games.player()]).then(
        ([items, ratings, player]) => alive && setData({ items, ratings, player, now: Date.now() }),
      );
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [games, dataVersion]),
  );
  const since = data && days ? data.now - days * DAY : 0;
  const s = useMemo(() => (data ? gameStats(data.items, since) : null), [data, since]);
  if (!data || !s) return null;

  if (data.items.every((g) => g.source === 'import') && data.ratings.length === 0) {
    return (
      <EmptyState
        glyph="♟"
        title="No games yet"
        message="Play the computer to see your gameplay rating and statistics."
        action={<Button title="Play" onPress={() => router.navigate('/play')} />}
      />
    );
  }
  const inRange = data.ratings.filter((r) => r.completedAt >= since);
  const curve = inRange.length ? [inRange[0]!.before, ...inRange.map((r) => r.after)] : [];
  const peak = data.ratings.length
    ? Math.max(data.ratings[0]!.before, ...data.ratings.map((r) => r.after))
    : data.player.rating;
  return (
    <View testID="gameplay-stats">
      <Card style={{ marginTop: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View>
            <T variant="overline" muted>
              Gameplay rating
            </T>
            <T variant="display" style={type.tabular}>
              {data.player.rating}
            </T>
          </View>
          <T variant="caption" muted style={{ flexShrink: 1, textAlign: 'right' }}>
            Highest {peak}
            {data.player.provisional
              ? `\nProvisional: ${data.player.ratedGames} of ${PROVISIONAL_RATED_GAMES} games`
              : ''}
          </T>
        </View>
        {curve.length > 1 && (
          <View style={{ marginTop: space.md }}>
            <LineChart values={curve} label={`Gameplay rating history, currently ${data.player.rating}`} />
          </View>
        )}
        <T variant="caption" muted style={{ marginTop: space.sm }}>
          Estimate from rated games against this computer. Separate from your puzzle rating.
        </T>
      </Card>

      <View style={{ marginTop: space.lg }}>
        <Segmented<number>
          options={[
            { value: 7, label: '7 days' },
            { value: 30, label: '30 days' },
            { value: 90, label: '90 days' },
            { value: 0, label: 'All' },
          ]}
          value={days}
          onChange={setDays}
          testID="stats-range"
        />
      </View>

      <SectionTitle>All games</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Games" value={String(s.all.games)} />
          <Stat label="Win rate" value={pct(s.all.win, s.all.games)} />
          <Stat label="Win streak" value={String(s.currentStreak)} hint={`Longest ${s.longestStreak}`} />
        </View>
        <Wdl r={s.all} />
      </Card>

      <SectionTitle>Analyzed games</SectionTitle>
      <Card>
        {s.analyzed ? (
          <>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Accuracy" value={s.avgAccuracy === null ? '–' : `${Math.round(s.avgAccuracy)}%`} />
              <Stat label="Mistakes" value={one(s.avgMistakes)} hint="per game" />
              <Stat label="Blunders" value={one(s.avgBlunders)} hint="per game" />
            </View>
            <T variant="caption" muted style={{ marginTop: space.sm }}>
              Your moves in {s.analyzed} analyzed {s.analyzed === 1 ? 'game' : 'games'} of {s.all.games}.
            </T>
          </>
        ) : (
          <T muted>Analyze a game to see your average accuracy and mistakes.</T>
        )}
      </Card>

      {details ? (
        <>
          <Table
            title="Rated and unrated"
            rows={[
              { label: 'Rated', ...s.rated },
              { label: 'Unrated', ...s.unrated },
            ]}
          />
          <Table title="By color" rows={s.byColor} />
          <Table title="By opponent strength" rows={s.byStrength} />
          <Table title="By time control" rows={s.byTime} />
          <SectionTitle>Average game</SectionTitle>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Moves" value={s.avgMoves === null ? '–' : String(Math.round(s.avgMoves))} />
              <Stat label="Duration" value={formatDuration(s.avgMs)} />
            </View>
          </Card>
        </>
      ) : (
        <Button
          title="Show details"
          variant="secondary"
          onPress={() => setDetails(true)}
          style={{ marginTop: space.lg }}
          testID="stats-details"
        />
      )}
      <Card style={{ marginTop: space.lg, paddingVertical: space.xs }}>
        <Row title="Game history" onPress={() => router.push('/games')} />
      </Card>
    </View>
  );
}

function Wdl({ r }: { r: Record3 }) {
  const { colors: c } = useApp();
  if (!r.games) return null;
  const parts = [
    { n: r.win, color: c.success, label: r.win === 1 ? 'win' : 'wins' },
    { n: r.draw, color: c.textMuted, label: r.draw === 1 ? 'draw' : 'draws' },
    { n: r.loss, color: c.danger, label: r.loss === 1 ? 'loss' : 'losses' },
  ];
  return (
    <View style={{ marginTop: space.md }}>
      <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 }}>
        {parts.map((p) => (p.n ? <View key={p.label} style={{ flex: p.n, backgroundColor: p.color }} /> : null))}
      </View>
      <T variant="caption" muted style={{ marginTop: 6 }}>
        {parts.map((p) => `${p.n} ${p.label}`).join(' · ')}
      </T>
    </View>
  );
}

function Table({ title, rows }: { title: string; rows: Breakdown[] }) {
  const shown = rows.filter((r) => r.games > 0);
  if (!shown.length) return null;
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <Card style={{ paddingVertical: space.xs }}>
        {shown.map((r, i) => (
          <View key={r.label}>
            {i > 0 && <Divider />}
            <Row
              title={r.label}
              subtitle={`${r.win} won · ${r.draw} drawn · ${r.loss} lost`}
              right={
                <T variant="bodyStrong" style={type.tabular}>
                  {pct(r.win, r.games)}
                </T>
              }
            />
          </View>
        ))}
      </Card>
    </>
  );
}
