import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Candidate, Comparison } from '../../domain/analysis/compare';
import { describeMaterial, explain, type Explanation } from '../../domain/analysis/explain';
import type { EvalView } from '../../domain/analysis/perspective';
import { treeTokens, type MoveTree } from '../../domain/analysis/moveTree';
import { numberedLine } from '../../domain/analysis/position';
import { colorName, formatScore, opposite, winChance, type WhiteScore } from '../../domain/analysis/score';
import type { PositionAnalysis } from '../../engine/Analyzer';
import { useColors } from '../../state/AppContext';
import { Button, Divider, SwitchRow, T } from '../components';
import { radius, space, type } from '../theme';

/** The number follows the chosen perspective; the colour always says whether it is good for the user. */
export function ScoreChip({ score, view }: { score: WhiteScore; view: EvalView }) {
  const c = useColors();
  const chance = winChance(score, view.reader ?? 'w');
  return (
    <View
      style={{
        minWidth: 56,
        alignItems: 'center',
        paddingVertical: 3,
        paddingHorizontal: 6,
        borderRadius: radius.sm,
        backgroundColor: chance > 60 ? c.successSoft : chance < 40 ? c.dangerSoft : c.surfaceAlt,
      }}
    >
      <Text
        style={[
          type.caption,
          type.tabular,
          { fontWeight: '700', color: chance > 60 ? c.success : chance < 40 ? c.danger : c.text },
        ]}
      >
        {formatScore(score, view.color)}
      </Text>
    </View>
  );
}

// ------------------------------------------------------------ engine lines

export function EnginePanel({
  analysis,
  view,
  error,
  onPlayLine,
  onDeeper,
  canDeepen,
  arrows,
  onArrows,
  autoReply,
  onAutoReply,
  onRetry,
  engineLabel,
}: {
  analysis: PositionAnalysis | null;
  view: EvalView;
  error: string | null;
  onPlayLine: (ucis: string[]) => void;
  onDeeper: () => void;
  canDeepen: boolean;
  arrows: boolean;
  onArrows: (v: boolean) => void;
  autoReply: boolean;
  onAutoReply: (v: boolean) => void;
  onRetry: () => void;
  engineLabel: string;
}) {
  return (
    <View>
      {error ? (
        <EngineError message={error} onRetry={onRetry} />
      ) : analysis?.status.terminal ? (
        <T muted style={{ paddingVertical: space.md }}>
          The game is over in this position, so there is nothing to analyze.
        </T>
      ) : !analysis || analysis.lines.length === 0 ? (
        <T muted style={{ paddingVertical: space.md }}>
          Thinking…
        </T>
      ) : (
        analysis.lines.map((l, i) => (
          <View key={l.moves[0]!.uci}>
            {i > 0 && <Divider />}
            <Pressable
              onPress={() => onPlayLine(l.moves.map((m) => m.uci))}
              accessibilityRole="button"
              accessibilityLabel={`Explore ${l.moves[0]!.san}, evaluation ${formatScore(l.score, view.color)}`}
              testID={`engine-line-${i + 1}`}
              style={({ pressed }) => [styles.line, pressed && { opacity: 0.6 }]}
            >
              <ScoreChip score={l.score} view={view} />
              <T variant="caption" numberOfLines={2} style={{ flex: 1, fontSize: 14 }}>
                {numberedLine(
                  analysis.fen,
                  l.moves.slice(0, 10).map((m) => m.san),
                )}
              </T>
            </Pressable>
          </View>
        ))
      )}
      <Button
        title={canDeepen ? 'Analyze deeper' : 'Deeper analysis done'}
        variant="secondary"
        compact
        onPress={onDeeper}
        disabled={!canDeepen || !analysis || analysis.status.terminal}
        style={{ marginTop: space.sm }}
        testID="deeper"
      />
      <View style={{ marginTop: space.sm }}>
        <SwitchRow title="Show engine arrows" value={arrows} onChange={onArrows} />
        <Divider />
        <SwitchRow
          title="Engine answers my moves"
          subtitle="The engine plays the best reply after each of your moves"
          value={autoReply}
          onChange={onAutoReply}
        />
      </View>
      <T variant="caption" muted style={{ marginTop: space.sm, fontSize: 11 }}>
        Best move first. Tap a line to play its first move on the board. Depth is how many single moves ahead the engine
        has searched. {engineLabel}
      </T>
    </View>
  );
}

