import { act, renderHook } from '@testing-library/react-native';

import { preparePuzzle, type PuzzleRecord } from '../domain/puzzle';
import { usePuzzleController, type ControllerOptions } from '../ui/usePuzzleController';

jest.mock('../ui/feedback', () => ({ playSound: jest.fn(), haptic: jest.fn() }));

function rec(id: string, fen: string, moves: string): PuzzleRecord {
  return {
    id,
    fen,
    moves: moves.split(' '),
    rating: 1500,
    ratingDeviation: 75,
    popularity: 95,
    nbPlays: 1000,
    themes: ['short'],
    gameUrl: '',
    openingTags: [],
  };
}

const MATE_IN_1 = rec('03YGJ', '4Rk2/4p2p/1p4pP/2p4q/2Q4b/8/8/3R1K2 b - - 0 37', 'f8e8 c4g8');
const MATE_IN_2 = rec('02Jjx', '2r3k1/p4p2/1p2p2P/6QP/2r1P3/2q5/P7/1K1R3R b - - 2 29', 'g8f8 d1d8 c8d8 g5d8');

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function setup(first: PuzzleRecord, extra: Partial<ControllerOptions> = {}) {
  const opts: ControllerOptions = { sound: false, haptics: false, animations: true, ...extra };
  return renderHook(({ p }: { p: PuzzleRecord | null }) => usePuzzleController(p, opts), {
    initialProps: { p: first },
  });
}

describe('usePuzzleController', () => {
  it('shows the setup move, then unlocks the board', async () => {
    const { result } = await setup(MATE_IN_1);
    expect(result.current.fen).toBe(MATE_IN_1.fen);
    expect(result.current.busy).toBe(true);
    await act(() => jest.advanceTimersByTime(600));
    expect(result.current.busy).toBe(false);
    expect(result.current.fen).toBe(preparePuzzle(MATE_IN_1).startFen);
    expect(result.current.lastMove).toEqual({ from: 'f8', to: 'e8' });
  });

  it('solves a mate in one', async () => {
    const onFinish = jest.fn();
    const { result } = await setup(MATE_IN_1, { onFinish });
    await act(() => jest.advanceTimersByTime(600));
    await act(() => result.current.onMove('c4g8'));
    expect(result.current.finished).toBe(true);
    expect(result.current.feedback.kind).toBe('solved');
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('flashes a wrong move, takes it back and reports the first mistake once', async () => {
    const onFirstMistake = jest.fn();
    const { result } = await setup(MATE_IN_2, { onFirstMistake });
    await act(() => jest.advanceTimersByTime(600));
    const start = result.current.fen;
    await act(() => result.current.onMove('h1h2'));
    expect(result.current.feedback.kind).toBe('wrong');
    expect(result.current.fen).not.toBe(start);
    expect(result.current.busy).toBe(true);
    await act(() => jest.advanceTimersByTime(700));
    expect(result.current.fen).toBe(start);
    expect(result.current.busy).toBe(false);
    await act(() => result.current.onMove('h1h3'));
    expect(onFirstMistake).toHaveBeenCalledTimes(1);
  });

  it('plays the opponent reply after a correct move', async () => {
    const { result } = await setup(MATE_IN_2);
    await act(() => jest.advanceTimersByTime(600));
    await act(() => result.current.onMove('d1d8'));
    expect(result.current.busy).toBe(true);
    await act(() => jest.advanceTimersByTime(500));
    expect(result.current.busy).toBe(false);
    expect(result.current.lastMove).toEqual({ from: 'c8', to: 'd8' });
    await act(() => result.current.onMove('g5d8'));
    expect(result.current.feedback.kind).toBe('solved');
  });

  // Rush flow: a mistake moves on to the next puzzle shortly after.
  it('starts the next puzzle cleanly when switched mid wrong-move flash', async () => {
    const { result, rerender } = await setup(MATE_IN_2);
    await act(() => jest.advanceTimersByTime(600));
    await act(() => result.current.onMove('h1h2'));
    await act(() => jest.advanceTimersByTime(300));
    await rerender({ p: MATE_IN_1 });
    await act(() => jest.advanceTimersByTime(600));
    expect(result.current.busy).toBe(false);
    expect(result.current.feedback.kind).toBe('idle');
    expect(result.current.fen).toBe(preparePuzzle(MATE_IN_1).startFen);
    await act(() => result.current.onMove('c4g8'));
    expect(result.current.finished).toBe(true);
  });

  it('starts the next puzzle cleanly when switched after the flash', async () => {
    const { result, rerender } = await setup(MATE_IN_2);
    await act(() => jest.advanceTimersByTime(600));
    await act(() => result.current.onMove('h1h2'));
    await act(() => jest.advanceTimersByTime(800));
    await rerender({ p: MATE_IN_1 });
    await act(() => jest.advanceTimersByTime(600));
    expect(result.current.busy).toBe(false);
    expect(result.current.fen).toBe(preparePuzzle(MATE_IN_1).startFen);
  });

  it('reveals the solution move by move', async () => {
    const { result } = await setup(MATE_IN_2);
    await act(() => jest.advanceTimersByTime(600));
    await act(() => result.current.reveal());
    expect(result.current.feedback.kind).toBe('revealed');
    await act(() => jest.advanceTimersByTime(3000));
    expect(result.current.state?.phase).toBe('failedReveal');
    expect(result.current.lastMove).toEqual({ from: 'g5', to: 'd8' });
  });
});
