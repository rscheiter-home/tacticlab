import type { PieceSymbol } from 'chess.js';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colorName } from '../../domain/analysis/score';
import { formatClock, type ClockTimes } from '../../domain/game/clock';
import { PIECE_NAME } from '../../domain/analysis/material';
import type { Color } from '../../domain/puzzle';
import { useColors } from '../../state/AppContext';
import { CBURNETT } from '../board/pieceSvgs';
import { T } from '../components';
import { radius, space, type } from '../theme';

/** Name, captured pieces, material lead and clock of one side. */
export function PlayerBar({
  name,
  detail,
  side,
  taken,
  lead,
  clock,
  active,
}: {
  name: string;
  detail?: string;
  side: Color;
  taken: PieceSymbol[];
  /** Material ahead of the other side, in pawns; shown when positive. */
  lead: number;
  /** Reads the clock at this moment; null without a time limit. */
  clock: (() => ClockTimes | null) | null;
  active: boolean;
}) {
  const c = useColors();
  const theirs: Color = side === 'w' ? 'b' : 'w';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 }}>
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: 7,
          backgroundColor: side === 'w' ? '#F4F1EA' : '#3A3833',
          borderWidth: 1,
          borderColor: c.textMuted,
        }}
      />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <T variant="bodyStrong" numberOfLines={1}>
            {name}
          </T>
          {detail ? (
            <T variant="caption" muted style={type.tabular}>
              {detail}
            </T>
          ) : null}
        </View>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', height: 16 }}
          accessible
          accessibilityLabel={`${colorName(side)} captured: ${taken.length ? taken.map((p) => PIECE_NAME[p]).join(', ') : 'nothing'}`}
        >
          {taken.map((p, i) => (
            <View key={i} style={{ marginRight: taken[i + 1] === p ? -8 : -2 }}>
              <SvgXml xml={CBURNETT[`${theirs}${p.toUpperCase()}`]!} width={16} height={16} />
            </View>
          ))}
          {lead > 0 && (
            <T variant="caption" muted style={{ marginLeft: space.sm, fontSize: 12 }}>
              +{lead}
            </T>
          )}
        </View>
      </View>
      {clock && <ClockFace read={clock} side={side} active={active} />}
    </View>
  );
}

function ClockFace({ read, side, active }: { read: () => ClockTimes | null; side: Color; active: boolean }) {
  const c = useColors();
  const [ms, setMs] = useState(() => read()?.[side] ?? 0);
  useEffect(() => {
    const tick = () => setMs(read()?.[side] ?? 0);
    tick();
    if (!active) return;
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
  }, [read, side, active]);
  const low = ms < 20_000;
  return (
    <View
      accessible
      accessibilityLabel={`${colorName(side)} clock ${formatClock(ms)}`}
      style={{
        minWidth: 78,
        alignItems: 'center',
        paddingVertical: 5,
        paddingHorizontal: space.sm,
        borderRadius: radius.sm,
        backgroundColor: active ? (low ? c.danger : c.accent) : c.surfaceAlt,
      }}
    >
      <Text
        style={{
          fontSize: 19,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
          color: active ? (low ? '#FFFFFF' : c.accentText) : low ? c.danger : c.text,
        }}
      >
        {formatClock(ms)}
      </Text>
    </View>
  );
}
