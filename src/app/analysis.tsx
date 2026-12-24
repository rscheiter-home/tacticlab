import type { Square } from 'chess.js';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Candidate } from '../domain/analysis/compare';
import {
  back,
  currentNode,
  forward,
  goTo,
  movesTo,
  play,
  playMoves,
  ROOT,
  toEnd,
  toStart,
  type MoveTree,
} from '../domain/analysis/moveTree';
import { positionStatus, type PositionStatus } from '../domain/analysis/position';
import { puzzleTree, type AttemptEntry } from '../domain/analysis/puzzleTree';
import { evalView } from '../domain/analysis/perspective';
import { colorName, formatScore } from '../domain/analysis/score';
import { parseUci, preparePuzzle, type PreparedPuzzle } from '../domain/puzzle';
import { dedupeWrongMoves, parseWrongMoves } from '../domain/wrongMoves';
import type { EngineTransport } from '../engine/EngineService';
import { ANALYSIS } from '../engine/engineInfo';
import { useApp } from '../state/AppContext';
import { EngineHost } from '../ui/analysis/EngineHost';
import { EVAL_BAR, EvalBar } from '../ui/analysis/EvalBar';
import { ComparePanel, EnginePanel, MovesPanel, type Side } from '../ui/analysis/panels';
import { useComparison, useEngine, useLiveAnalysis } from '../ui/analysis/useAnalysis';
import { Board } from '../ui/board/Board';
import { Button, EmptyState, IconButton, Loading, Segmented, T } from '../ui/components';
import { haptic, playSound } from '../ui/feedback';
import { BOARD_THEMES, space } from '../ui/theme';
import { Split } from '../ui/components/Split';
import { boardSizeFor, gutter, layoutKind } from '../ui/layout';

/**
 * Free analysis of a puzzle. Reads the puzzle and the recorded wrong moves,
 * and writes nothing except the engine cache: ratings, streaks, reviews and
 * statistics cannot change here.
 */

interface Loaded {
  puzzle: PreparedPuzzle;
  tree: MoveTree;
  attempts: AttemptEntry[];
  solutionNodes: number[];
}

type Tab = 'compare' | 'engine' | 'moves';

export default function AnalysisScreen() {
  const { puzzleId, wrong } = useLocalSearchParams<{ puzzleId: string; wrong?: string }>();
  const { trainer } = useApp();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const record = await trainer.puzzles.getById(puzzleId);
      if (!record) throw new Error('This puzzle is not in the current puzzle set.');
      const stored = await trainer.progress.wrongMovesFor(puzzleId);
      const puzzle = preparePuzzle(record);
      // Moves from the session in progress come first, then earlier recorded attempts.
      const t = puzzleTree(puzzle, dedupeWrongMoves([...parseWrongMoves(wrong).reverse(), ...stored]));
      if (alive) setLoaded({ puzzle, ...t });
    })().catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [trainer, puzzleId, wrong]);

  if (error) {
    return (
      <EmptyState
        glyph="⚠️"
        title="This puzzle cannot be analyzed"
        message={error}
        action={<Button title="Close" onPress={() => router.back()} />}
      />
    );
  }
  return loaded ? <Analysis {...loaded} /> : <Loading />;
}

function endText(s: PositionStatus): string | null {
  switch (s.end) {
    case 'checkmate':
      return `Checkmate. ${colorName(s.turn === 'w' ? 'b' : 'w')} wins.`;
    case 'stalemate':
      return 'Stalemate. Draw.';
    case 'insufficient':
      return 'Draw: not enough material to mate.';
    case 'threefold':
      return 'Draw: the position occurred three times.';
    case 'fifty':
      return 'Draw by the fifty-move rule.';
    default:
      return null;
  }
}

