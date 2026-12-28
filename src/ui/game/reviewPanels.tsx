import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Candidate, Comparison } from '../../domain/analysis/compare';
import { explain } from '../../domain/analysis/explain';
import type { MoveTree } from '../../domain/analysis/moveTree';
import { numberedLine, type LineMove } from '../../domain/analysis/position';
import { alreadyWorse, standing, type EvalView } from '../../domain/analysis/perspective';
import { colorName, formatScore, opposite, winChance, type WhiteScore } from '../../domain/analysis/score';
import { CLASS_GLYPH, CLASS_LABEL, isError, type MoveClass } from '../../domain/game/classify';
import { REASON_TEXT } from '../../domain/game/game';
import { signed } from '../../domain/game/gameRating';
import type { GameListItem } from '../../domain/game/gameStats';
import type { GameSummary, MoveReview, ReviewTree } from '../../domain/game/review';
import { exploredLines, type ExploreReason } from '../../domain/game/walkthrough';
import type { GameRecord } from '../../data/gameRepo';
import type { Color } from '../../domain/puzzle';
import { useColors } from '../../state/AppContext';
import { EngineError, ExplanationRow, ScoreChip } from '../analysis/panels';
import { Button, Card, Divider, Row, Segmented, T } from '../components';
import { space, type, type Palette } from '../theme';
import { EvalGraph, type GraphMark } from './EvalGraph';
import { gameSubtitle, gameTitle, outcomeColors, resultText } from './format';
import { outcomeOf } from '../../domain/game/gameStats';

export const classColor = (c: Palette, k: MoveClass): string =>
  k === 'blunder' || k === 'missedMate' || k === 'missedWin'
    ? c.danger
    : k === 'mistake' || k === 'inaccuracy'
      ? c.warning
      : c.success;

/** "14... Nxe4" from the position before the move. */
export function numberedSan(fenBefore: string, san: string): string {
  const p = fenBefore.split(' ');
  return `${p[5]}${p[1] === 'w' ? '.' : '...'} ${san}`;
}

// ------------------------------------------------------------ overview

const ROWS: MoveClass[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'missedWin', 'missedMate'];