export function EngineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ paddingVertical: space.md, gap: space.sm }}>
      <T>The engine is not available. {message}</T>
      <T variant="caption" muted>
        You can still move pieces and step through the moves.
      </T>
      <Button title="Try again" variant="secondary" compact onPress={onRetry} testID="engine-retry" />
    </View>
  );
}

// ------------------------------------------------------------ moves

export function MovesPanel({ tree, onGoTo }: { tree: MoveTree; onGoTo: (id: number) => void }) {
  const c = useColors();
  const tokens = treeTokens(tree);
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2 }}>
        {tokens.map((t, i) => {
          if (t.type !== 'move') {
            return (
              <Text key={i} style={{ color: c.textMuted, fontSize: 15 }}>
                {t.type === 'open' ? '(' : ') '}
              </Text>
            );
          }
          const sel = t.id === tree.current;
          const color =
            t.tag === 'attempt' ? c.danger : t.tag === 'solution' ? c.success : t.depth ? c.textMuted : c.text;
          return (
            <Pressable
              key={i}
              onPress={() => onGoTo(t.id)}
              accessibilityRole="button"
              accessibilityLabel={`Go to ${t.text}${t.tag === 'attempt' ? ', your move' : ''}`}
              accessibilityState={{ selected: sel }}
              style={{
                paddingHorizontal: 5,
                paddingVertical: 6,
                borderRadius: 6,
                backgroundColor: sel ? c.accentSoft : 'transparent',
              }}
            >
              <Text style={{ fontSize: 15, fontWeight: t.depth ? '500' : '600', color }}>{t.text}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: space.lg, marginTop: space.md }}>
        <T variant="caption" color={c.success}>
          Solution
        </T>
        <T variant="caption" color={c.danger}>
          Your attempt
        </T>
        <T variant="caption" muted>
          Explored
        </T>
      </View>
    </View>
  );
}

// ------------------------------------------------------------ comparison

export type Side = 'attempt' | 'solution' | 'best';

const VERDICT = {
  comparable: 'As good as the solution',
  slower: 'Still winning, but not the best',
  weaker: 'Weaker than the solution',
  muchWeaker: 'Much weaker than the solution',
} as const;

