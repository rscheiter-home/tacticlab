import * as Linking from 'expo-linking';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LICHESS_TRAINING_URL } from '../config';
import type { PuzzleRecord } from '../domain/puzzle';
import type { SessionState } from '../domain/puzzleSession';
import { categoriesForTags, categoryByKey } from '../domain/themes';
import type { ModeKey, SessionConfig } from '../domain/training';
import { AttemptRecorder } from '../services/attemptRecorder';
import type { AttemptResult } from '../services/trainer';
import { useApp } from '../state/AppContext';
import { Board } from '../ui/board/Board';
import { Button, EmptyState, IconButton, Loading, ProgressBar, T } from '../ui/components';
import { BOARD_THEMES, radius, space } from '../ui/theme';
import { haptic } from '../ui/feedback';
import { parseConfig, type SessionParams } from '../ui/sessionParams';
import { usePuzzleController } from '../ui/usePuzzleController';
import { Split } from '../ui/components/Split';
import { boardSizeFor, gutter, layoutKind } from '../ui/layout';

function sessionTitle(c: SessionConfig): string {
  switch (c.mode) {
    case 'adaptive':
      return 'Adaptive training';
    case 'theme':
      return categoryByKey(c.theme)?.label ?? 'Theme training';
    case 'custom':
      return 'Custom session';
    case 'review':
      return 'Review mistakes';
    case 'bookmarks':
      return 'Saved puzzles';
    case 'workout':
      return 'Daily workout';
    case 'single':
      return 'Puzzle';
  }
}

const EMPTY_MESSAGES: Partial<Record<ModeKey, { glyph: string; title: string; message: string }>> = {
  review: {
    glyph: '🎉',
    title: 'All caught up',
    message: 'Nothing to review right now. Puzzles you miss come back here, the first time after a day.',
  },
  bookmarks: {
    glyph: '🔖',
    title: 'All saved puzzles done',
    message: 'Tap the star below a puzzle to save more.',
  },
  workout: { glyph: '✅', title: 'Workout complete', message: 'Great work. Come back tomorrow for a new workout.' },
  custom: { glyph: '🏁', title: 'Session complete', message: 'You finished this custom session.' },
  single: { glyph: '✓', title: 'Puzzle finished', message: 'That was the only puzzle in this session.' },
};

