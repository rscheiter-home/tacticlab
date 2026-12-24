import type { Square } from 'chess.js';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { GameRecord } from '../data/gameRepo';
import type { Candidate } from '../domain/analysis/compare';
import { currentNode, goTo, play, ROOT } from '../domain/analysis/moveTree';
import { positionStatus } from '../domain/analysis/position';
import { evalView } from '../domain/analysis/perspective';
import { colorName, formatScore } from '../domain/analysis/score';
import { CLASS_GLYPH, CLASS_LABEL, isError } from '../domain/game/classify';
import {
  criticalMoments,
  firstMover,
  graphScores,
  reviewMoves,
  reviewTree,
  searchRoot,
  summarize,
  type GameAnalysis,
} from '../domain/game/review';
import {
  aroundStops,
  backToStop,
  currentLine,
  explore,
  forwardToStop,
  jumpToEnd,
  jumpToStart,
  mistakeStops,
  openLine,
  returnToGame,
  showBefore,
  showPosition,
  startWalk,
  stepBack,
  stepForward,
  subject,
  tryMove,
  type ExploreReason,
  type Walk,
} from '../domain/game/walkthrough';
import { parseUci, type Color } from '../domain/puzzle';
import { ANALYSIS, ENGINE_ID } from '../engine/engineInfo';
import { analysisProgress, storedComparison } from '../engine/gameAnalysis';
import { useApp } from '../state/AppContext';
import { EngineSlot, type EngineSession } from '../ui/analysis/EngineSlot';
import { EVAL_BAR, EvalBar } from '../ui/analysis/EvalBar';
import { EnginePanel } from '../ui/analysis/panels';
import { useComparison, useLiveAnalysis } from '../ui/analysis/useAnalysis';
import { Board } from '../ui/board/Board';
import {
  Button,
  Divider,
  EmptyState,
  IconButton,
  Loading,
  ProgressBar,
  Row,
  Segmented,
  SwitchRow,
  T,
} from '../ui/components';
import { Sheet } from '../ui/components/Sheet';
import { haptic, playSound } from '../ui/feedback';
import { gameTitle } from '../ui/game/format';
import {
  classColor,
  EXPLORE_TITLE,
  GameMovesPanel,
  MistakeNav,
  MovePanel,
  numberedSan,
  OverviewPanel,
  playerLabel,
  RetryPanel,
  VariationPanel,
  VersusGame,
  type RetryState,
} from '../ui/game/reviewPanels';
import { sharePgn } from '../ui/game/shareFile';
import { useGameAnalysis } from '../ui/game/useGameAnalysis';
import { BOARD_THEMES, radius, space } from '../ui/theme';
import { Split } from '../ui/components/Split';
import { boardSizeFor, gutter, layoutKind } from '../ui/layout';

/**
 * Review of a finished or imported game, and free exploration from an
 * unfinished assisted game. The game is the immutable main line of the tree;
 * the only thing this screen stores is engine results.
 */

type Tab = 'overview' | 'review' | 'moves' | 'engine';

interface Loaded {
  record: GameRecord;
  stored: GameAnalysis | null;
}

export default function GameReviewScreen() {
  const { id, analyze } = useLocalSearchParams<{ id: string; analyze?: string }>();
  const { games } = useApp();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const record = await games.repo.record(Number(id));
      if (!record) throw new Error('It may have been deleted.');
      if (record.item.finishedAt === null && (record.item.rated || record.item.mode !== 'assisted'))
        throw new Error('You can analyze this game when it is finished.');
      const stored = await games.repo.analysis(record.item.id, ENGINE_ID);
      if (alive) setLoaded({ record, stored });
    })().catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [games, id]);

  if (error) {
    return (
      <EmptyState
        glyph="♟"
        title="This game cannot be shown"
        message={error}
        action={<Button title="Close" onPress={() => router.back()} />}
      />
    );
  }
  return loaded ? <Review {...loaded} analyze={analyze === '1'} /> : <Loading />;
}

