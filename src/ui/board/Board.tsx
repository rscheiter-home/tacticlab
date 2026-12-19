import { Chess, type Square } from 'chess.js';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Marker, Path, Rect, SvgXml } from 'react-native-svg';

import type { BoardTheme } from '../theme';
import { CBURNETT } from './pieceSvgs';
import { reconcilePieces, squareToXY, xyToSquare, type BoardPiece } from './pieces';

export interface Arrow {
  from: Square;
  to: Square;
  color: string;
}

export interface BoardProps {
  fen: string;
  orientation: 'w' | 'b';
  size: number;
  theme: BoardTheme;
  /** Color the player may move; null disables input. */
  movable: 'w' | 'b' | null;
  onMove?: (uci: string) => void;
  lastMove?: { from: Square; to: Square } | null;
  hintSquare?: Square | null;
  arrows?: Arrow[];
  /** Square to decorate with a result badge. */
  marker?: { square: Square; kind: 'good' | 'bad' } | null;
  showCoordinates?: boolean;
  animate?: boolean;
  /** Called when a piece is picked up or a move is made (for haptics). */
  onInteract?: (kind: 'select' | 'move') => void;
}

const PieceView = memo(function PieceView({
  piece,
  size,
  orientation,
  animate,
  dragging,
}: {
  piece: BoardPiece;
  size: number;
  orientation: 'w' | 'b';
  animate: boolean;
  dragging: {
    id: string;
    x: ReturnType<typeof useSharedValue<number>>;
    y: ReturnType<typeof useSharedValue<number>>;
  } | null;
}) {
  const target = squareToXY(piece.square, orientation, size);
  const x = useSharedValue(target.x);
  const y = useSharedValue(target.y);
  const isDragging = dragging?.id === piece.id;

  useEffect(() => {
    if (isDragging) return;
    if (animate) {
      x.value = withTiming(target.x, { duration: 170 });
      y.value = withTiming(target.y, { duration: 170 });
    } else {
      x.value = target.x;
      y.value = target.y;
    }
  }, [target.x, target.y, animate, isDragging, x, y]);

  const dx = dragging?.x;
  const dy = dragging?.y;
  const style = useAnimatedStyle(() => {
    if (isDragging && dx && dy) {
      return { transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1.25 }], zIndex: 10 };
    }
    return { transform: [{ translateX: x.value }, { translateY: y.value }, { scale: 1 }], zIndex: 1 };
  });

  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
      <SvgXml xml={CBURNETT[piece.code]!} width={size} height={size} />
    </Animated.View>
  );
});

const PROMO_ORDER = ['q', 'n', 'r', 'b'] as const;