export function OverviewPanel({
  record,
  view,
  scores,
  marks,
  current,
  summary,
  complete,
  running,
  hasAnalysis,
  moments,
  sanOf,
  onSelect,
  onStart,
  onMoment,
  onReader,
}: {
  record: GameRecord;
  view: EvalView;
  scores: (WhiteScore | null)[];
  marks: GraphMark[];
  current: number | null;
  summary: GameSummary | null;
  complete: boolean;
  running: boolean;
  hasAnalysis: boolean;
  moments: MoveReview[];
  sanOf: (ply: number) => string;
  onSelect: (node: number) => void;
  onStart: () => void;
  onMoment: (m: MoveReview) => void;
  /** Imported games only: changes the side the game is reviewed from. */
  onReader: (side: Color | null) => void;
}) {
  const c = useColors();
  const g = record.item;
  const tone = outcomeColors(c, outcomeOf(g));
  const names = sideNames(g);
  return (
    <View style={{ gap: space.md }}>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
          <T variant="heading" color={outcomeOf(g) ? tone.fg : undefined} testID="review-result">
            {resultText(g)}
          </T>
          <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {gameTitle(g)}
          </T>
          {g.ratingChange !== null && (
            <T variant="bodyStrong" color={g.ratingChange >= 0 ? c.success : c.danger} style={type.tabular}>
              {signed(g.ratingChange)}
            </T>
          )}
        </View>
        <T variant="caption" muted>
          {gameSubtitle(g)}
          {record.reason ? ` · ${REASON_TEXT[record.reason]}` : ''}
        </T>
        {g.opening && (
          <T variant="caption" style={{ marginTop: 2 }} testID="review-opening">
            {g.opening.eco} {g.opening.name}
          </T>
        )}
      </View>

      {g.source === 'import' && (
        <View style={{ gap: space.xs }}>
          <T variant="caption" muted>
            Review this game as
          </T>
          <Segmented<Color | 'none'>
            options={[
              { value: 'w', label: 'White' },
              { value: 'b', label: 'Black' },
              { value: 'none', label: 'No side' },
            ]}
            value={g.playerColor ?? 'none'}
            onChange={(v) => onReader(v === 'none' ? null : v)}
            testID="review-side"
          />
        </View>
      )}

      {hasAnalysis || running ? (
        <View>
          <EvalGraph scores={scores} view={view.color} marks={marks} current={current} onSelect={onSelect} />
          <T variant="caption" muted style={{ fontSize: 11, marginTop: 4 }}>
            {view.color === view.reader
              ? 'Above the line you are better, below your opponent is.'
              : 'Above the line White is better, below Black is.'}{' '}
            A blue edge marks a forced mate. Tap or drag to jump to a position.
          </T>
        </View>
      ) : (
        <Card>
          <T>See the evaluation graph, your accuracy and the moments that decided the game.</T>
          <Button title="Analyze game" onPress={onStart} style={{ marginTop: space.md }} testID="start-analysis" />
        </Card>
      )}
      {hasAnalysis && !complete && !running && (
        <Button title="Continue analysis" variant="secondary" compact onPress={onStart} testID="continue-analysis" />
      )}

      {summary && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T variant="caption" muted style={{ flex: 1 }}>
              {complete ? 'Estimated accuracy' : 'Not final yet'}
            </T>
            {(['w', 'b'] as const).map((s) => (
              <View key={s} style={{ width: 84, alignItems: 'flex-end' }}>
                <T variant="caption" muted numberOfLines={1}>
                  {names[s]}
                </T>
                <T variant="heading" style={type.tabular} testID={`accuracy-${s}`}>
                  {complete && summary[s].accuracy !== null ? `${Math.round(summary[s].accuracy!)}%` : '–'}
                </T>
              </View>
            ))}
          </View>
          <View style={{ marginTop: space.sm }}>
            {ROWS.filter((k) => summary.w.counts[k] + summary.b.counts[k] > 0).map((k) => (
              <View key={k} style={{ flexDirection: 'row', paddingVertical: 3 }}>
                <T variant="caption" color={classColor(c, k)} style={{ flex: 1 }}>
                  {CLASS_LABEL[k]}
                </T>
                {(['w', 'b'] as const).map((s) => (
                  <T key={s} variant="caption" style={[type.tabular, { width: 84, textAlign: 'right' }]}>
                    {summary[s].counts[k]}
                  </T>
                ))}
              </View>
            ))}
          </View>
        </Card>
      )}

      {moments.length > 0 && (
        <View>
          <T variant="overline" muted>
            Moments that decided the game
          </T>
          {moments.map((m, i) => (
            <View key={m.ply}>
              {i > 0 && <Divider />}
              <Row
                title={`${sanOf(m.ply)}${CLASS_GLYPH[m.class]}`}
                subtitle={`${names[m.mover]} · ${CLASS_LABEL[m.class]}${m.preliminary ? ', still being checked' : ''}`}
                onPress={() => onMoment(m)}
                testID={`moment-${i}`}
                right={
                  <T variant="caption" muted style={type.tabular}>
                    {formatScore(m.before, view.color)} → {formatScore(m.after, view.color)}
                  </T>
                }
              />
            </View>
          ))}
        </View>
      )}
      {complete && moments.length === 0 && <T muted>No mistakes or blunders by either side.</T>}
      {hasAnalysis && (
        <T variant="caption" muted style={{ fontSize: 11 }}>
          Accuracy compares the moves of each side with the best moves of the engine: 100% means nothing was lost. It
          and the move labels are estimates from a short engine search on this device. Other sites use other methods and
          will show different numbers.
        </T>
      )}
    </View>
  );
}

export function sideNames(g: GameListItem): Record<Color, string> {
  if (g.source === 'import') return { w: g.white ?? 'White', b: g.black ?? 'Black' };
  return g.playerColor === 'w' ? { w: 'You', b: 'Computer' } : { w: 'Computer', b: 'You' };
}

/** Who played a move, for the line under the board: "Black (you)", or "White (Morphy)" in an imported game. */
export function playerLabel(g: GameListItem, side: Color): string {
  if (g.playerColor === side) return `${colorName(side)} (you)`;
  const name = sideNames(g)[side];
  if (g.source === 'import') return name === colorName(side) ? name : `${colorName(side)} (${name})`;
  return `${colorName(side)} (${name.toLowerCase()})`;
}

// ------------------------------------------------------------ walkthrough

/** Previous and next significant mistake from wherever the user is in the game. */
export function MistakeNav({
  position,
  total,
  onPrevious,
  onNext,
}: {
  /** 1-based when the move under review is one of the mistakes, otherwise null. */
  position: number | null;
  total: number;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Button
        title="‹ Previous"
        accessibilityLabel="Previous mistake"
        variant="secondary"
        compact
        onPress={() => onPrevious?.()}
        disabled={!onPrevious}
        testID="previous-mistake"
      />
      <T variant="caption" muted center style={{ flex: 1 }} testID="mistake-position">
        {position ? `Mistake ${position} of ${total}` : total === 1 ? '1 mistake' : `${total} mistakes`}
      </T>
      <Button
        title="Next ›"
        accessibilityLabel="Next mistake"
        variant="secondary"
        compact
        onPress={() => onNext?.()}
        disabled={!onNext}
        testID="next-mistake"
      />
    </View>
  );
}

