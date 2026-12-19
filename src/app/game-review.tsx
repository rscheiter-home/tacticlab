import type { Square } from 'chess.js';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { GameRecord } from '../data/gameRepo';
import type { Candidate } from '../domain/analysis/compare';
import { back, currentNode, goTo, play, playMoves, ROOT, toEnd, type MoveTree } from '../domain/analysis/moveTree';
import { positionStatus } from '../domain/analysis/position';
import { colorName, formatScore } from '../domain/analysis/score';
import { CLASS_GLYPH, CLASS_LABEL, isError } from '../domain/game/classify';
import {
  branchPoint,
  criticalMoments,
  firstMover,
  graphScores,
  inVariation,
  mistakesOf,
  reviewMoves,
  reviewTree,
  searchRoot,
  stepForward,
  summarize,
  type GameAnalysis,
} from '../domain/game/review';
import { parseUci, type Color } from '../domain/puzzle';
import { ANALYSIS, ENGINE_ID } from '../engine/engineInfo';
import { analysisProgress, storedComparison } from '../engine/gameAnalysis';
import { useApp } from '../state/AppContext';
import { EngineSlot, type EngineSession } from '../ui/analysis/EngineSlot';
import { EvalBar } from '../ui/analysis/EvalBar';
import { EnginePanel, MovesPanel } from '../ui/analysis/panels';
import { useComparison, useLiveAnalysis } from '../ui/analysis/useAnalysis';
import { Board } from '../ui/board/Board';
import { Button, Divider, EmptyState, IconButton, Loading, ProgressBar, Row, Segmented, T } from '../ui/components';
import { Sheet } from '../ui/components/Sheet';
import { haptic, playSound } from '../ui/feedback';
import { gameTitle } from '../ui/game/format';
import {
  classColor,
  MistakePanel,
  numberedSan,
  OverviewPanel,
  RetryPanel,
  sideNames,
  VersusGame,
  type RetryState,
} from '../ui/game/reviewPanels';
import { sharePgn } from '../ui/game/shareFile';
import { useGameAnalysis } from '../ui/game/useGameAnalysis';
import { BOARD_THEMES, radius, space } from '../ui/theme';

/**
 * Review of a finished or imported game, and free exploration from an
 * unfinished assisted game. The game is the immutable main line of the tree;
 * the only thing this screen stores is engine results.
 */

type Tab = 'overview' | 'moves' | 'engine' | 'mistakes';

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