export default function SessionScreen() {
  const params = useLocalSearchParams<SessionParams>();
  // Route params are a fresh object on every render; key the config on its content.
  const paramsKey = JSON.stringify(params);
  const config = useMemo(() => parseConfig(JSON.parse(paramsKey) as SessionParams), [paramsKey]);
  const { trainer, settings, colors: c, bumpData, player } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const kind = layoutKind(width, height);
  const boardSize = boardSizeFor({
    width,
    height,
    phone: Math.min(width, height * 0.6, 640),
    chrome: insets.top + insets.bottom + 200,
    share: 0.64,
  });

  const [puzzle, setPuzzle] = useState<PuzzleRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhausted] = useState(false);
  /** The same puzzle again after it was finished: nothing is recorded. */
  const [retrying, setRetrying] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [count, setCount] = useState({ done: 0, total: 0 });
  const seen = useRef<string[]>([]);
  const attempt = useRef<AttemptRecorder | null>(null);
  const touched = useRef(false);
  /** Time spent in analysis during this puzzle; it is not solving time. */
  const pausedMs = useRef(0);
  const pausedAt = useRef<number | null>(null);

  // Each load gets a generation number; a slower, older load never overwrites a newer one.
  const loadGen = useRef(0);
  const autoNextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);

  useEffect(
    () => () => {
      if (autoNextTimer.current) clearTimeout(autoNextTimer.current);
    },
    [],
  );

  const loadNext = useCallback(async () => {
    if (autoNextTimer.current) {
      clearTimeout(autoNextTimer.current);
      autoNextTimer.current = null;
    }
    const gen = ++loadGen.current;
    setLoading(true);
    setResult(null);
    setRetrying(false);
    attempt.current = null;
    touched.current = false;
    pausedMs.current = 0;
    try {
      const next = await trainer.nextPuzzle(config, seen.current);
      if (gen !== loadGen.current) return;
      if (config.mode === 'workout') {
        const w = await trainer.progress.getWorkout(config.day);
        if (gen !== loadGen.current) return;
        if (w) setCount({ done: w.completedIds.length, total: w.puzzleIds.length });
      } else if (config.mode === 'custom') {
        setCount({ done: seen.current.length, total: config.length });
      }
      if (!next) {
        setExhausted(true);
        setPuzzle(null);
      } else {
        seen.current.push(next.id);
        const marked = await trainer.progress.isBookmarked(next.id);
        if (gen !== loadGen.current) return;
        setBookmarked(marked);
        attempt.current = new AttemptRecorder(
          trainer,
          next,
          config.mode,
          Date.now(),
          config.mode === 'workout' ? config.day : undefined,
        );
        setPuzzle(next);
      }
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [trainer, config]);

  useEffect(() => {
    // Fetch-on-mount: loadNext sets a loading flag before its async query.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadNext();
  }, [loadNext]);

  const record = useCallback(
    async (s: SessionState) => {
      const r = await attempt.current?.finish(s, pausedMs.current);
      if (!r) return;
      setResult(r);
      if (config.mode === 'workout') setCount((x) => ({ ...x, done: Math.min(x.total, x.done + 1) }));
      bumpData();
    },
    [config, bumpData],
  );

  const ctl = usePuzzleController(puzzle, {
    sound: settings.sound,
    haptics: settings.haptics,
    animations: settings.animations,
    // Stored at once: the app may be closed before the puzzle ends.
    onFirstMistake: (s) => {
      void attempt.current?.miss(s, pausedMs.current).then(bumpData);
    },
    onFinish: (s) => {
      void record(s).then(() => {
        if (settings.autoNext && s.phase === 'solved' && !s.failed && s.hintsUsed === 0) {
          if (autoNextTimer.current) clearTimeout(autoNextTimer.current);
          autoNextTimer.current = setTimeout(() => {
            autoNextTimer.current = null;
            void loadNext();
          }, 900);
        }
      });
    },
  });

  useFocusEffect(
    useCallback(() => {
      if (pausedAt.current !== null) pausedMs.current += Date.now() - pausedAt.current;
      pausedAt.current = null;
    }, []),
  );

  const analyze = () => {
    if (!puzzle || pausedAt.current !== null) return;
    if (autoNextTimer.current) clearTimeout(autoNextTimer.current);
    autoNextTimer.current = null;
    pausedAt.current = Date.now();
    router.push({
      pathname: '/analysis',
      params: { puzzleId: puzzle.id, wrong: JSON.stringify(ctl.state?.wrongMoves ?? []) },
    });
  };

  const onMove = (uci: string) => {
    touched.current = true;
    ctl.onMove(uci);
  };

  const skip = async () => {
    // Ignore repeated taps while a skip is being processed.
    if (busyRef.current || loading) return;
    busyRef.current = true;
    try {
      // Skipping after interacting counts as a failure; an untouched skip is free.
      if (ctl.state && !ctl.finished && (touched.current || ctl.state.hintsUsed > 0)) {
        await record({ ...ctl.state, failed: true });
      } else if (puzzle && config.mode === 'workout' && !ctl.finished) {
        // An untouched skip is free, but it still uses up the workout slot.
        await trainer.skipWorkoutPuzzle(config.day, puzzle.id);
        bumpData();
      }
      await loadNext();
    } finally {
      busyRef.current = false;
    }
  };

  const toggleBookmark = async () => {
    if (!puzzle) return;
    const next = !bookmarked;
    setBookmarked(next);
    await trainer.progress.setBookmark(puzzle.id, next, Date.now());
    bumpData();
  };

  if (loading && !puzzle) return <Loading />;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
      <Pressable
        onPress={() => router.back()}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close session"
        testID="close-session"
      >
        <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <T variant="bodyStrong">{sessionTitle(config)}</T>
        {count.total > 0 && (
          <T variant="caption" muted>
            {count.done} / {count.total}
          </T>
        )}
      </View>
      <View style={{ minWidth: 22, alignItems: 'flex-end' }}>
        <T variant="caption" muted style={{ fontVariant: ['tabular-nums'] }}>
          Rating {Math.round(player.rating)}
        </T>
      </View>
    </View>
  );

  if (exhausted || (!puzzle && !loading)) {
    const e = EMPTY_MESSAGES[config.mode] ?? {
      glyph: '🔍',
      title: 'No puzzles found',
      message: 'No puzzles match these settings. Try another theme or difficulty.',
    };
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header}
        <EmptyState {...e} action={<Button title="Done" onPress={() => router.back()} />} />
      </View>
    );
  }

  if (ctl.error) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header}
        <EmptyState
          glyph="⚠️"
          title="This puzzle could not be loaded"
          message={ctl.error}
          action={<Button title="Next puzzle" onPress={() => void loadNext()} />}
        />
      </View>
    );
  }

  const s = ctl.state;
  const color = s?.puzzle.playerColor ?? 'w';
  const side = color === 'w' ? 'White' : 'Black';
  const status = (() => {
    switch (ctl.feedback.kind) {
      case 'wrong':
        return {
          title: "That's not it",
          sub: retrying ? 'Try again, or ask for a hint.' : 'This counts as a miss. Keep trying, or ask for a hint.',
          tone: c.danger,
        };
      case 'correct':
        return { title: 'Correct', sub: 'Now find the next move.', tone: c.success };
      case 'solved':
        return s?.failed
          ? {
              title: 'Solved, with a mistake',
              sub: retrying ? 'Practice only. Your first try counts.' : 'Comes back in Review.',
              tone: c.warning,
            }
          : s?.hintsUsed
            ? { title: 'Solved with a hint', sub: 'Next time, try it without one.', tone: c.success }
            : { title: 'Solved!', sub: 'No mistakes, no hints.', tone: c.success };
      case 'revealed':
        return {
          title: 'Solution shown',
          sub: retrying ? 'Practice only. Your first try counts.' : 'Counts as a miss. Comes back in Review.',
          tone: c.textMuted,
        };
      default:
        return { title: `Your turn`, sub: `Find the best move for ${side}.`, tone: c.text };
    }
  })();

  const delta = result && result.rated ? Math.round(result.ratingAfter - result.ratingBefore) : null;
  const themeLabels = puzzle
    ? categoriesForTags(puzzle.themes)
        .filter((k) => k !== 'mate')
        .map((k) => categoryByKey(k)?.label)
        .filter(Boolean)
        .slice(0, 3)
        .join(' · ')
    : '';
  const hint = ctl.hintSquares;
  const arrows = hint?.to && !ctl.finished ? [{ from: hint.from, to: hint.to, color: 'rgba(230, 160, 0, 0.9)' }] : [];
  const finished = ctl.finished;
  const total = s?.puzzle.solution.length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      <Split
        kind={kind}
        boardWidth={boardSize}
        board={
          <View style={{ alignItems: 'center' }}>
            <View style={styles.turnRow}>
              <View
                style={[
                  styles.turnDot,
                  { backgroundColor: color === 'w' ? '#FFFFFF' : '#1C1B19', borderColor: c.border },
                ]}
              />
              <T variant="caption" muted>
                {finished ? `Puzzle ${puzzle?.id} · rated ${puzzle?.rating}` : `${side} to move`}
              </T>
            </View>
            <Board
              fen={ctl.fen}
              orientation={color}
              size={boardSize}
              theme={BOARD_THEMES[settings.boardTheme]}
              movable={!finished && !ctl.busy ? color : null}
              onMove={onMove}
              lastMove={ctl.lastMove}
              hintSquare={hint?.from ?? null}
              arrows={arrows}
              marker={
                ctl.wrongSquare
                  ? { square: ctl.wrongSquare, kind: 'bad' }
                  : ctl.feedback.kind === 'solved' && ctl.lastMove && ctl.replayIndex === null
                    ? { square: ctl.lastMove.to, kind: 'good' }
                    : null
              }
              showCoordinates={settings.showCoordinates}
              animate={settings.animations}
              onInteract={(k) => {
                touched.current = true;
                if (k === 'select') haptic('select', settings.haptics);
              }}
            />
            {total > 1 && (
              <View style={{ width: boardSize, paddingHorizontal: space.lg, marginTop: space.sm }}>
                <ProgressBar value={(s?.ply ?? 0) / total} color={s?.failed ? c.warning : c.success} />
              </View>
            )}
          </View>
        }
      >
        <View style={{ paddingHorizontal: space.lg, marginTop: space.md, minHeight: 152 }}>
          <View style={[styles.statusCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={{ flex: 1 }}>
              <T variant="heading" color={status.tone} testID="status-title">
                {status.title}
              </T>
              <T variant="caption" muted style={{ marginTop: 2 }}>
                {status.sub}
              </T>
              {finished && themeLabels ? (
                <T variant="caption" muted style={{ marginTop: 2 }}>
                  Themes: {themeLabels}
                </T>
              ) : null}
            </View>
            {delta !== null && (
              <View style={[styles.delta, { backgroundColor: delta >= 0 ? c.successSoft : c.dangerSoft }]}>
                <T
                  variant="bodyStrong"
                  color={delta >= 0 ? c.success : c.danger}
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {`Rating ${delta >= 0 ? '+' : ''}${delta}`}
                </T>
              </View>
            )}
          </View>
          {(finished || (s?.wrongMoves.length ?? 0) > 0) && (
            <Button
              title={(s?.wrongMoves.length ?? 0) > 0 ? 'Analyze my move' : 'Analyze puzzle'}
              variant="secondary"
              compact
              onPress={analyze}
              style={{ marginTop: space.sm }}
              testID="analyze"
            />
          )}
        </View>
      </Split>

      <View
        style={[
          styles.toolbar,
          {
            paddingBottom: insets.bottom + space.sm,
            paddingHorizontal: gutter(width, space.sm),
            borderTopColor: c.border,
            backgroundColor: c.surface,
          },
        ]}
      >
        {!finished ? (
          <>
            <IconButton
              label="Hint"
              glyph="💡"
              onPress={() => {
                touched.current = true;
                ctl.hint();
              }}
              disabled={ctl.busy || (s?.hintLevel ?? 0) >= 2}
              testID="hint"
            />
            <IconButton label="Solution" glyph="👁" onPress={ctl.reveal} disabled={!s} testID="reveal" />
            <IconButton
              label={bookmarked ? 'Saved' : 'Save'}
              glyph={bookmarked ? '★' : '☆'}
              onPress={toggleBookmark}
              active={bookmarked}
              testID="bookmark"
            />
            <IconButton label="Skip" glyph="⏭" onPress={skip} testID="skip" />
          </>
        ) : (
          <>
            <IconButton label="Back" glyph="◀" onPress={() => ctl.replay(-1)} disabled={ctl.replayIndex === 0} />
            <IconButton label="Forward" glyph="▶" onPress={() => ctl.replay(1)} disabled={ctl.replayIndex === null} />
            <IconButton
              label="Retry"
              glyph="↺"
              onPress={() => {
                setResult(null);
                setRetrying(true);
                ctl.restart();
              }}
              testID="retry"
            />
            <IconButton
              label={bookmarked ? 'Saved' : 'Save'}
              glyph={bookmarked ? '★' : '☆'}
              onPress={toggleBookmark}
              active={bookmarked}
            />
            <IconButton
              label="Lichess"
              glyph="↗"
              onPress={() => puzzle && void Linking.openURL(`${LICHESS_TRAINING_URL}${puzzle.id}`)}
            />
            <View style={{ flex: 1, paddingLeft: space.sm }}>
              <Button title="Next" onPress={() => void loadNext()} testID="next-puzzle" loading={loading} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    gap: space.md,
  },
  turnRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: space.sm },
  turnDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  delta: { paddingHorizontal: space.md, paddingVertical: space.xs + 2, borderRadius: radius.pill },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
