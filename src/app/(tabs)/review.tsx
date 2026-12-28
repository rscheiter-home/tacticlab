import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import type { PuzzleRecord } from '../../domain/puzzle';
import type { Outcome } from '../../domain/puzzleSession';
import type { ReviewItem } from '../../domain/srs';
import { categoriesForTags, categoryByKey } from '../../domain/themes';
import { useApp } from '../../state/AppContext';
import { Button, Card, Divider, EmptyState, Row, Screen, SectionTitle, Segmented, T } from '../../ui/components';
import { TabHeader } from '../../ui/components/ScreenHeader';
import { space } from '../../ui/theme';

type Tab = 'mistakes' | 'bookmarks' | 'history';

interface HistoryItem {
  puzzleId: string;
  outcome: Outcome;
  startedAt: number;
}

const ABOUT: Record<Tab, string> = {
  mistakes: 'Puzzles you missed come back after a day, then after longer and longer breaks, until you know them.',
  bookmarks: 'Puzzles you saved with the star.',
  history: 'The puzzles you tried most recently, up to 50. Tap one to analyze it.',
};

const OUTCOME: Record<Outcome, string> = { solved: 'Solved', solvedWithHelp: 'Solved with a hint', failed: 'Missed' };

function dueLabel(dueAt: number, now: number): string {
  const days = Math.ceil((dueAt - now) / 86_400_000);
  if (days <= 0) return 'Due now';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

function puzzleSubtitle(p: PuzzleRecord): string {
  const cats = categoriesForTags(p.themes)
    .map((k) => categoryByKey(k))
    .filter((c) => c && (c.group === 'motif' || c.group === 'mate'))
    .slice(0, 2)
    .map((c) => c!.label);
  return [`Rated ${p.rating}`, ...cats].join(' · ');
}

export default function ReviewScreen() {
  const { trainer, dataVersion, colors: c } = useApp();
  const [tab, setTab] = useState<Tab>('mistakes');
  const [due, setDue] = useState<ReviewItem[]>([]);
  const [upcoming, setUpcoming] = useState<ReviewItem[]>([]);
  const [counts, setCounts] = useState({ due: 0, scheduled: 0, graduated: 0 });
  const [puzzles, setPuzzles] = useState<Map<string, PuzzleRecord>>(new Map());
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const t = Date.now();
        const [d, u, cnt, b, h] = await Promise.all([
          trainer.reviewQueue(),
          trainer.progress.upcomingReviews(t, 50),
          trainer.progress.reviewCounts(t),
          trainer.progress.bookmarks(),
          trainer.progress.recentPuzzles(50),
        ]);
        const ids = [...d.slice(0, 50), ...u].map((x) => x.puzzleId).concat([...b, ...h].map((x) => x.puzzleId));
        const recs = await trainer.puzzles.getMany([...new Set(ids)]);
        if (!alive) return;
        setNow(t);
        setDue(d);
        setUpcoming(u);
        setCounts(cnt);
        setBookmarks(b.map((x) => x.puzzleId));
        setHistory(h);
        setPuzzles(new Map(recs.map((p) => [p.id, p])));
      })();
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trainer, dataVersion]),
  );

  const openOne = (id: string, mode: 'single' = 'single') =>
    router.push({ pathname: '/session', params: { mode, puzzleId: id } });

  const analyze = (puzzleId: string) => router.push({ pathname: '/analysis', params: { puzzleId } });

  const list = (ids: { id: string; subtitle?: string }[], open: (id: string) => void = openOne) => (
    <Card style={{ paddingVertical: space.xs }}>
      {ids.map((x, i) => {
        const p = puzzles.get(x.id);
        return (
          <View key={x.id}>
            {i > 0 && <Divider />}
            <Row
              title={p ? `Puzzle ${p.id}` : x.id}
              subtitle={[x.subtitle, p ? puzzleSubtitle(p) : undefined].filter(Boolean).join(' · ')}
              onPress={() => open(x.id)}
            />
          </View>
        );
      })}
    </Card>
  );

  return (
    <Screen>
      <TabHeader title="Review" />
      <View style={{ height: space.md }} />
      <Segmented<Tab>
        options={[
          { value: 'mistakes', label: `Mistakes${counts.due ? ` (${counts.due})` : ''}` },
          { value: 'bookmarks', label: `Saved${bookmarks.length ? ` (${bookmarks.length})` : ''}` },
          { value: 'history', label: 'History' },
        ]}
        value={tab}
        onChange={setTab}
        testID="review-tabs"
      />
      <T variant="caption" muted style={{ marginTop: space.md }}>
        {ABOUT[tab]}
      </T>

      {tab === 'history' ? (
        history.length > 0 ? (
          <>
            <View style={{ height: space.md }} />
            {list(
              history
                .filter((h) => puzzles.has(h.puzzleId))
                .map((h) => ({
                  id: h.puzzleId,
                  subtitle: `${OUTCOME[h.outcome]}, ${new Date(h.startedAt).toLocaleDateString()}`,
                })),
              analyze,
            )}
          </>
        ) : (
          <EmptyState glyph="🕘" title="No puzzles yet" message="Puzzles you try appear here, ready to analyze." />
        )
      ) : tab === 'mistakes' ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.lg }}>
            <Card style={{ flex: 1 }}>
              <T variant="number" color={counts.due ? c.danger : c.text}>
                {counts.due}
              </T>
              <T variant="caption" muted>
                Due now
              </T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T variant="number">{counts.scheduled}</T>
              <T variant="caption" muted>
                Scheduled
              </T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T variant="number" color={c.success}>
                {counts.graduated}
              </T>
              <T variant="caption" muted>
                Mastered
              </T>
            </Card>
          </View>
          {counts.due > 0 ? (
            <Button
              title={`Review ${counts.due} puzzle${counts.due === 1 ? '' : 's'}`}
              onPress={() => router.push({ pathname: '/session', params: { mode: 'review' } })}
              style={{ marginTop: space.lg }}
              testID="review-start"
            />
          ) : null}
          {due.length > 0 && (
            <>
              <SectionTitle>Due now</SectionTitle>
              {list(
                due
                  .slice(0, 50)
                  .map((d) => ({ id: d.puzzleId, subtitle: d.lapses > 0 ? `Missed ${d.lapses + 1}×` : undefined })),
              )}
            </>
          )}
          {upcoming.length > 0 && (
            <>
              <SectionTitle>Coming up</SectionTitle>
              {list(upcoming.map((u) => ({ id: u.puzzleId, subtitle: dueLabel(u.dueAt, now) })))}
            </>
          )}
          {counts.due === 0 && counts.scheduled === 0 && (
            <EmptyState
              glyph="🎯"
              title="No mistakes to review"
              message="When you miss a puzzle, it waits here for you to try again."
            />
          )}
        </>
      ) : bookmarks.length > 0 ? (
        <>
          <Button
            title="Practice saved puzzles"
            onPress={() => router.push({ pathname: '/session', params: { mode: 'bookmarks' } })}
            style={{ marginTop: space.lg }}
          />
          <SectionTitle>Saved puzzles</SectionTitle>
          {list(bookmarks.map((id) => ({ id })))}
        </>
      ) : (
        <EmptyState glyph="☆" title="No saved puzzles yet" message="Tap the star below a puzzle to save it here." />
      )}
    </Screen>
  );
}