export function Board({
  fen,
  orientation,
  size,
  theme,
  movable,
  onMove,
  lastMove,
  hintSquare,
  arrows = [],
  marker,
  showCoordinates = true,
  animate = true,
  onInteract,
}: BoardProps) {
  const sq = size / 8;
  // An invalid FEN (e.g. while a puzzle is loading) renders an empty, inert board.
  const [chess, valid] = useMemo((): [Chess, boolean] => {
    try {
      return [new Chess(fen), true];
    } catch {
      const empty = new Chess();
      empty.clear();
      return [empty, false];
    }
  }, [fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragStart = useRef<{ square: Square; wasSelected: boolean; fen: string } | null>(null);

  // Piece identities persist across positions so moves animate. Derived
  // during render from the previous render's pieces (React's "adjust state
  // when a prop changes" pattern), which also resets the selection.
  const [tracked, setTracked] = useState(() => ({ fen, movable, pieces: reconcilePieces([], fen) }));
  let pieces = tracked.pieces;
  if (tracked.fen !== fen || tracked.movable !== movable) {
    pieces = tracked.fen !== fen ? reconcilePieces(tracked.pieces, fen) : tracked.pieces;
    setTracked({ fen, movable, pieces });
    setSelected(null);
    setPromotion(null);
    setDragId(null);
  }

  const canMove = valid && movable !== null && chess.turn() === movable && !!onMove;

  const targets = useMemo(() => {
    if (!selected) return new Map<Square, boolean>();
    const m = new Map<Square, boolean>();
    for (const mv of chess.moves({ square: selected, verbose: true })) m.set(mv.to, !!mv.captured);
    return m;
  }, [chess, selected]);

  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) for (const c of row) if (c && c.type === 'k' && c.color === turn) return c.square;
    return null;
  }, [chess]);

  const isOwn = useCallback(
    (s: Square) => {
      const p = chess.get(s);
      return !!p && p.color === movable;
    },
    [chess, movable],
  );

  const tryMove = useCallback(
    (from: Square, to: Square) => {
      const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
      if (moves.length === 0) return false;
      if (moves.some((m) => m.promotion)) {
        setPromotion({ from, to });
        return true;
      }
      setSelected(null);
      onInteract?.('move');
      onMove?.(`${from}${to}`);
      return true;
    },
    [chess, onMove, onInteract],
  );

  const pointToSquare = (e: GestureResponderEvent) =>
    xyToSquare(e.nativeEvent.locationX, e.nativeEvent.locationY, orientation, sq);

  const onGrant = (e: GestureResponderEvent) => {
    if (!canMove || promotion) return;
    const s = pointToSquare(e);
    if (!s) return;
    if (selected && s !== selected && targets.has(s)) {
      tryMove(selected, s);
      return;
    }
    if (isOwn(s)) {
      const wasSelected = selected === s;
      setSelected(s);
      onInteract?.('select');
      const piece = pieces.find((p) => p.square === s);
      if (piece) {
        dragStart.current = { square: s, wasSelected, fen };
        dragX.value = e.nativeEvent.locationX - sq / 2;
        dragY.value = e.nativeEvent.locationY - sq / 2;
        setDragId(piece.id);
      }
    } else {
      setSelected(null);
    }
  };

  const onResponderMove = (e: GestureResponderEvent) => {
    if (!dragStart.current) return;
    dragX.value = e.nativeEvent.locationX - sq / 2;
    // Lift the piece above the finger so it stays visible.
    dragY.value = e.nativeEvent.locationY - sq * 0.9;
  };

  const onRelease = (e: GestureResponderEvent) => {
    const start = dragStart.current;
    dragStart.current = null;
    setDragId(null);
    // The position changed during the drag: the move was meant for another position.
    if (!start || start.fen !== fen) return;
    const s = pointToSquare(e);
    if (!s || s === start.square) {
      // A tap on an already selected piece deselects it.
      if (start.wasSelected) setSelected(null);
      return;
    }
    if (!tryMove(start.square, s)) {
      // Dropped on an illegal square: keep the selection for tap-to-move.
    }
  };

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const light = (row + col) % 2 === 0;
      squares.push(
        <Rect
          key={`${row}-${col}`}
          x={col * sq}
          y={row * sq}
          width={sq}
          height={sq}
          fill={light ? theme.light : theme.dark}
        />,
      );
    }
  }

  const overlay = (s: Square | null | undefined, fill: string, key: string) => {
    if (!s) return null;
    const { x, y } = squareToXY(s, orientation, sq);
    return <Rect key={key} x={x} y={y} width={sq} height={sq} fill={fill} />;
  };

  const coords = [];
  const coordSize = Math.min(11, Math.max(7, sq * 0.17));
  if (showCoordinates) {
    for (let i = 0; i < 8; i++) {
      const fileChar = orientation === 'w' ? 'abcdefgh'[i] : 'hgfedcba'[i];
      const rankChar = orientation === 'w' ? String(8 - i) : String(i + 1);
      const fileLight = (7 + i) % 2 === 0;
      const rankLight = i % 2 === 0;
      coords.push(
        <Text
          key={`f${i}`}
          style={[
            styles.coord,
            {
              fontSize: coordSize,
              left: i * sq + sq - coordSize * 0.9,
              top: 8 * sq - coordSize * 1.45,
              color: fileLight ? theme.dark : theme.light,
            },
          ]}
        >
          {fileChar}
        </Text>,
        <Text
          key={`r${i}`}
          style={[
            styles.coord,
            { fontSize: coordSize, left: 2, top: i * sq + 1, color: rankLight ? theme.dark : theme.light },
          ]}
        >
          {rankChar}
        </Text>,
      );
    }
  }

  const center = (s: Square) => {
    const { x, y } = squareToXY(s, orientation, sq);
    return { cx: x + sq / 2, cy: y + sq / 2 };
  };

  const dragging = dragId ? { id: dragId, x: dragX, y: dragY } : null;

  return (
    <View
      style={{ width: size, height: size }}
      accessibilityRole="image"
      accessibilityLabel={
        valid ? `Chess board. ${chess.turn() === 'w' ? 'White' : 'Black'} to move.` : 'Chess board loading'
      }
    >
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="box-only"
        onStartShouldSetResponder={() => canMove}
        // Only on touch start: a finger that was already sliding when the turn changed must not pick up a piece.
        onResponderGrant={onGrant}
        onResponderMove={onResponderMove}
        onResponderRelease={onRelease}
        onResponderTerminate={() => {
          dragStart.current = null;
          setDragId(null);
        }}
        onResponderTerminationRequest={() => false}
      >
        <Svg width={size} height={size}>
          {squares}
          {lastMove && overlay(lastMove.from, theme.lastMove, 'lm-from')}
          {lastMove && overlay(lastMove.to, theme.lastMove, 'lm-to')}
          {overlay(selected, theme.highlight, 'sel')}
          {hintSquare && overlay(hintSquare, 'rgba(255, 196, 0, 0.55)', 'hint')}
          {checkSquare &&
            (() => {
              const { cx, cy } = center(checkSquare);
              return <Circle cx={cx} cy={cy} r={sq * 0.48} fill="rgba(220, 40, 40, 0.55)" />;
            })()}
          {[...targets.entries()].map(([t, capture]) => {
            const { cx, cy } = center(t);
            return capture ? (
              <Circle
                key={`t${t}`}
                cx={cx}
                cy={cy}
                r={sq * 0.44}
                stroke={theme.dot}
                strokeWidth={sq * 0.08}
                fill="none"
              />
            ) : (
              <Circle key={`t${t}`} cx={cx} cy={cy} r={sq * 0.15} fill={theme.dot} />
            );
          })}
        </Svg>
        {coords}
        {pieces.map((p) => (
          <PieceView key={p.id} piece={p} size={sq} orientation={orientation} animate={animate} dragging={dragging} />
        ))}
        {arrows.length > 0 && (
          // Keyed by content: react-native-svg does not repaint when only a marker definition changes.
          <Svg
            key={orientation + arrows.map((a) => a.from + a.to + a.color).join()}
            width={size}
            height={size}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              {arrows.map((a, i) => (
                <Marker
                  key={`m${i}`}
                  id={`ah${i}`}
                  viewBox="0 0 10 10"
                  refX="5"
                  refY="5"
                  markerWidth="3"
                  markerHeight="3"
                  orient="auto"
                >
                  <Path d="M 0 0 L 10 5 L 0 10 z" fill={a.color} />
                </Marker>
              ))}
            </Defs>
            {arrows.map((a, i) => {
              const f = center(a.from);
              const t = center(a.to);
              const len = Math.hypot(t.cx - f.cx, t.cy - f.cy);
              const shorten = sq * 0.35;
              const ex = t.cx - ((t.cx - f.cx) / len) * shorten;
              const ey = t.cy - ((t.cy - f.cy) / len) * shorten;
              return (
                <Line
                  key={`a${i}`}
                  x1={f.cx}
                  y1={f.cy}
                  x2={ex}
                  y2={ey}
                  stroke={a.color}
                  strokeWidth={sq * 0.18}
                  strokeLinecap="round"
                  markerEnd={`url(#ah${i})`}
                  opacity={0.85}
                />
              );
            })}
          </Svg>
        )}
        {marker &&
          (() => {
            const { x, y } = squareToXY(marker.square, orientation, sq);
            const good = marker.kind === 'good';
            return (
              <View
                pointerEvents="none"
                style={[
                  styles.marker,
                  { left: x + sq - 14, top: y - 6, backgroundColor: good ? '#2E8A55' : '#C8463B' },
                ]}
              >
                <Text style={styles.markerText}>{good ? '✓' : '✕'}</Text>
              </View>
            );
          })()}
      </View>
      {promotion && (
        <PromotionPicker
          color={chess.turn()}
          square={promotion.to}
          orientation={orientation}
          sq={sq}
          onPick={(p) => {
            const { from, to } = promotion;
            setPromotion(null);
            setSelected(null);
            onInteract?.('move');
            onMove?.(`${from}${to}${p}`);
          }}
          onCancel={() => setPromotion(null)}
        />
      )}
    </View>
  );
}

