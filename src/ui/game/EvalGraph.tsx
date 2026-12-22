import { useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { formatScore, winChance, type WhiteScore } from '../../domain/analysis/score';
import type { Color } from '../../domain/puzzle';
import { useColors } from '../../state/AppContext';

/** Same colours as the evaluation bar: light is White's share. */
const LIGHT = '#F4F1EA';
const DARK = '#3A3833';
const MATE = '#3D7EC2';

export interface GraphMark {
  /** Position after the marked move. */
  node: number;
  color: string;
}

/**
 * Evaluation over the game in winning chances. Above the centre line the side
 * of `view` is better, and the area below the curve has its colour.
 * Positions without a result leave a gap. Forced mates sit at the edge with a
 * blue band. Tap or drag to move through the game.
 */
export function EvalGraph({
  scores,
  view,
  marks,
  current,
  onSelect,
  height = 96,
}: {
  scores: (WhiteScore | null)[];
  view: Color;
  marks: GraphMark[];
  /** Highlighted position, or null outside the game. */
  current: number | null;
  onSelect: (node: number) => void;
  height?: number;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const sent = useRef<number | null>(null);
  const last = scores.length - 1;
  const x = (i: number) => (last <= 0 ? width / 2 : 5 + (i / last) * (width - 10));
  const y = (s: WhiteScore) => 3 + (1 - winChance(s, view) / 100) * (height - 6);

  const pick = (e: GestureResponderEvent) => {
    const i = Math.max(0, Math.min(last, Math.round(((e.nativeEvent.locationX - 5) / (width - 10)) * last)));
    if (i === sent.current) return;
    sent.current = i;
    onSelect(i);
  };

  // Runs of neighbouring results; a hole in the scan splits the line.
  const runs: number[][] = [];
  scores.forEach((s, i) => {
    if (!s) return;
    if (scores[i - 1]) runs[runs.length - 1]!.push(i);
    else runs.push([i]);
  });
  const line = (r: number[]) =>
    r.map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(scores[i]!).toFixed(1)}`).join(' ');
  const step = last > 0 ? (width - 10) / last : 0;
  const at = current !== null ? (scores[current] ?? null) : null;

  return (
    <View
      testID="eval-graph"
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Evaluation graph"
      accessibilityValue={{ text: `Position ${current ?? '-'} of ${last}${at ? `, ${formatScore(at, view)}` : ''}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const n = (current ?? 0) + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (n >= 0 && n <= last) onSelect(n);
      }}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        sent.current = null;
        pick(e);
      }}
      onResponderMove={pick}
      style={{ height, borderRadius: 8, overflow: 'hidden', backgroundColor: c.surfaceAlt }}
    >
      {width > 0 && (
        // The children must not become touch targets, or locationX would be relative to them.
        <View pointerEvents="none">
          <Svg width={width} height={height}>
            {runs.map((r) => {
              const [a, b] = [x(r[0]!), x(r[r.length - 1]!)];
              return (
                <Rect
                  key={`d${r[0]}`}
                  x={a}
                  y={0}
                  width={Math.max(1, b - a)}
                  height={height}
                  fill={view === 'w' ? DARK : LIGHT}
                />
              );
            })}
            {runs.map((r) => (
              <Path
                key={`a${r[0]}`}
                d={`${line(r)} L${x(r[r.length - 1]!)},${height} L${x(r[0]!)},${height} Z`}
                fill={view === 'w' ? LIGHT : DARK}
              />
            ))}
            {scores.map((s, i) =>
              s?.kind === 'mate' ? (
                <Rect
                  key={`m${i}`}
                  x={x(i) - step / 2}
                  y={s.winner === view ? 0 : height - 4}
                  width={Math.max(2, step)}
                  height={4}
                  fill={MATE}
                />
              ) : null,
            )}
            <Line x1={0} x2={width} y1={height / 2} y2={height / 2} stroke="#8E887C" strokeWidth={1} />
            {marks.map((m) => {
              const s = scores[m.node];
              return s ? (
                <Circle key={m.node} cx={x(m.node)} cy={y(s)} r={4} fill={m.color} stroke={LIGHT} strokeWidth={1} />
              ) : null;
            })}
            {current !== null && (
              <Line x1={x(current)} x2={x(current)} y1={0} y2={height} stroke={c.accent} strokeWidth={2} />
            )}
          </Svg>
        </View>
      )}
    </View>
  );
}