export function ComparePanel({
  comparison: f,
  view,
  running,
  error,
  side,
  onSide,
  onPlayReply,
  onDeeper,
  canDeepen,
  onRetry,
}: {
  comparison: Comparison | null;
  view: EvalView;
  running: boolean;
  error: string | null;
  side: Side | null;
  onSide: (s: Side, c: Candidate) => void;
  onPlayReply: (c: Candidate) => void;
  onDeeper: () => void;
  canDeepen: boolean;
  onRetry: () => void;
}) {
  const c = useColors();
  if (!f) {
    if (error) return <EngineError message={error} onRetry={onRetry} />;
    return (
      <T muted style={{ paddingVertical: space.md }}>
        Comparing the moves…
      </T>
    );
  }
  const candidates: { side: Side; label: string; c: Candidate }[] = [];
  if (f.attempt) candidates.push({ side: 'attempt', label: 'Your move', c: f.attempt });
  candidates.push({ side: 'solution', label: 'Solution', c: f.solution });
  if (f.best) candidates.push({ side: 'best', label: "Engine's choice", c: f.best });
  const shown = candidates.find((x) => x.side === side) ?? candidates[0]!;
  const tone = f.verdict === 'comparable' ? c.success : f.verdict === 'slower' ? c.warning : c.danger;
  const them = colorName(opposite(f.player));

  return (
    <View style={{ gap: space.md }}>
      {f.verdict && (
        <View>
          <T variant="heading" color={tone} testID="verdict">
            {VERDICT[f.verdict]}
          </T>
          <T variant="caption" muted style={{ marginTop: 2 }}>
            {view.color === f.player
              ? `Scores are from your side (${colorName(f.player)}).`
              : `Scores are from ${colorName(view.color)}'s side, you play ${colorName(f.player)}.`}{' '}
            Before the move: {formatScore(f.before, view.color)}
          </T>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {candidates.map((x) => {
          const sel = x.side === shown.side;
          return (
            <Pressable
              key={x.side}
              onPress={() => onSide(x.side, x.c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={`${x.label}: ${x.c.move.san}, ${formatScore(x.c.score, view.color)}, ${view.label}`}
              testID={`side-${x.side}`}
              style={{
                flex: 1,
                paddingVertical: space.sm,
                paddingHorizontal: space.md,
                borderRadius: radius.md,
                borderWidth: sel ? 2 : 1,
                borderColor: sel ? c.accent : c.border,
                backgroundColor: c.surface,
              }}
            >
              <T variant="caption" muted numberOfLines={1}>
                {x.label}
              </T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs }}>
                <T variant="heading" numberOfLines={1} style={{ flexGrow: 1 }}>
                  {x.c.move.san}
                </T>
                <ScoreChip score={x.c.score} view={view} />
              </View>
            </Pressable>
          );
        })}
      </View>

      {explain(f, { view: view.color }).map((e) => (
        <ExplanationRow key={e.kind} e={e} />
      ))}

      <View style={[styles.box, { backgroundColor: c.surfaceAlt }]}>
        <T variant="caption" muted>
          Best play after {shown.c.move.san}
        </T>
        <T variant="caption" style={{ fontSize: 14, marginTop: 2 }} numberOfLines={3}>
          {numberedLine(
            f.fen,
            shown.c.line.slice(0, 10).map((m) => m.san),
          )}
        </T>
        <T variant="caption" muted style={{ marginTop: space.xs }}>
          {shown.c.reply ? `${them}'s strongest reply: ${shown.c.reply.san}. ` : ''}
          Material: {materialText(shown.c)}
        </T>
        {shown.c.reply && (
          <Button
            title="Show this reply on the board"
            compact
            onPress={() => onPlayReply(shown.c)}
            style={{ marginTop: space.sm }}
            testID="play-best-response"
          />
        )}
      </View>

      {error && <EngineError message={error} onRetry={onRetry} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <T variant="caption" muted style={{ flex: 1 }} testID="compare-depth">
          {running
            ? `Comparing at depth ${f.depth}…`
            : f.preliminary
              ? `First estimate, depth ${f.depth}`
              : `Depth ${f.depth}`}
          {f.attempt ? '. All moves were searched equally deep.' : '.'} Scores are engine estimates.
        </T>
        <Button title="Deeper" variant="secondary" compact onPress={onDeeper} disabled={!canDeepen || running} />
      </View>
    </View>
  );
}

function materialText(c: Candidate): string {
  if (!c.material.settled) return 'still changing at the end of this line.';
  const d = describeMaterial(c.material);
  return d ? `you ${d.text}.` : 'even trades only.';
}

export function ExplanationRow({ e }: { e: Explanation }) {
  const c = useColors();
  const color = e.tone === 'bad' ? c.danger : e.tone === 'good' ? c.success : c.textMuted;
  return (
    <View style={{ borderLeftWidth: 3, borderLeftColor: color, paddingLeft: space.md }} testID={`explain-${e.kind}`}>
      <T variant="body" style={{ fontSize: 15 }}>
        {e.text}
      </T>
      {e.evidence && (
        <T variant="caption" muted style={{ marginTop: 2 }}>
          {e.evidence}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 44 },
  box: { padding: space.md, borderRadius: radius.md },
});