const afterText = (s: WhiteScore, view: EvalView): string => {
  const text = standing(s, view.reader);
  return text === 'about equal' ? 'After it, the game is about equal.' : `After it, ${text}.`;
};

/** The move named under the board: what it changed, why, and two ways to look further. */
export function MovePanel({
  review: m,
  view,
  comparison: f,
  fenBefore,
  san,
  bestSan,
  own,
  onBetter,
  onWhy,
  onRetry,
}: {
  review: MoveReview;
  view: EvalView;
  comparison: Comparison | null;
  fenBefore: string;
  san: string;
  bestSan: string | null;
  /** The user played it, so the text says "you". */
  own: boolean;
  onBetter: () => void;
  onWhy: () => void;
  onRetry: () => void;
}) {
  const [details, setDetails] = useState(false);
  const error = isError(m.class);
  /** Move quality and position are separate: a sound move can leave a bad position. */
  const sound = error ? null : alreadyWorse(m.before, m.after, m.mover, view.reader);
  const better = f ? (f.best ?? f.solution) : null;
  const betterSan = better?.move.san ?? bestSan;
  const reasons = error && f ? explain(f, { context: 'game', voice: own ? 'you' : 'they', view: view.color }) : [];
  const shown = details ? reasons : reasons.slice(0, 1).map((e) => ({ ...e, evidence: null }));
  const lines = f ? [better, f.attempt].filter((x): x is Candidate => !!x) : [];
  return (
    <View style={{ gap: space.sm }}>
      <T variant="caption" muted style={type.tabular} testID="mistake-change">
        Score {formatScore(m.before, view.color)} → {formatScore(m.after, view.color)}. {afterText(m.after, view)}
        {m.preliminary ? ' Still being checked.' : ''}
      </T>
      {sound && <T testID="already-worse">{`${CLASS_LABEL[m.class]}. ${sound}`}</T>}
      {shown.map((e) => (
        <ExplanationRow key={e.kind} e={e} />
      ))}
      {error && betterSan && betterSan !== san && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }} testID="better-move">
          <T style={{ flex: 1 }}>
            Better was <T variant="bodyStrong">{betterSan}</T>
          </T>
          <ScoreChip score={better?.score ?? m.before} view={view} />
        </View>
      )}
      {error ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {betterSan && betterSan !== san && (
            <Button
              title="Explore better move"
              compact
              onPress={onBetter}
              style={{ flexGrow: 1 }}
              testID="show-better"
            />
          )}
          <Button
            title={own ? 'See why my move fails' : 'See why it fails'}
            compact
            onPress={onWhy}
            style={{ flexGrow: 1 }}
            testID="show-answer"
          />
        </View>
      ) : (
        betterSan &&
        betterSan !== san &&
        m.class !== 'best' && (
          <Button
            title={`Explore the engine's choice, ${betterSan}`}
            variant="secondary"
            compact
            onPress={onBetter}
            testID="show-better"
          />
        )
      )}
      {details &&
        lines.map((x) => (
          <View key={x.move.uci} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <ScoreChip score={x.score} view={view} />
            <T variant="caption" style={{ flex: 1 }}>
              {numberedLine(
                fenBefore,
                x.line.slice(0, 8).map((k) => k.san),
              )}
            </T>
          </View>
        ))}
      {error && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <TextAction title="Retry this position" onPress={onRetry} disabled={!m.best} testID="retry-mistake" />
          {lines.length > 0 && (
            <TextAction
              title={details ? 'Hide details' : 'Show details and lines'}
              onPress={() => setDetails(!details)}
              testID="toggle-details"
            />
          )}
        </View>
      )}
    </View>
  );
}

function TextAction({
  title,
  onPress,
  disabled,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      testID={testID}
      hitSlop={8}
      style={({ pressed }) => ({ paddingVertical: space.sm, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 })}
    >
      <T variant="caption" color={c.accent}>
        {title}
      </T>
    </Pressable>
  );
}

// ------------------------------------------------------------ variation