const GREEN = 'rgba(46, 138, 85, 0.85)';
const RED = 'rgba(200, 60, 50, 0.85)';

function Review({ record: loaded, stored, analyze }: Loaded & { analyze: boolean }) {
  const { games, settings, colors: c, analysisCache, bumpData } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const kind = layoutKind(width, height);
  const boardSize = boardSizeFor({
    width,
    height,
    phone: Math.min(width - 32, height * 0.44, 560),
    chrome: insets.top + insets.bottom + 210,
    share: 0.54,
  });
  const [side, setSide] = useState(loaded.item.playerColor);
  const record = useMemo(() => ({ ...loaded, item: { ...loaded.item, playerColor: side } }), [loaded, side]);
  const { item, moves } = record;
  const view = evalView(settings.evalPerspective, side);
  const finished = item.finishedAt !== null;
  const first = useMemo(() => firstMover(record.initialFen), [record.initialFen]);

  const [session, setSession] = useState<EngineSession | null>(null);
  const onSession = useCallback((s: EngineSession | null) => setSession(s), []);
  const state = session?.state ?? null;
  const epoch = session?.epoch ?? 0;

  const [walk, setWalk] = useState(() => {
    const w = startWalk(reviewTree(record.initialFen, moves));
    return finished ? showPosition(w, ROOT) : w;
  });
  const { review, exploring } = walk;
  const { tree, length } = review;

  const save = useCallback(
    async (a: GameAnalysis) => {
      await games.saveAnalysis(item.id, a, a.complete ? summarize(a, moves, first) : null);
      if (a.complete) bumpData();
    },
    [games, item.id, moves, first, bumpData],
  );
  const job = useGameAnalysis(session, review, first, stored, finished && analyze, save);
  const { analysis } = job;

  const reviews = useMemo(
    () => (analysis ? reviewMoves(analysis, moves, first) : moves.map(() => null)),
    [analysis, moves, first],
  );
  const scores = useMemo(
    () => (analysis ? graphScores(analysis, reviews) : Array(length + 1).fill(null)),
    [analysis, reviews, length],
  );
  const summary = useMemo(() => (analysis ? summarize(analysis, moves, first) : null), [analysis, moves, first]);
  const moments = useMemo(() => criticalMoments(reviews), [reviews]);

  const [tab, setTab] = useState<Tab>(finished ? 'overview' : 'engine');
  const [orientation, setOrientation] = useState<Color>(side ?? 'w');
  const [menu, setMenu] = useState(false);
  const [arrowsOn, setArrowsOn] = useState(true);
  const [autoReply, setAutoReply] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState<number | null>(null);
  const [deepKeys, setDeepKeys] = useState<readonly string[]>([]);
  const [versus, setVersus] = useState(false);

  // ------------------------------------------------------------ mistakes

  const [mineOnly, setMineOnly] = useState(false);
  const stops = useMemo(() => mistakeStops(reviews, mineOnly ? side : null), [reviews, mineOnly, side]);
  const [retry, setRetry] = useState<RetryState | null>(null);

  // ------------------------------------------------------------ position

  const node = currentNode(tree);
  /** The move of the game that the text on the screen is about. Null at the start and in a variation. */
  const about = subject(walk);
  const move = about ? (reviews[about.ply] ?? null) : null;
  const root = useMemo(() => searchRoot(tree, tree.current), [tree]);
  const rootKey = root.moves.join(' ');
  const status = useMemo(
    () => positionStatus(root.rootFen, rootKey ? rootKey.split(' ') : []),
    [root.rootFen, rootKey],
  );
  const nodeKey = `${root.rootFen}|${rootKey}`;
  const deep = deepKeys.includes(nodeKey);
  const graphScore = exploring ? null : (scores[node.id] ?? null);
  const hidden = retry !== null && !retry.revealed;
  // The game's own positions already have a score, so the engine is free for the game analysis.
  const wantsLive = focused && !hidden && (tab === 'engine' || exploring || !graphScore);
  const live = useLiveAnalysis(
    state,
    epoch,
    wantsLive ? root.rootFen : null,
    root.moves,
    deep ? ANALYSIS.deepMs : ANALYSIS.initialMs,
  );
  const liveScore = live.analysis?.lines[0]?.score ?? null;
  const score = hidden
    ? null
    : (status.score ?? (tab === 'engine' || exploring ? (liveScore ?? graphScore) : (graphScore ?? liveScore)));

  const navigate = (w: Walk | null) => {
    if (!w) return;
    setAwaitingReply(null);
    setVersus(false);
    setWalk(w);
  };
  const go = (id: number) => navigate(showPosition(walk, id));
  const sound = (san: string) => playSound(san.includes('x') ? 'capture' : 'move', settings.sound);

  const onMove = (uci: string) => {
    // A retry is an exercise on the side: its move is not an exploration of the game.
    const t = retry ? play(tree, uci) : null;
    const w = retry ? t && { ...walk, review: { ...review, tree: t } } : tryMove(walk, uci);
    if (!w) return;
    const moved = currentNode(w.review.tree).move!;
    setVersus(false);
    setWalk(w);
    sound(moved.san);
    if (retry && !retry.tried && node.id === retry.ply) setRetry({ ...retry, tried: moved.uci });
    else setAwaitingReply(autoReply && !retry ? w.review.tree.current : null);
    if (w.exploring && !retry && finished && tab === 'overview') setTab('review');
  };

  const reply =
    awaitingReply === tree.current && live.analysis?.complete ? (live.analysis.lines[0]?.moves[0]?.uci ?? null) : null;
  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(() => {
      setAwaitingReply(null);
      setWalk((w) => (w.review.tree.current === awaitingReply ? (tryMove(w, reply) ?? w) : w));
      playSound('move', settings.sound);
    }, 250);
    return () => clearTimeout(timer);
  }, [reply, awaitingReply, settings.sound]);

  /** Leaves the game for a line, shown after its first `plies` moves; Forward then follows it. */
  const follow = (from: number, ucis: string[], plies: number, reason: ExploreReason) => {
    const w = explore(walk, from, ucis.slice(0, 12), plies, reason);
    if (!w) return;
    navigate(w);
    sound(currentNode(w.review.tree).move!.san);
  };
  const uciLine = (x: Candidate) => x.line.map((m) => m.uci);

  /** Mistakes open on the position in which they were played, with both moves drawn. */
  const openMistake = (ply: number) => {
    setRetry(null);
    navigate(showBefore(walk, ply));
  };
  const startRetry = (ply: number) => {
    setRetry({ ply, tried: null, revealed: false });
    navigate(showBefore(walk, ply));
  };

  // ------------------------------------------------------------ comparisons

  const retryReview = retry ? (reviews[retry.ply] ?? null) : null;
  const retryRequest = useMemo(() => {
    if (!retry?.tried || !retryReview?.best) return null;
    return {
      ...searchRoot(tree, retry.ply),
      attempt: retry.tried === retryReview.best ? null : retry.tried,
      solution: retryReview.best,
    };
  }, [retry, retryReview, tree]);
  const retryCompare = useComparison(state, epoch, retryRequest, false);

  const line = useMemo(() => currentLine(walk), [walk]);
  /** First move of the variation, to compare with the move of the game. */
  const ideaUci = line.length ? tree.nodes[line[0]!]!.move!.uci : null;
  const branch = exploring?.from ?? null;
  const gameMove = branch !== null ? (moves[branch] ?? null) : null;
  // The recommended move and the game's own move are compared already.
  const canCompare =
    !!ideaUci && !!gameMove && ideaUci !== gameMove && branch !== null && ideaUci !== reviews[branch]?.best;
  const versusRequest = useMemo(
    () =>
      versus && ideaUci && gameMove && branch !== null
        ? { ...searchRoot(tree, branch), attempt: ideaUci, solution: gameMove }
        : null,
    [versus, ideaUci, gameMove, tree, branch],
  );
  const versusCompare = useComparison(state, epoch, versusRequest, false);

  // ------------------------------------------------------------ drawing

  const arrow = (uci: string, color: string) => {
    const m = parseUci(uci);
    return { from: m.from as Square, to: m.to as Square, color };
  };
  const bestSan = (ply: number): string | null => {
    const best = reviews[ply]?.best;
    if (!best) return null;
    const t = play(goTo(tree, ply), best);
    return t ? currentNode(t).move!.san : null;
  };
  const arrows = (() => {
    if (!arrowsOn || hidden) return [];
    if (retry) {
      const best = reviews[retry.ply]?.best;
      return best && tree.current === retry.ply ? [arrow(best, GREEN)] : [];
    }
    if (tab === 'review' && about?.board === 'before' && move) {
      const out = move.best && move.best !== moves[move.ply] ? [arrow(move.best, GREEN)] : [];
      return isError(move.class) ? [...out, arrow(moves[move.ply]!, RED)] : out;
    }
    if (tab !== 'engine' && !exploring) return [];
    return (live.analysis?.lines ?? [])
      .map((l, i) => arrow(l.moves[0]!.uci, `rgba(40, 110, 190, ${[0.85, 0.45, 0.25][i] ?? 0.2})`))
      .reverse();
  })();

  const sanOf = (ply: number) => numberedSan(tree.nodes[ply]!.fen, tree.nodes[ply + 1]!.move!.san);
  const engineNote = !wantsLive
    ? ''
    : live.error
      ? 'Engine unavailable'
      : live.analysis?.lines.length
        ? `${live.analysis.complete ? '' : 'Thinking · '}depth ${live.analysis.depth}`
        : 'Thinking…';
  const ending = status.end === 'checkmate' ? 'Checkmate' : status.end === 'stalemate' ? 'Stalemate' : null;
  /** What the board shows: the move, then who played it and whether it is on the board yet. */
  const context = ((): { title: string; detail: string; color?: string } => {
    if (retry) return { title: retry.tried ? 'Your attempt' : 'Your turn', detail: `Instead of ${sanOf(retry.ply)}` };
    if (exploring) {
      const last = node.id === exploring.from ? null : node.move;
      return {
        title: last ? `Variation: ${numberedSan(tree.nodes[node.parent!]!.fen, last.san)}` : 'Start of the variation',
        detail: ending ?? (engineNote || 'Not part of the game'),
      };
    }
    if (!about) return { title: 'Starting position', detail: engineNote || 'Before the first move' };
    const mover = tree.nodes[about.ply]!.fen.split(' ')[1] === 'w' ? 'w' : 'b';
    return {
      title: `${sanOf(about.ply)}${move ? `${CLASS_GLYPH[move.class]} ${CLASS_LABEL[move.class]}` : ''}`,
      detail: [
        playerLabel(item, mover),
        about.board === 'before' ? 'before this move' : 'after this move',
        about.board === 'after' && ending,
      ]
        .filter(Boolean)
        .join(' · '),
      color: move ? classColor(c, move.class) : undefined,
    };
  })();

  // With "Only stop at my mistakes" the toolbar skips the other moves. Not before the
  // analysis is complete: a mistake not found yet would be skipped without a word.
  const skipping = tab === 'review' && mineOnly && !!side && !!analysis?.complete && stops.length > 0;
  const next = skipping ? forwardToStop(stops, walk) : stepForward(walk);
  const previous = skipping ? backToStop(stops, walk) : stepBack(walk);
  const progress = analysis ? analysisProgress(analysis, moves, first) : 0;
  const comparison = analysis && move ? storedComparison(analysis, review, move.ply) : null;
  const around = aroundStops(stops, walk);
  const stopIndex = move ? stops.findIndex((m) => m.ply === move.ply) : -1;

  // ------------------------------------------------------------ menu

  const closeMenuThen = (fn: () => void) => () => {
    setMenu(false);
    setTimeout(fn, 350); // iOS cannot present a second sheet while this one closes
  };
  const exportPgn = async () => {
    const r = await games.repo.record(item.id);
    if (r) await sharePgn(await games.exportPgn(r), `tacticlab-game-${item.id}`);
  };
  const remove = () =>
    Alert.alert(
      'Delete this game?',
      item.rated
        ? 'The game and its analysis will be deleted. Your gameplay rating does not change.'
        : 'The game and its analysis will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void games
              .remove(item.id)
              .then(bumpData)
              .then(() => router.back()),
        },
      ],
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {focused && <EngineSlot cache={analysisCache} onSession={onSession} />}
      <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={finished ? 'Close review' : 'Back to the game'}
          testID="close-review"
        >
          <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T variant="bodyStrong">{finished ? 'Game review' : 'Explore'}</T>
          <T variant="caption" muted numberOfLines={1}>
            {finished ? gameTitle(item) : 'Your game stays as it is'}
          </T>
        </View>
        <Pressable
          onPress={() => setMenu(true)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="More"
          testID="review-menu"
          style={{ width: 24, alignItems: 'flex-end' }}
        >
          <Text style={{ fontSize: 22, color: c.text }}>⋯</Text>
        </Pressable>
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
                movable={status.legalMoves > 0 && !retry?.tried ? status.turn : null}
                onMove={onMove}
                lastMove={node.move}
                arrows={arrows}
                marker={
                  about?.board === 'after' && move && node.move && isError(move.class) && !retry
                    ? { square: node.move.to, kind: 'bad' }
                    : null
                }
                showCoordinates={settings.showCoordinates}
                animate={settings.animations}
                onInteract={(k) => {
                  if (k === 'select') haptic('select', settings.haptics);
                }}
              />
            </View>

            <View style={styles.statusRow}>
              <View>
                <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }} testID="eval">
                  {score ? formatScore(score, view.color) : '…'}
                </T>
                <T variant="caption" muted style={{ fontSize: 11 }} testID="eval-view">
                  {view.label}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T
                  variant="caption"
                  color={context.color}
                  numberOfLines={1}
                  style={{ fontWeight: '600' }}
                  testID="review-note"
                >
                  {context.title}
                </T>
                <T variant="caption" muted numberOfLines={1} testID="review-context">
                  {context.detail}
                </T>
              </View>
              <T variant="caption" muted>
                {status.end ? '' : `${colorName(status.turn)} to move`}
              </T>
            </View>
          </>
        }
      >
        {exploring && !retry && (
          <View style={[styles.banner, { backgroundColor: c.accentSoft }]} testID="variation-banner">
            <T variant="caption" color={c.accent} style={{ flex: 1 }}>
              {EXPLORE_TITLE[exploring.reason]}
            </T>
            <Button
              title="Return to game"
              compact
              onPress={() => navigate(returnToGame(walk))}
              testID="return-to-game"
            />
          </View>
        )}
        {(job.running || job.error) && (
          <View style={[styles.banner, { paddingVertical: 2 }]}>
            {job.error ? (
              <T variant="caption" color={c.danger} style={{ flex: 1 }}>
                {job.error}
              </T>
            ) : (
              <View style={{ flex: 1 }}>
                <ProgressBar value={progress} />
              </View>
            )}
            <T variant="caption" muted testID="analysis-progress">
              {job.running ? `Analyzing ${Math.round(progress * 100)}%` : ''}
            </T>
            <Pressable
              onPress={job.running ? job.stop : job.start}
              hitSlop={10}
              accessibilityRole="button"
              testID="toggle-analysis"
            >
              <T variant="caption" color={c.accent}>
                {job.running ? 'Pause' : 'Try again'}
              </T>
            </Pressable>
          </View>
        )}

        {!retry && finished && (
          <View style={{ paddingHorizontal: space.lg }}>
            <Segmented<Tab>
              options={[
                { value: 'overview', label: 'Overview' },
                { value: 'review', label: 'Review' },
                { value: 'moves', label: 'Moves' },
                { value: 'engine', label: 'Engine' },
              ]}
              value={tab}
              onChange={setTab}
              testID="review-tabs"
            />
          </View>
        )}
        {!retry && !finished && (
          <View style={{ paddingHorizontal: space.lg }}>
            <Segmented<Tab>
              options={[
                { value: 'engine', label: 'Engine' },
                { value: 'moves', label: 'Moves' },
              ]}
              value={tab}
              onChange={setTab}
            />
          </View>
        )}

        <ScrollView
          key={retry ? 'retry' : tab}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.md }}
        >
          {retry ? (
            <RetryPanel
              retry={retry}
              view={view}
              side={retryReview?.mover ?? 'w'}
              comparison={retryCompare.comparison}
              error={retryCompare.error}
              playedUci={moves[retry.ply]!}
              bestSan={bestSan(retry.ply)}
              onAgain={() => startRetry(retry.ply)}
              onReveal={() => {
                setRetry({ ...retry, revealed: true });
                if (!retry.tried) navigate(showBefore(walk, retry.ply));
              }}
              onShow={(x, plies) => {
                // Looking further means leaving the exercise; the tried line stays in the tree.
                setRetry(null);
                const w = explore(showBefore(walk, retry.ply), retry.ply, uciLine(x).slice(0, 12), plies, 'own');
                if (w) navigate(w);
              }}
              onDone={() => openMistake(retry.ply)}
              onEngineRetry={() => session?.retry()}
            />
          ) : (
            <>
              {tab === 'overview' && (
                <OverviewPanel
                  record={record}
                  view={view}
                  onReader={(s) => {
                    setSide(s);
                    setOrientation(s ?? 'w');
                    void games.repo.setImportedSide(item.id, s).then(bumpData);
                  }}
                  scores={scores}
                  marks={moments.map((m) => ({ node: m.ply + 1, color: classColor(c, m.class) }))}
                  current={exploring ? null : node.id}
                  summary={summary}
                  complete={analysis?.complete ?? false}
                  running={job.running}
                  hasAnalysis={analysis !== null}
                  moments={moments}
                  sanOf={sanOf}
                  onSelect={go}
                  onStart={job.start}
                  onMoment={(m) => {
                    setTab('review');
                    openMistake(m.ply);
                  }}
                />
              )}
              {tab === 'review' && exploring && (
                <View style={{ gap: space.md }}>
                  <VariationPanel
                    tree={tree}
                    from={exploring.from}
                    line={line}
                    best={live.analysis?.lines[0]?.moves[0] ?? null}
                    thinking={!live.analysis?.complete}
                    ended={status.terminal}
                    onGoTo={(id) => navigate({ ...walk, review: { ...review, tree: goTo(tree, id) } })}
                    onPlayBest={() => {
                      const best = live.analysis?.lines[0]?.moves[0]?.uci;
                      if (best) follow(tree.current, [best], 1, 'own');
                    }}
                  />
                  {canCompare &&
                    (versus ? (
                      <VersusGame comparison={versusCompare.comparison} view={view} running={versusCompare.running} />
                    ) : (
                      <Button
                        title="Compare with the game move"
                        variant="secondary"
                        compact
                        onPress={() => setVersus(true)}
                        testID="compare-game"
                      />
                    ))}
                </View>
              )}
              {tab === 'review' && !exploring && (
                <View style={{ gap: space.sm }}>
                  {stops.length > 0 && (
                    <MistakeNav
                      position={stopIndex < 0 ? null : stopIndex + 1}
                      total={stops.length}
                      onPrevious={around.previous && (() => openMistake(around.previous!.ply))}
                      onNext={around.next && (() => openMistake(around.next!.ply))}
                    />
                  )}
                  {move ? (
                    <MovePanel
                      key={move.ply}
                      review={move}
                      view={view}
                      comparison={comparison}
                      fenBefore={tree.nodes[move.ply]!.fen}
                      san={tree.nodes[move.ply + 1]!.move!.san}
                      bestSan={bestSan(move.ply)}
                      own={side === move.mover}
                      onBetter={() => {
                        const better = comparison && (comparison.best ?? comparison.solution);
                        follow(move.ply, better ? uciLine(better) : [move.best!], 1, 'better');
                      }}
                      onWhy={() => {
                        const played = comparison?.attempt;
                        follow(move.ply, played ? uciLine(played) : [moves[move.ply]!], 2, 'refutation');
                      }}
                      onRetry={() => startRetry(move.ply)}
                    />
                  ) : analysis || job.running ? (
                    <T muted>
                      {about
                        ? 'This move has not been analyzed yet.'
                        : skipping
                          ? 'Forward goes to your first mistake.'
                          : `Step through the game with Forward${stops.length ? ', or go to the next mistake' : ''}.`}
                    </T>
                  ) : (
                    <Button title="Analyze game" onPress={job.start} />
                  )}
                  {analysis?.complete && stops.length === 0 && (
                    <T muted>{mineOnly ? 'You made no mistakes.' : 'No mistakes by either side.'}</T>
                  )}
                  {side && analysis && (
                    <SwitchRow
                      title="Only stop at my mistakes"
                      subtitle={
                        skipping
                          ? 'Forward and Back skip all other moves'
                          : mineOnly && !analysis.complete
                            ? 'Skips the other moves when the analysis is done'
                            : 'Forward and Back go move by move'
                      }
                      value={mineOnly}
                      onChange={setMineOnly}
                    />
                  )}
                </View>
              )}
              {tab === 'moves' && (
                <GameMovesPanel
                  review={review}
                  reviews={reviews}
                  selected={about ? about.ply + 1 : null}
                  onGoTo={go}
                  onOpenLine={(from, nodes) => {
                    if (finished) setTab('review');
                    navigate(openLine(walk, nodes[0]!, from));
                  }}
                />
              )}
              {tab === 'engine' && (
                <EnginePanel
                  analysis={live.analysis}
                  view={view}
                  error={live.error}
                  onPlayLine={(ucis) => follow(tree.current, ucis, 1, 'own')}
                  onDeeper={() => setDeepKeys((k) => [...k, nodeKey])}
                  canDeepen={!deep}
                  arrows={arrowsOn}
                  onArrows={setArrowsOn}
                  autoReply={autoReply}
                  onAutoReply={setAutoReply}
                  onRetry={() => session?.retry()}
                  engineLabel={
                    session?.info ? `${session.info.version} at full strength, on this device.` : 'Starting the engine…'
                  }
                />
              )}
            </>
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
        <IconButton
          label="Start"
          glyph="⇤"
          onPress={() => navigate(jumpToStart(walk))}
          disabled={retry !== null || !previous}
          testID="to-start"
        />
        <IconButton
          label="Back"
          glyph="◀"
          onPress={() => navigate(previous)}
          disabled={retry !== null || !previous}
          testID="step-back"
        />
        <IconButton
          label="Forward"
          glyph="▶"
          onPress={() => navigate(next)}
          disabled={retry !== null || !next}
          testID="step-forward"
        />
        <IconButton
          label="End"
          glyph="⇥"
          onPress={() => navigate(jumpToEnd(walk))}
          disabled={retry !== null || !next}
          testID="to-end"
        />
        <IconButton label="Flip" glyph="⇅" onPress={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} />
      </View>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <Row
          title="Export as PGN"
          subtitle="Share the game with other chess apps"
          onPress={closeMenuThen(() => void exportPgn())}
          testID="export-pgn"
        />
        {finished && (
          <>
            <Divider />
            <Row
              title="Delete game"
              onPress={closeMenuThen(remove)}
              right={<T color={c.danger}>Delete</T>}
              testID="delete-game"
            />
          </>
        )}
      </Sheet>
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.md,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: space.xs,
    paddingHorizontal: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
