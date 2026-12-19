import { View } from 'react-native';

import type { Candidate, Comparison } from '../../domain/analysis/compare';
import { explain } from '../../domain/analysis/explain';
import { numberedLine } from '../../domain/analysis/position';
import { colorName, formatScore, opposite, winChance, type WhiteScore } from '../../domain/analysis/score';
import { CLASS_GLYPH, CLASS_LABEL, type MoveClass } from '../../domain/game/classify';
import { REASON_TEXT } from '../../domain/game/game';
import { signed } from '../../domain/game/gameRating';
import type { GameListItem } from '../../domain/game/gameStats';
import type { GameSummary, MoveReview } from '../../domain/game/review';
import type { GameRecord } from '../../data/gameRepo';
import type { Color } from '../../domain/puzzle';
import { useColors } from '../../state/AppContext';
import { EngineError, ExplanationRow, ScoreChip } from '../analysis/panels';
import { Button, Card, Divider, Row, T } from '../components';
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
}: {
  record: GameRecord;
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

      {hasAnalysis || running ? (
        <View>
          <EvalGraph scores={scores} marks={marks} current={current} onSelect={onSelect} />
          <T variant="caption" muted style={{ fontSize: 11, marginTop: 4 }}>
            White above the line, Black below. A blue edge marks a forced mate. Tap or drag to move.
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
              {complete ? 'Estimated accuracy' : 'So far, not final'}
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
            Critical moments
          </T>
          {moments.map((m, i) => (
            <View key={m.ply}>
              {i > 0 && <Divider />}
              <Row
                title={`${sanOf(m.ply)}${CLASS_GLYPH[m.class]}`}
                subtitle={`${names[m.mover]} · ${CLASS_LABEL[m.class]}${m.preliminary ? ', being checked' : ''}`}
                onPress={() => onMoment(m)}
                testID={`moment-${i}`}
                right={
                  <T variant="caption" muted style={type.tabular}>
                    {formatScore(m.before)} → {formatScore(m.after)}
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
          Accuracy and move labels are estimates from a short engine search on this device. Other sites use other
          methods and will show different numbers.
        </T>
      )}
    </View>
  );
}

export function sideNames(g: GameListItem): Record<Color, string> {
  if (g.source === 'import') return { w: g.white ?? 'White', b: g.black ?? 'Black' };
  return g.playerColor === 'w' ? { w: 'You', b: 'Computer' } : { w: 'Computer', b: 'You' };
}

// ------------------------------------------------------------ mistakes

/** One mistake: what was played, what was better, and why. `own`: the explanation speaks to the player. */
export function MistakePanel({
  review: m,
  comparison: f,
  fenBefore,
  san,
  own,
  index,
  total,
  onPrevious,
  onNext,
  onRetry,
  onShow,
}: {
  review: MoveReview;
  comparison: Comparison | null;
  fenBefore: string;
  san: string;
  own: boolean;
  index: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  onRetry: () => void;
  /** Shows a line on the board, after its first `plies` moves. */
  onShow: (line: Candidate, plies: number) => void;
}) {
  const c = useColors();
  const better = f ? (f.best ?? f.solution) : null;
  const line = (x: Candidate) =>
    numberedLine(
      fenBefore,
      x.line.slice(0, 8).map((k) => k.san),
    );
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Button
          title="Previous"
          variant="secondary"
          compact
          onPress={onPrevious}
          disabled={index === 0}
          testID="previous-mistake"
        />
        <T variant="caption" muted center style={{ flex: 1 }} testID="mistake-position">
          {index + 1} of {total}
        </T>
        <Button
          title="Next"
          variant="secondary"
          compact
          onPress={onNext}
          disabled={index === total - 1}
          testID="next-mistake"
        />
      </View>
      <View>
        <T variant="heading" color={classColor(c, m.class)} testID="mistake-title">
          {numberedSan(fenBefore, san)}
          {CLASS_GLYPH[m.class]} {CLASS_LABEL[m.class]}
        </T>
        <T variant="caption" muted style={type.tabular}>
          Evaluation {formatScore(m.before)} → {formatScore(m.after)}, from White&apos;s side
          {m.preliminary ? '. Still being checked.' : f ? ` · depth ${f.depth}` : ''}
        </T>
      </View>
      {f ? (
        <>
          {own && explain(f, 'game').map((e) => <ExplanationRow key={e.kind} e={e} />)}
          {better && better.move.uci !== f.attempt?.move.uci && (
            <LineCard
              label={`Better was ${better.move.san}`}
              text={line(better)}
              score={better.score}
              onPress={() => onShow(better, 1)}
              testID="show-better"
            />
          )}
          {f.attempt?.reply && (
            <LineCard
              label={`Strongest answer to ${f.attempt.move.san}: ${f.attempt.reply.san}`}
              text={line(f.attempt)}
              score={f.attempt.score}
              onPress={() => onShow(f.attempt!, 2)}
              testID="show-answer"
            />
          )}
        </>
      ) : (
        <T muted>The second, deeper check of this move has not finished yet.</T>
      )}
      <Button title="Retry this position" onPress={onRetry} disabled={!m.best} testID="retry-mistake" />
    </View>
  );
}

function LineCard({
  label,
  text,
  score,
  onPress,
  testID,
}: {
  label: string;
  text: string;
  score: WhiteScore;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${label}. Show on the board`}
      testID={testID}
      style={{ padding: space.md }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T variant="bodyStrong" style={{ flex: 1 }}>
          {label}
        </T>
        <ScoreChip score={score} />
      </View>
      <T variant="caption" muted style={{ marginTop: 4 }}>
        {text}
      </T>
    </Card>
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
            Evaluation {formatScore(mine.score)}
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
export function VersusGame({ comparison: f, running }: { comparison: Comparison | null; running: boolean }) {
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
            {x.reply ? <T variant="caption" muted>{`  answer ${x.reply.san}`}</T> : null}
          </T>
          <ScoreChip score={x.score} />
        </View>
      ))}
      <T variant="caption" muted style={{ marginTop: space.xs }}>
        Depth {f.depth}
        {running || f.preliminary ? ', preliminary' : ''}
      </T>
    </Card>
  );
}