export const EXPLORE_TITLE: Record<ExploreReason, string> = {
  better: 'Exploring: the better move',
  refutation: 'Exploring: why the move fails',
  own: 'Exploring your variation',
};

/** The line being explored: replaces the text about the game move until the user returns. */
export function VariationPanel({
  tree,
  from,
  line,
  best,
  thinking,
  ended,
  onGoTo,
  onPlayBest,
}: {
  tree: MoveTree;
  from: number;
  line: number[];
  /** The engine's first choice in the position on the board. */
  best: LineMove | null;
  thinking: boolean;
  ended: boolean;
  onGoTo: (id: number) => void;
  onPlayBest: () => void;
}) {
  const c = useColors();
  const turn = colorName(tree.nodes[tree.current]!.fen.split(' ')[1] === 'w' ? 'w' : 'b');
  return (
    <View style={{ gap: space.sm }} testID="variation-panel">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2 }}>
        {line.map((id, i) => {
          const n = tree.nodes[id]!;
          const parent = tree.nodes[n.parent ?? from]!;
          const white = parent.fen.split(' ')[1] === 'w';
          return (
            <MoveChip
              key={id}
              text={i === 0 || white ? numberedSan(parent.fen, n.move!.san) : n.move!.san}
              selected={id === tree.current}
              onPress={() => onGoTo(id)}
              color={c.text}
            />
          );
        })}
      </View>
      {!ended && (
        <Button
          title={best ? `Play ${turn}'s best move, ${best.san}` : `Finding ${turn}'s best move…`}
          variant="secondary"
          compact
          onPress={onPlayBest}
          disabled={!best || thinking}
          testID="play-best"
        />
      )}
    </View>
  );
}