function Analysis({ puzzle, tree: initialTree, attempts, solutionNodes }: Loaded) {
  const { settings, colors: c, analysisCache } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const kind = layoutKind(width, height);
  const boardSize = boardSizeFor({
    width,
    height,
    phone: Math.min(width - 32, height * 0.44, 560),
    chrome: insets.top + insets.bottom + 200,
    share: 0.54,
  });
  const player = puzzle.playerColor;
  const view = evalView(settings.evalPerspective, player);
  const rootFen = puzzle.startFen;

  const [attemptIndex, setAttemptIndex] = useState(0);
  const attempt = attempts[attemptIndex] ?? null;
  const [tree, setTree] = useState(() => (attempt ? goTo(initialTree, attempt.beforeNode) : initialTree));
  const [tab, setTab] = useState<Tab>('compare');
  const [side, setSide] = useState<Side | null>(null);
  const [orientation, setOrientation] = useState(player);
  const [arrowsOn, setArrowsOn] = useState(true);
  const [autoReply, setAutoReply] = useState(false);
  /** Node waiting for the engine's answer to a move the user just made. */
  const [awaitingReply, setAwaitingReply] = useState<number | null>(null);
  const [deepKeys, setDeepKeys] = useState<readonly string[]>([]);

  const host = useRef<EngineTransport>(null);
  const { state, info, epoch, retry } = useEngine(host, analysisCache);

  const node = currentNode(tree);
  const moves = useMemo(() => movesTo(tree), [tree]);
  const movesKey = moves.join(' ');
  const status = useMemo(() => positionStatus(rootFen, movesKey ? movesKey.split(' ') : []), [rootFen, movesKey]);
  const deep = deepKeys.includes(movesKey);
  const live = useLiveAnalysis(state, epoch, rootFen, moves, deep ? ANALYSIS.deepMs : ANALYSIS.initialMs);

  const beforeNode = attempt?.beforeNode ?? ROOT;
  const ply = attempt?.ply ?? 0;
  const solutionMove = puzzle.solution[ply]!;
  const compareKey = `compare:${attemptIndex}`;
  const compareRequest = useMemo(
    () => ({ rootFen, moves: movesTo(initialTree, beforeNode), attempt: attempt?.uci ?? null, solution: solutionMove }),
    [rootFen, initialTree, beforeNode, attempt, solutionMove],
  );
  const cmp = useComparison(state, epoch, compareRequest, deepKeys.includes(compareKey));

  const navigate = (t: MoveTree) => {
    setAwaitingReply(null);
    setTree(t);
  };
  const sound = (san: string) => playSound(san.includes('x') ? 'capture' : 'move', settings.sound);

  const onMove = (uci: string) => {
    const t = play(tree, uci);
    if (!t) return;
    setTree(t);
    setSide(null);
    sound(currentNode(t).move!.san);
    setAwaitingReply(autoReply ? t.current : null);
  };

  // Engine answers: play the best move once the search of this exact position has finished.
  const reply =
    awaitingReply === tree.current && live.analysis?.complete ? (live.analysis.lines[0]?.moves[0] ?? null) : null;
  const replyUci = reply?.uci ?? null;
  useEffect(() => {
    if (!replyUci) return;
    const timer = setTimeout(() => {
      setAwaitingReply(null);
      setTree((t) => (t.current === awaitingReply ? (play(t, replyUci) ?? t) : t));
      playSound('move', settings.sound);
    }, 250);
    return () => clearTimeout(timer);
  }, [replyUci, awaitingReply, settings.sound]);

  /** Adds a line to the tree and shows it after `plies` moves; Forward then follows the line. */
  const follow = (from: number, ucis: string[], plies: number) => {
    const full = playMoves(tree, from, ucis);
    const ids: number[] = [];
    for (let n = full.nodes[full.current]!; n.id !== from; n = full.nodes[n.parent!]!) ids.unshift(n.id);
    const target = ids[plies - 1];
    if (target === undefined) return;
    navigate(goTo(full, target));
    sound(full.nodes[target]!.move!.san);
  };
  const lineOf = (x: Candidate) => x.line.slice(0, 12).map((m) => m.uci);

  const showSide = (s: Side, x: Candidate) => {
    setSide(s);
    follow(beforeNode, lineOf(x), 1);
  };

  const goAttempt = (i: number) => {
    setAttemptIndex(i);
    setSide(null);
    navigate(goTo(tree, attempts[i]!.beforeNode));
  };

  const score = status.score ?? live.analysis?.lines[0]?.score ?? null;
  const arrow = (uci: string, color: string) => {
    const m = parseUci(uci);
    return { from: m.from as Square, to: m.to as Square, color };
  };
  const arrows = (() => {
    if (!arrowsOn) return [];
    if (tab === 'compare' && tree.current === beforeNode) {
      const out = [arrow(solutionMove, 'rgba(46, 138, 85, 0.85)')];
      if (attempt) out.push(arrow(attempt.uci, 'rgba(200, 60, 50, 0.85)'));
      return out;
    }
    return (live.analysis?.lines ?? [])
      .map((l, i) => arrow(l.moves[0]!.uci, `rgba(40, 110, 190, ${[0.85, 0.45, 0.25][i] ?? 0.2})`))
      .reverse();
  })();

  const starts = [
    ...(attempt && attempt.beforeNode !== ROOT ? [{ value: String(ROOT), label: 'Puzzle start' }] : []),
    { value: String(beforeNode), label: attempt ? 'Before my move' : 'Puzzle start' },
    ...(attempt
      ? [{ value: String(attempt.afterNode), label: 'After my move' }]
      : [{ value: String(solutionNodes[1] ?? ROOT), label: 'After solution' }]),
  ];
  const a = live.analysis;
  const statusText =
    endText(status) ??
    (live.error
      ? 'Engine unavailable'
      : a && a.lines.length > 0
        ? `${a.complete ? '' : 'Thinking · '}depth ${a.depth}${a.depth < ANALYSIS.trustedDepth && a.lines[0]!.score.kind !== 'mate' ? ' · preliminary' : ''}`
        : 'Thinking…');

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <EngineHost ref={host} />
      <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close analysis"
          testID="close-analysis"
        >
          <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T variant="bodyStrong">Analysis</T>
          <T variant="caption" muted>
            Puzzle {puzzle.record.id} · does not affect your rating
          </T>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <Split
        kind={kind}
        boardWidth={boardSize + EVAL_BAR}
        fill
        board={
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              <EvalBar
                score={score}
                view={view}
                height={boardSize}
                orientation={orientation}
                animate={settings.animations}
              />
              <Board
                fen={node.fen}
                orientation={orientation}
                size={boardSize}
                theme={BOARD_THEMES[settings.boardTheme]}
                movable={status.legalMoves > 0 ? status.turn : null}
                onMove={onMove}
                lastMove={node.move ? { from: node.move.from, to: node.move.to } : tree.rootLastMove}
                arrows={arrows}
                marker={node.tag === 'attempt' && node.move ? { square: node.move.to, kind: 'bad' } : null}
                showCoordinates={settings.showCoordinates}
                animate={settings.animations}
                onInteract={(k) => {
                  if (k === 'select') haptic('select', settings.haptics);
                }}
              />
            </View>

            <View style={styles.statusRow}>
              <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }} testID="eval">
                {score ? formatScore(score, view.color) : '…'}
              </T>
              <T variant="caption" muted numberOfLines={1} style={{ flex: 1 }} testID="analysis-status">
                {score && !status.end ? `${view.label} · ` : ''}
                {statusText}
              </T>
              <T variant="caption" muted>
                {status.end ? '' : `${colorName(status.turn)} to move`}
              </T>
            </View>
          </>
        }
      >
        <View style={{ paddingHorizontal: space.lg }}>
          <Segmented<Tab>
            options={[
              { value: 'compare', label: attempt ? 'Compare' : 'Solution' },
              { value: 'engine', label: 'Engine' },
              { value: 'moves', label: 'Moves' },
            ]}
            value={tab}
            onChange={setTab}
            testID="analysis-tabs"
          />
        </View>

        <ScrollView key={tab} style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, paddingTop: space.md }}>
          {tab === 'compare' && (
            <View style={{ gap: space.md }}>
              {attempts.length > 1 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {attempts.map((x, i) => (
                    <Button
                      key={x.afterNode}
                      title={x.san}
                      accessibilityLabel={`Compare my attempt ${x.san}`}
                      compact
                      variant={i === attemptIndex ? 'primary' : 'secondary'}
                      onPress={() => goAttempt(i)}
                    />
                  ))}
                </View>
              )}
              <ComparePanel
                comparison={cmp.comparison}
                view={view}
                running={cmp.running}
                error={cmp.error}
                side={side}
                onSide={showSide}
                onPlayReply={(x) => follow(beforeNode, lineOf(x), 2)}
                onDeeper={() => setDeepKeys((k) => [...k, compareKey])}
                canDeepen={!deepKeys.includes(compareKey)}
                onRetry={retry}
              />
              <T variant="caption" muted>
                Show the position
              </T>
              <Segmented
                options={starts}
                value={String(tree.current)}
                onChange={(v) => {
                  setSide(null);
                  navigate(goTo(tree, Number(v)));
                }}
                testID="start-position"
              />
            </View>
          )}
          {tab === 'engine' && (
            <EnginePanel
              analysis={live.analysis}
              view={view}
              error={live.error}
              onPlayLine={(ucis) => follow(tree.current, ucis.slice(0, 12), 1)}
              onDeeper={() => setDeepKeys((k) => [...k, movesKey])}
              canDeepen={!deep}
              arrows={arrowsOn}
              onArrows={setArrowsOn}
              autoReply={autoReply}
              onAutoReply={setAutoReply}
              onRetry={retry}
              engineLabel={
                info
                  ? `${info.version}, on this device. Started in ${(info.startupMs / 1000).toFixed(1)} s.`
                  : 'Starting the engine…'
              }
            />
          )}
          {tab === 'moves' && (
            <MovesPanel
              tree={tree}
              onGoTo={(id) => {
                setSide(null);
                navigate(goTo(tree, id));
              }}
            />
          )}
        </ScrollView>
      </Split>

      <View
        style={[
          styles.toolbar,
          {
            paddingBottom: insets.bottom + space.xs,
            paddingHorizontal: gutter(width, space.sm),
            borderTopColor: c.border,
            backgroundColor: c.surface,
          },
        ]}
      >
        <IconButton label="Reset" glyph="↺" onPress={() => navigate(toStart(tree))} disabled={tree.current === ROOT} />
        <IconButton label="Back" glyph="◀" onPress={() => navigate(back(tree))} disabled={tree.current === ROOT} />
        <IconButton label="Forward" glyph="▶" onPress={() => navigate(forward(tree))} disabled={node.next === null} />
        <IconButton label="End" glyph="⇥" onPress={() => navigate(toEnd(tree))} disabled={node.next === null} />
        <IconButton label="Flip" glyph="⇅" onPress={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} />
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: space.xs,
    paddingHorizontal: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
