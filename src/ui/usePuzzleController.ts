import { Chess, type Move, type Square } from 'chess.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { applyUci, preparePuzzle, type PuzzleRecord } from '../domain/puzzle';
import {
  hintSquares,
  isFinished,
  playMove,
  playOpponent,
  replayFens,
  requestHint,
  revealSolution,
  startSession,
  type SessionState,
} from '../domain/puzzleSession';
import { haptic, playSound } from './feedback';

/**
 * React glue around the pure puzzle state machine: timers for the setup
 * move and opponent replies, wrong-move flash, sound and haptics.
 */

export type Feedback =
  { kind: 'idle' } | { kind: 'correct' } | { kind: 'wrong' } | { kind: 'solved' } | { kind: 'revealed' };

export interface ControllerOptions {
  sound: boolean;
  haptics: boolean;
  animations: boolean;
  /** Called once when the puzzle finishes (solved or revealed). */
  onFinish?: (state: SessionState) => void;
  /** Called on the first wrong move (used by rush to move on). */
  onFirstMistake?: (state: SessionState) => void;
}

const REPLY_DELAY = 450;
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const WRONG_FLASH = 650;

function moveSound(m: Move | null) {
  return m && (m.captured || m.isEnPassant?.()) ? 'capture' : 'move';
}

export function usePuzzleController(puzzle: PuzzleRecord | null, opts: ControllerOptions) {
  const [state, setState] = useState<SessionState | null>(null);
  const [displayFen, setDisplayFen] = useState<string | null>(null);
  const [displayLastMove, setDisplayLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wrongSquare, setWrongSquare] = useState<Square | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const optsRef = useRef(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
  });
  const [restartKey, setRestartKey] = useState(0);
  const finishedRef = useRef(false);
  const mistakeRef = useRef(false);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  // Start: show the position before the setup move, then animate it.
  useEffect(() => {
    clearTimers();
    finishedRef.current = false;
    mistakeRef.current = false;
    // This effect owns the puzzle's timers (an external system), so it also
    // resets the per-puzzle UI state that those timers drive.
    /* eslint-disable react-hooks/set-state-in-effect */
    setFeedback({ kind: 'idle' });
    setReplayIndex(null);
    setWrongSquare(null);
    setError(null);
    if (!puzzle) {
      setState(null);
      return;
    }
    let prepared;
    try {
      prepared = preparePuzzle(puzzle);
    } catch (e) {
      setError((e as Error).message);
      setState(null);
      return;
    }
    const s = startSession(prepared);
    setState(s);
    setDisplayFen(puzzle.fen);
    setDisplayLastMove(null);
    setBusy(true);
    later(
      () => {
        setDisplayFen(null);
        setDisplayLastMove(null);
        setBusy(false);
        playSound(moveSound(prepared.setupMove), optsRef.current.sound);
      },
      optsRef.current.animations ? 500 : 50,
    );
    /* eslint-enable react-hooks/set-state-in-effect */
    return clearTimers;
  }, [puzzle, restartKey]);

  /** Start the same puzzle again from the beginning (not recorded again). */
  const restart = useCallback(() => setRestartKey((k) => k + 1), []);

  const finish = useCallback((s: SessionState) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    optsRef.current.onFinish?.(s);
  }, []);

  const scheduleOpponent = useCallback(
    (s: SessionState) => {
      setBusy(true);
      later(() => {
        const { state: next, move } = playOpponent(s);
        setState(next);
        setBusy(false);
        playSound(moveSound(move), optsRef.current.sound);
        if (isFinished(next)) {
          setFeedback({ kind: 'solved' });
          finish(next);
        }
      }, REPLY_DELAY);
    },
    [finish],
  );

  const onMove = useCallback(
    (uci: string) => {
      if (!state || busy || isFinished(state)) return;
      const { state: next, verdict, move } = playMove(state, uci);
      const o = optsRef.current;
      if (verdict === 'illegal') return;
      if (verdict === 'wrong') {
        // Show the wrong move briefly, then take it back.
        const c = new Chess(state.fen);
        applyUci(c, uci);
        setDisplayFen(c.fen());
        setDisplayLastMove(move ? { from: move.from, to: move.to } : null);
        setWrongSquare(move?.to ?? null);
        setFeedback({ kind: 'wrong' });
        setBusy(true);
        playSound('error', o.sound);
        haptic('error', o.haptics);
        later(() => {
          setDisplayFen(null);
          setDisplayLastMove(null);
          setWrongSquare(null);
          setState(next);
          setBusy(false);
        }, WRONG_FLASH);
        if (!mistakeRef.current) {
          mistakeRef.current = true;
          o.onFirstMistake?.(next);
        }
        return;
      }
      setState(next);
      playSound(moveSound(move), o.sound);
      if (next.phase === 'solved') {
        setFeedback({ kind: 'solved' });
        playSound('success', o.sound);
        haptic('success', o.haptics);
        finish(next);
      } else {
        setFeedback({ kind: 'correct' });
        scheduleOpponent(next);
      }
    },
    [state, busy, finish, scheduleOpponent],
  );

  const hint = useCallback(() => {
    if (!state || busy) return;
    setState(requestHint(state));
  }, [state, busy]);

  const reveal = useCallback(() => {
    if (!state || isFinished(state)) return;
    clearTimers();
    setBusy(false);
    setDisplayFen(null);
    setWrongSquare(null);
    const { state: next, moves } = revealSolution(state);
    // Animate the solution move by move.
    const fens = replayFens(next);
    const startIdx = fens.length - 1 - moves.length;
    setState({ ...next, fen: fens[startIdx]! });
    setFeedback({ kind: 'revealed' });
    moves.forEach((m, i) => {
      later(
        () => {
          setState({ ...next, fen: fens[startIdx + i + 1]!, lastMove: { from: m.from, to: m.to } });
          playSound(moveSound(m), optsRef.current.sound);
        },
        350 + i * 700,
      );
    });
    later(() => setState(next), 350 + moves.length * 700);
    finish(next);
  }, [state, finish]);

  /** Replay controls for a finished puzzle. */
  const replay = useCallback(
    (dir: -1 | 1 | 'start' | 'end') => {
      if (!state || !isFinished(state)) return;
      const fens = replayFens(state);
      const cur = replayIndex ?? fens.length - 1;
      const next =
        dir === 'start' ? 0 : dir === 'end' ? fens.length - 1 : Math.max(0, Math.min(fens.length - 1, cur + dir));
      setReplayIndex(next === fens.length - 1 ? null : next);
    },
    [state, replayIndex],
  );

  // No puzzle yet: an empty FEN that the board renders as an inert empty board.
  let fen = displayFen ?? state?.fen ?? puzzle?.fen ?? EMPTY_FEN;
  let lastMove = displayFen ? displayLastMove : (state?.lastMove ?? null);
  if (state && replayIndex !== null) {
    const fens = replayFens(state);
    fen = fens[replayIndex]!;
    const m = replayIndex > 0 ? state.history[replayIndex - 1] : state.puzzle.setupMove;
    lastMove = m ? { from: m.from, to: m.to } : null;
  }

  return {
    state,
    fen,
    lastMove,
    feedback,
    busy,
    error,
    wrongSquare,
    hintSquares: state ? hintSquares(state) : null,
    replayIndex,
    onMove,
    hint,
    reveal,
    replay,
    restart,
    finished: state ? isFinished(state) : false,
  };
}