function MoveChip({
  text,
  selected,
  onPress,
  color,
  label,
}: {
  text: string;
  selected: boolean;
  onPress: () => void;
  color: string;
  label?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Go to ${text}${label ? `, ${label}` : ''}`}
      accessibilityState={{ selected }}
      style={{
        paddingHorizontal: 5,
        paddingVertical: 6,
        borderRadius: 6,
        backgroundColor: selected ? c.accentSoft : 'transparent',
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '600', color }}>{text}</Text>
    </Pressable>
  );
}

// ------------------------------------------------------------ moves

/** The game's moves only. Explored lines are listed separately, and only on request. */
export function GameMovesPanel({
  review,
  reviews,
  selected,
  onGoTo,
  onOpenLine,
}: {
  review: ReviewTree;
  reviews: (MoveReview | null)[];
  /** Node of the move under review, or null in a variation. */
  selected: number | null;
  onGoTo: (id: number) => void;
  onOpenLine: (from: number, nodes: number[]) => void;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const { tree, length } = review;
  const lines = useMemo(() => exploredLines(review), [review]);
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2 }} testID="game-moves">
        {tree.nodes.slice(1, length + 1).map((n, i) => {
          const before = tree.nodes[i]!.fen;
          const r = reviews[i];
          const mark = r && isError(r.class) ? r.class : null;
          const san = n.move!.san;
          return (
            <MoveChip
              key={n.id}
              text={`${i === 0 || before.split(' ')[1] === 'w' ? numberedSan(before, san) : san}${mark ? CLASS_GLYPH[mark] : ''}`}
              selected={n.id === selected}
              onPress={() => onGoTo(n.id)}
              color={mark ? classColor(c, mark) : c.text}
              label={mark ? CLASS_LABEL[mark] : undefined}
            />
          );
        })}
      </View>
      {lines.length > 0 && (
        <View>
          <TextAction
            title={`${open ? 'Hide' : 'Show'} ${lines.length} explored ${lines.length === 1 ? 'line' : 'lines'}`}
            onPress={() => setOpen(!open)}
            testID="toggle-explored"
          />
          {open &&
            lines.map((l, i) => (
              <View key={l.nodes.at(-1)}>
                {i > 0 && <Divider />}
                <Row
                  title={numberedLine(
                    tree.nodes[l.from]!.fen,
                    l.nodes.slice(0, 6).map((id) => tree.nodes[id]!.move!.san),
                  )}
                  onPress={() => onOpenLine(l.from, l.nodes)}
                  testID={`explored-${i}`}
                />
              </View>
            ))}
        </View>
      )}
    </View>
  );
}

// ------------------------------------------------------------ retry

export interface RetryState {
  ply: number;
  /** The move tried, or null while the player is thinking. */
  tried: string | null;
  revealed: boolean;
}

export function RetryPanel({
  retry,
  view,
  side,
  comparison: f,
  error,
  playedUci,
  bestSan,
  onAgain,
  onReveal,
  onShow,
  onDone,
  onEngineRetry,
}: {
  retry: RetryState;
  view: EvalView;
  side: Color;
  comparison: Comparison | null;
  error: string | null;
  /** The move of the game. */
  playedUci: string;
  bestSan: string | null;
  onAgain: () => void;
  onReveal: () => void;
  onShow: (line: Candidate, plies: number) => void;
  onDone: () => void;
  onEngineRetry: () => void;
}) {
  const c = useColors();
  const mine = f ? (f.attempt ?? f.solution) : null;
  const top = f?.before ?? null;
  const gap = mine && top ? winChance(top, side) - winChance(mine.score, side) : null;
  const good = gap !== null && gap < 5;
  return (
    <View style={{ gap: space.md }}>
      {!retry.tried ? (
        <View>
          <T variant="heading" testID="retry-prompt">
            Find a better move for {colorName(side)}
          </T>
          <T muted style={{ marginTop: 2 }}>
            Move a piece on the board. Nothing here changes the game or your rating.
          </T>
        </View>
      ) : error ? (
        <EngineError message={error} onRetry={onEngineRetry} />
      ) : !mine || f!.preliminary ? (
        <T muted>Checking your move…</T>
      ) : (
        <View>
          <T variant="heading" color={good ? c.success : gap! < 10 ? c.warning : c.danger} testID="retry-verdict">
            {mine.move.san}:{' '}
            {!f!.attempt
              ? 'the best move'
              : good
                ? 'as good as the best move'
                : gap! < 10
                  ? 'playable, but there is better'
                  : 'not good enough'}
          </T>
          <T variant="caption" muted style={{ marginTop: 2 }}>
            {retry.tried === playedUci ? 'This is the move from the game. ' : ''}
            Score {formatScore(mine.score, view.color)}: {standing(mine.score, view.reader)}
            {mine.reply ? `. ${colorName(opposite(side))}'s strongest answer is ${mine.reply.san}.` : '.'}
          </T>
          {mine.reply && (
            <Button
              title="Show the answer on the board"
              variant="secondary"
              compact
              onPress={() => onShow(mine, 2)}
              style={{ marginTop: space.sm }}
            />
          )}
        </View>
      )}
      {retry.revealed && bestSan && (
        <T testID="retry-best">
          The engine recommends <T variant="bodyStrong">{bestSan}</T>.
        </T>
      )}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {retry.tried && <Button title="Try again" compact style={{ flex: 1 }} onPress={onAgain} testID="retry-again" />}
        {!retry.revealed && (
          <Button
            title={retry.tried ? 'Best move' : 'Show best move'}
            variant="secondary"
            compact
            style={{ flex: 1 }}
            onPress={onReveal}
            testID="retry-reveal"
          />
        )}
        <Button title="Done" variant="secondary" compact style={{ flex: 1 }} onPress={onDone} testID="retry-done" />
      </View>
    </View>
  );
}

// ------------------------------------------------------------ variation against the game

/** The first move of the variation against the move played in the game, from one search at equal depth. */
export function VersusGame({
  comparison: f,
  view,
  running,
}: {
  comparison: Comparison | null;
  view: EvalView;
  running: boolean;
}) {
  const c = useColors();
  if (!f?.attempt) return <T muted>{running ? 'Comparing both moves…' : 'No comparison available.'}</T>;
  const diff = winChance(f.attempt.score, f.player) - winChance(f.solution.score, f.player);
  const text =
    diff >= 5 ? 'Better than the game move' : diff > -5 ? 'About as good as the game move' : 'Worse than the game move';
  return (
    <Card style={{ padding: space.md }} testID="versus-game">
      <T variant="bodyStrong" color={diff >= 5 ? c.success : diff > -5 ? c.text : c.danger}>
        {text}
      </T>
      {(
        [
          ['Your idea', f.attempt],
          ['In the game', f.solution],
        ] as const
      ).map(([label, x]) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm }}>
          <T variant="caption" muted style={{ width: 84 }}>
            {label}
          </T>
          <T variant="bodyStrong" style={{ flex: 1 }}>
            {x.move.san}
            {x.reply ? <T variant="caption" muted>{`  reply ${x.reply.san}`}</T> : null}
          </T>
          <ScoreChip score={x.score} view={view} />
        </View>
      ))}
      <T variant="caption" muted style={{ marginTop: space.xs }}>
        Depth {f.depth}
        {running || f.preliminary ? ', first estimate' : ''}
      </T>
    </Card>
  );
}
