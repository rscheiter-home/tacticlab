import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PuzzleRecord } from '../domain/puzzle';
import type { SessionState } from '../domain/puzzleSession';
import {
  newRush,
  rushRecord,
  rushTimeLeft,
  RUSH_DURATION_MS,
  RUSH_MAX_STRIKES,
  type RushState,
} from '../domain/training';
import { useApp } from '../state/AppContext';
import { Board } from '../ui/board/Board';
import { Button, Card, T } from '../ui/components';
import { haptic, playSound } from '../ui/feedback';
import { BOARD_THEMES, radius, space } from '../ui/theme';
import { usePuzzleController } from '../ui/usePuzzleController';
import { boardSizeFor } from '../ui/layout';

/**
 * Puzzle Rush: 3 minutes, 3 strikes, puzzles get progressively harder.
 * A mistake costs a strike and moves on immediately. Does not affect rating
 * or the review queue (documented in docs/PRODUCT.md).
 */
export default function RushScreen() {
  const { trainer, settings, colors: c, bumpData } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const boardSize = boardSizeFor({
    width,
    height,
    phone: Math.min(width, height * 0.58, 640),
    chrome: insets.top + insets.bottom + 230,
    share: 0.66,
  });

  const [phase, setPhase] = useState<'intro' | 'playing' | 'done'>('intro');
  const [rush, setRush] = useState<RushState>(newRush(0));
  const [puzzle, setPuzzle] = useState<PuzzleRecord | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [best, setBest] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);
  const seen = useRef<string[]>([]);
  const rushRef = useRef(rush);
  const updateRush = useCallback((r: RushState) => {
    rushRef.current = r;
    setRush(r);
  }, []);
  const puzzleRef = useRef<PuzzleRecord | null>(null);
  // The ref guards against double-reporting within one tick; the state locks the board.
  const advancing = useRef(false);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    void trainer.progress.personalBest('rush').then((b) => setBest(b?.score ?? null));
  }, [trainer]);

  // Bumped on every run start, so a pending load from a previous run is ignored.
  const runId = useRef(0);
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const puzzleStartedAt = useRef(0);
  const clearNextTimer = () => {
    if (nextTimer.current) clearTimeout(nextTimer.current);
    nextTimer.current = null;
  };
  useEffect(() => clearNextTimer, []);

  const loadPuzzle = useCallback(
    async (index: number) => {
      const run = runId.current;
      const p = await trainer.rushPuzzle(index, seen.current);
      if (run !== runId.current) return;
      if (p) seen.current.push(p.id);
      puzzleStartedAt.current = Date.now();
      puzzleRef.current = p;
      setPuzzle(p);
      advancing.current = false;
      setLocked(false);
    },
    [trainer],
  );

  const finishRun = useCallback(
    async (final: RushState) => {
      setPhase('done');
      const isBest = await trainer.progress.recordRush(final.startedAt, final.score, final.strikes, Date.now());
      setNewBest(isBest);
      if (isBest) setBest(final.score);
      bumpData();
    },
    [trainer, bumpData],
  );

  const onResult = useCallback(
    (solved: boolean, s: SessionState, p: PuzzleRecord | null) => {
      if (advancing.current || phase !== 'playing') return;
      advancing.current = true;
      setLocked(true);
      const next = rushRecord(rushRef.current, solved, Date.now());
      updateRush(next);
      if (p) void trainer.recordAttempt(p, 'rush', s, puzzleStartedAt.current);
      if (next.finished) {
        void finishRun(next);
      } else {
        clearNextTimer();
        nextTimer.current = setTimeout(() => void loadPuzzle(next.index), solved ? 250 : 700);
      }
    },
    [phase, trainer, finishRun, loadPuzzle, updateRush],
  );

  const ctl = usePuzzleController(phase === 'playing' ? puzzle : null, {
    sound: settings.sound,
    haptics: settings.haptics,
    animations: settings.animations,
    onFinish: (s) => {
      if (!s.failed) onResult(true, s, puzzleRef.current);
    },
    onFirstMistake: (s) => onResult(false, { ...s, failed: true }, puzzleRef.current),
  });

  // Clock.
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (rushTimeLeft(rushRef.current, t) <= 0 && !rushRef.current.finished) {
        const final = { ...rushRef.current, finished: true };
        updateRush(final);
        playSound('error', settings.sound);
        haptic('error', settings.haptics);
        void finishRun(final);
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase, finishRun, updateRush, settings.sound, settings.haptics]);

  const start = () => {
    clearNextTimer();
    runId.current += 1;
    seen.current = [];
    const r = newRush(Date.now());
    updateRush(r);
    setNow(r.startedAt);
    setNewBest(false);
    setPhase('playing');
    void loadPuzzle(0);
  };

  const close = (
    <Pressable
      onPress={() => router.back()}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Close Puzzle Rush"
      testID="close-rush"
    >
      <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
    </Pressable>
  );

  if (phase === 'intro' || phase === 'done') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + space.sm, paddingHorizontal: space.lg }}>
        {close}
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            gap: space.lg,
            width: '100%',
            maxWidth: 480,
            alignSelf: 'center',
          }}
        >
          <Text style={{ fontSize: 56, textAlign: 'center' }}>{phase === 'done' ? (newBest ? '🏆' : '⏱') : '⏱'}</Text>
          <T variant="display" center>
            {phase === 'done' ? `${rush.score} ${rush.score === 1 ? 'puzzle' : 'puzzles'} solved` : 'Puzzle Rush'}
          </T>
          <T muted center>
            {phase === 'done'
              ? newBest
                ? 'New personal best!'
                : best !== null
                  ? `Personal best: ${best}`
                  : ''
              : `Solve as many puzzles as you can in ${RUSH_DURATION_MS / 60000} minutes. They get harder as you go. ${RUSH_MAX_STRIKES} wrong moves end the round.`}
          </T>
          {phase === 'intro' && best !== null && (
            <Card style={{ alignItems: 'center' }}>
              <T variant="overline" muted>
                Personal best
              </T>
              <T variant="number">{best}</T>
            </Card>
          )}
          <Button title={phase === 'done' ? 'Play again' : 'Start'} onPress={start} testID="rush-start" />
          {phase === 'done' && <Button title="Done" variant="secondary" onPress={() => router.back()} />}
          <T variant="caption" muted center>
            Puzzle Rush does not change your puzzle rating. Missed puzzles come back in Review.
          </T>
        </View>
      </View>
    );
  }

  const left = rushTimeLeft(rush, now);
  const secs = Math.ceil(left / 1000);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  const color = ctl.state?.puzzle.playerColor ?? 'w';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
        {close}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T variant="title" color={secs <= 15 ? c.danger : c.text} style={{ fontVariant: ['tabular-nums'] }}>
            {mm}:{ss}
          </T>
        </View>
        <View
          style={{ flexDirection: 'row', gap: 4 }}
          accessible
          accessibilityLabel={`${rush.strikes} of ${RUSH_MAX_STRIKES} wrong moves`}
          testID="rush-strikes"
        >
          {Array.from({ length: RUSH_MAX_STRIKES }, (_, i) => (
            <View key={i} style={[styles.strike, { backgroundColor: i < rush.strikes ? c.danger : c.surfaceAlt }]} />
          ))}
        </View>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <View style={[styles.score, { backgroundColor: c.surface, borderColor: c.border }]}>
          <T variant="number" testID="rush-score">
            {rush.score}
          </T>
          <T variant="caption" muted>
            solved
          </T>
          <T variant="caption" muted>
            {color === 'w' ? 'White' : 'Black'} to move{puzzle ? ` · puzzle rated ${puzzle.rating}` : ''}
          </T>
        </View>
        <Board
          fen={ctl.fen}
          orientation={color}
          size={boardSize}
          theme={BOARD_THEMES[settings.boardTheme]}
          movable={!ctl.finished && !ctl.busy && !locked ? color : null}
          onMove={ctl.onMove}
          lastMove={ctl.lastMove}
          marker={ctl.wrongSquare ? { square: ctl.wrongSquare, kind: 'bad' } : null}
          showCoordinates={settings.showCoordinates}
          animate={settings.animations}
          onInteract={(k) => k === 'select' && haptic('select', settings.haptics)}
        />
      </View>
      <View style={{ height: insets.bottom + space.xl }} />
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
  strike: { width: 14, height: 14, borderRadius: 7 },
  score: {
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space.lg,
  },
});