function PromotionPicker({
  color,
  square,
  orientation,
  sq,
  onPick,
  onCancel,
}: {
  color: 'w' | 'b';
  square: Square;
  orientation: 'w' | 'b';
  sq: number;
  onPick: (p: 'q' | 'r' | 'b' | 'n') => void;
  onCancel: () => void;
}) {
  const { x, y } = squareToXY(square, orientation, sq);
  const downward = y === 0;
  return (
    <Pressable
      style={[StyleSheet.absoluteFill, styles.promoBackdrop]}
      onPress={onCancel}
      accessibilityLabel="Cancel promotion"
    >
      {PROMO_ORDER.map((p, i) => (
        <Pressable
          key={p}
          onPress={() => onPick(p)}
          accessibilityRole="button"
          accessibilityLabel={`Promote to ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]}`}
          style={[
            styles.promoOption,
            { left: x, top: downward ? y + i * sq : y - i * sq, width: sq, height: sq, borderRadius: sq / 2 },
          ]}
        >
          <SvgXml xml={CBURNETT[`${color}${p.toUpperCase()}`]!} width={sq * 0.9} height={sq * 0.9} />
        </Pressable>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  coord: { position: 'absolute', fontSize: 10, fontWeight: '700' },
  marker: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  markerText: { color: 'white', fontSize: 12, fontWeight: '800' },
  promoBackdrop: { backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 30 },
  promoOption: {
    position: 'absolute',
    backgroundColor: '#F5F5F2',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
