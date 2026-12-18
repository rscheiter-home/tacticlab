import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { useColors } from '../state/AppContext';

/** Small dependency-free SVG charts for the Progress screen. */

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

export function LineChart({ values, height = 140, label }: { values: number[]; height?: number; label: string }) {
  const c = useColors();
  const [width, onLayout] = useWidth();
  const pad = { l: 36, r: 8, t: 10, b: 18 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const lo = Math.floor((min - 20) / 50) * 50;
  const hi = Math.ceil((max + 20) / 50) * 50;
  const w = Math.max(1, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (values.length <= 1 ? w : (i / (values.length - 1)) * w);
  const y = (v: number) => pad.t + h - ((v - lo) / Math.max(1, hi - lo)) * h;
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${d} L${x(values.length - 1)},${pad.t + h} L${x(0)},${pad.t + h} Z`;
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  return (
    <View onLayout={onLayout} accessibilityRole="image" accessibilityLabel={label}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {ticks.map((t) => (
            <Line key={t} x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={c.border} strokeWidth={1} />
          ))}
          {ticks.map((t) => (
            <SvgText key={`l${t}`} x={pad.l - 6} y={y(t) + 4} fontSize={10} fill={c.textMuted} textAnchor="end">
              {t}
            </SvgText>
          ))}
          <Path d={area} fill={c.chart} opacity={0.12} />
          <Path d={d} stroke={c.chart} strokeWidth={2} fill="none" strokeLinejoin="round" />
          {values.length > 0 && (
            <Circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r={3.5} fill={c.chart} />
          )}
        </Svg>
      )}
    </View>
  );
}

export function BarChart({
  bars,
  height = 110,
  label,
}: {
  bars: { label: string; value: number; secondary?: number }[];
  height?: number;
  label: string;
}) {
  const c = useColors();
  const [width, onLayout] = useWidth();
  const pad = { t: 6, b: 18 };
  const max = Math.max(1, ...bars.map((b) => b.value));
  const slot = bars.length ? width / bars.length : 0;
  const bw = Math.min(26, slot * 0.6);
  const h = height - pad.t - pad.b;
  return (
    <View onLayout={onLayout} accessibilityRole="image" accessibilityLabel={label}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {bars.map((b, i) => {
            const bh = (b.value / max) * h;
            const sh = ((b.secondary ?? 0) / max) * h;
            const x0 = i * slot + (slot - bw) / 2;
            return (
              <G key={i}>
                <Rect
                  x={x0}
                  y={pad.t + h - bh}
                  width={bw}
                  height={Math.max(bh, b.value ? 2 : 0)}
                  rx={4}
                  fill={c.chart}
                  opacity={0.3}
                />
                <Rect
                  x={x0}
                  y={pad.t + h - sh}
                  width={bw}
                  height={Math.max(sh, b.secondary ? 2 : 0)}
                  rx={4}
                  fill={c.chart}
                />
                <SvgText x={x0 + bw / 2} y={height - 4} fontSize={10} fill={c.textMuted} textAnchor="middle">
                  {b.label}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      )}
    </View>
  );
}