function Review({ record, stored, analyze }: Loaded & { analyze: boolean }) {
  const { games, settings, colors: c, analysisCache, bumpData } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const boardSize = Math.floor(Math.min(width - 32, height * 0.44, 560) / 8) * 8;
  const { item, moves } = record;
  const finished = item.finishedAt !== null;
  const side = item.playerColor;
  const first = useMemo(() => firstMover(record.initialFen), [record.initialFen]);
  const names = sideNames(item);

  const [session, setSession] = useState<EngineSession | null>(null);
  const onSession = useCallback((s: EngineSession | null) => setSession(s), []);
  const state = session?.state ?? null;
  const epoch = session?.epoch ?? 0;

  const [review, setReview] = useState(() => {
    const t = reviewTree(record.initialFen, moves);
    return finished ? { ...t, tree: goTo(t.tree, ROOT) } : t;
  });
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

  const [mistakeSide, setMistakeSide] = useState<Color>(side ?? 'w');
  const mistakes = useMemo(() => mistakesOf(reviews, mistakeSide), [reviews, mistakeSide]);
  /** Kept as the move rather than an index: the list grows while the analysis runs. */
  const [mistakePly, setMistakePly] = useState<number | null>(null);
  const found = mistakes.findIndex((m) => m.ply === mistakePly);
  const mistakeIndex = found < 0 ? 0 : found;
  const mistake = mistakes[mistakeIndex] ?? null;
  const [retry, setRetry] = useState<RetryState | null>(null);

  // ------------------------------------------------------------ position

  const node = currentNode(tree);
  const exploring = inVariation(review);
  const branch = branchPoint(review);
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

  const navigate = (t: MoveTree) => {
    setAwaitingReply(null);
    setVersus(false);
    setReview((r) => ({ ...r, tree: t }));
  };
  const go = (id: number) => navigate(goTo(tree, id));
  const sound = (san: string) => playSound(san.includes('x') ? 'capture' : 'move', settings.sound);

  const onMove = (uci: string) => {
    const t = play(tree, uci);
    if (!t) return;
    const moved = currentNode(t).move!;
    setVersus(false);
    setReview((r) => ({ ...r, tree: t }));
    sound(moved.san);
    if (retry && !retry.tried && node.id === retry.ply) setRetry({ ...retry, tried: moved.uci });
    else setAwaitingReply(autoReply && !retry ? t.current : null);
  };

  const reply =
    awaitingReply === tree.current && live.analysis?.complete ? (live.analysis.lines[0]?.moves[0]?.uci ?? null) : null;
  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(() => {
      setAwaitingReply(null);
      setReview((r) => (r.tree.current === awaitingReply ? { ...r, tree: play(r.tree, reply) ?? r.tree } : r));
      playSound('move', settings.sound);
    }, 250);
    return () => clearTimeout(timer);
  }, [reply, awaitingReply, settings.sound]);

  /** Adds a line to the tree and shows it after `plies` moves; Forward then follows the line. */
  const follow = (from: number, ucis: string[], plies: number) => {
    const full = playMoves(tree, from, ucis);
    const ids: number[] = [];
    for (let n = currentNode(full); n.id !== from; n = full.nodes[n.parent!]!) ids.unshift(n.id);
    const target = ids[plies - 1];
    if (target === undefined) return;
    navigate(goTo(full, target));
    sound(full.nodes[target]!.move!.san);
  };
  const showLine = (ply: number) => (x: Candidate, plies: number) =>
    follow(
      ply,
      x.line.slice(0, 12).map((m) => m.uci),
      plies,
    );

  const openMistake = (ply: number) => {
    setRetry(null);
    setMistakePly(ply);
    go(ply);
  };
  const openTab = (t: Tab) => {
    setTab(t);
    if (t === 'mistakes' && mistake && !exploring) openMistake(mistake.ply);
  };
  const startRetry = (ply: number) => {
    setRetry({ ply, tried: null, revealed: false });
    go(ply);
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

  /** First move of the variation, to compare with the move of the game. */
  const ideaUci = useMemo(() => {
    if (!exploring) return null;
    let n = tree.nodes[tree.current]!;
    while (n.parent !== branch) n = tree.nodes[n.parent!]!;
    return n.move!.uci;
  }, [exploring, tree, branch]);
  const gameMove = moves[branch] ?? null;
  const versusRequest = useMemo(
    () =>
      versus && ideaUci && gameMove ? { ...searchRoot(tree, branch), attempt: ideaUci, solution: gameMove } : null,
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
    if (tab === 'mistakes' && mistake && tree.current === mistake.ply) {
      const out = mistake.best && mistake.best !== moves[mistake.ply] ? [arrow(mistake.best, GREEN)] : [];
      return [...out, arrow(moves[mistake.ply]!, RED)];
    }
    if (tab !== 'engine' && !exploring) return [];
    return (live.analysis?.lines ?? [])
      .map((l, i) => arrow(l.moves[0]!.uci, `rgba(40, 110, 190, ${[0.85, 0.45, 0.25][i] ?? 0.2})`))
      .reverse();
  })();

  const played = !exploring && node.id > 0 ? (reviews[node.id - 1] ?? null) : null;
  const note = (() => {
    if (retry) return retry.tried ? 'Your attempt' : 'Your turn';
    if (status.end === 'checkmate') return 'Checkmate';
    if (status.end === 'stalemate') return 'Stalemate';
    if (played) {
      const best = isError(played.class) ? bestSan(played.ply) : null;
      return `${CLASS_LABEL[played.class]}${played.preliminary ? ' (preliminary)' : ''}${best ? `. Best was ${best}` : ''}`;
    }
    if (wantsLive && live.error) return 'Engine unavailable';
    if (wantsLive && live.analysis?.lines.length)
      return `${live.analysis.complete ? '' : 'Thinking · '}depth ${live.analysis.depth}`;
    return wantsLive ? 'Thinking…' : '';
  })();

  const next = stepForward(review);
  const progress = analysis ? analysisProgress(analysis, moves, first) : 0;
  const sanOf = (ply: number) => numberedSan(tree.nodes[ply]!.fen, tree.nodes[ply + 1]!.move!.san);
  const mistakeComparison = analysis && mistake ? storedComparison(analysis, review, mistake.ply) : null;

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

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        <EvalBar score={score} height={boardSize} orientation={orientation} animate={settings.animations} />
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
            played && node.move && isError(played.class) && !hidden ? { square: node.move.to, kind: 'bad' } : null
          }
          showCoordinates={settings.showCoordinates}
          animate={settings.animations}
          onInteract={(k) => {
            if (k === 'select') haptic('select', settings.haptics);
          }}
        />
      </View>

      <View style={styles.statusRow}>
        <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }} testID="eval">
          {score ? formatScore(score) : '…'}
        </T>
        <T
          variant="caption"
          muted={!played || retry !== null}
          color={played && !retry ? classColor(c, played.class) : undefined}
          numberOfLines={1}
          style={{ flex: 1 }}
          testID="review-note"
        >
          {played && node.move && !retry
            ? `${sanOf(node.id - 1)}${CLASS_GLYPH[played.class]} · ${note}`
            : node.move && !exploring && !retry
              ? `${sanOf(node.id - 1)} · ${note}`
              : note}
        </T>
        <T variant="caption" muted>
          {status.end ? '' : `${colorName(status.turn)} to move`}
        </T>
      </View>

      {exploring && !retry && (
        <View style={[styles.banner, { backgroundColor: c.accentSoft }]} testID="variation-banner">
          <T variant="caption" color={c.accent} style={{ flex: 1 }}>
            Exploring a variation
          </T>
          <Button title="Return to game" compact onPress={() => go(branch)} testID="return-to-game" />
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
              { value: 'mistakes', label: 'Mistakes' },
              { value: 'moves', label: 'Moves' },
              { value: 'engine', label: 'Engine' },
            ]}
            value={tab}
            onChange={openTab}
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
            side={retryReview?.mover ?? mistakeSide}
            comparison={retryCompare.comparison}
            error={retryCompare.error}
            playedUci={moves[retry.ply]!}
            bestSan={bestSan(retry.ply)}
            onAgain={() => startRetry(retry.ply)}
            onReveal={() => {
              setRetry({ ...retry, revealed: true });
              if (!retry.tried) go(retry.ply);
            }}
            onShow={(x, plies) => {
              // Looking further means leaving the exercise; the tried line stays in the tree.
              setRetry(null);
              showLine(retry.ply)(x, plies);
            }}
            onDone={() => openMistake(retry.ply)}
            onEngineRetry={() => session?.retry()}
          />
        ) : (
          <>
            {exploring && gameMove && ideaUci && (
              <View style={{ marginBottom: space.md }}>
                {versus ? (
                  <VersusGame comparison={versusCompare.comparison} running={versusCompare.running} />
                ) : (
                  <Button
                    title="Compare with the game move"
                    variant="secondary"
                    compact
                    onPress={() => setVersus(true)}
                    testID="compare-game"
                  />
                )}
              </View>
            )}
            {tab === 'overview' && (
              <OverviewPanel
                record={record}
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
                  setMistakeSide(m.mover);
                  setTab('mistakes');
                  openMistake(m.ply);
                }}
              />
            )}
            {tab === 'mistakes' && (
              <View style={{ gap: space.md }}>
                <Segmented<Color>
                  options={[
                    { value: 'w', label: names.w },
                    { value: 'b', label: names.b },
                  ]}
                  value={mistakeSide}
                  onChange={(s) => {
                    setMistakeSide(s);
                    const m = mistakesOf(reviews, s)[0];
                    if (m) openMistake(m.ply);
                  }}
                  testID="mistake-side"
                />
                {mistake ? (
                  <MistakePanel
                    review={mistake}
                    comparison={mistakeComparison}
                    fenBefore={tree.nodes[mistake.ply]!.fen}
                    san={tree.nodes[mistake.ply + 1]!.move!.san}
                    own={side === null || mistakeSide === side}
                    index={mistakeIndex}
                    total={mistakes.length}
                    onPrevious={() => openMistake(mistakes[mistakeIndex - 1]!.ply)}
                    onNext={() => openMistake(mistakes[mistakeIndex + 1]!.ply)}
                    onRetry={() => startRetry(mistake.ply)}
                    onShow={showLine(mistake.ply)}
                  />
                ) : analysis?.complete ? (
                  <T muted>No mistakes found for this side.</T>
                ) : job.running ? (
                  <T muted>No mistakes found so far. The analysis is still running.</T>
                ) : (
                  <Button title="Analyze game" onPress={job.start} />
                )}
              </View>
            )}
            {tab === 'moves' && (
              <MovesPanel
                tree={tree}
                onGoTo={go}
                decorate={(id) => {
                  if (id > length) return { suffix: '', color: c.textMuted, label: 'explored' };
                  const r = reviews[id - 1];
                  return r && isError(r.class)
                    ? { suffix: CLASS_GLYPH[r.class], color: classColor(c, r.class), label: CLASS_LABEL[r.class] }
                    : null;
                }}
              />
            )}
            {tab === 'engine' && (
              <EnginePanel
                analysis={live.analysis}
                error={live.error}
                onPlayLine={(ucis) => follow(tree.current, ucis.slice(0, 12), 1)}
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

      <View
        style={[
          styles.toolbar,
          { paddingBottom: insets.bottom + space.xs, borderTopColor: c.border, backgroundColor: c.surface },
        ]}
      >
        <IconButton
          label="Start"
          glyph="⇤"
          onPress={() => go(ROOT)}
          disabled={hidden || node.id === ROOT}
          testID="to-start"
        />
        <IconButton
          label="Back"
          glyph="◀"
          onPress={() => navigate(back(tree))}
          disabled={hidden || node.id === ROOT}
          testID="step-back"
        />
        <IconButton
          label="Forward"
          glyph="▶"
          onPress={() => next !== null && go(next)}
          disabled={hidden || next === null}
          testID="step-forward"
        />
        <IconButton
          label="End"
          glyph="⇥"
          onPress={() => (exploring ? navigate(toEnd(tree)) : go(length))}
          disabled={hidden || next === null}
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
