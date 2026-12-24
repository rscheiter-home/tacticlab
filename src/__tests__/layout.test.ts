import { boardSizeFor, gutter, layoutKind } from '../ui/layout';

const size = (width: number, height: number, phone = 300) =>
  boardSizeFor({ width, height, phone, chrome: 240, share: 0.54 });

describe('layoutKind', () => {
  it.each([
    ['iPhone SE', 375, 667, 'phone'],
    ['iPhone 17 Pro Max', 440, 956, 'phone'],
    ['a phone on its side', 956, 440, 'phone'],
    ['iPad mini', 744, 1133, 'tall'],
    ['iPad mini on its side', 1133, 744, 'wide'],
    ['iPad Pro 13', 1032, 1376, 'tall'],
    ['iPad Pro 13 on its side', 1376, 1032, 'wide'],
    ['a narrow iPad window', 375, 1032, 'phone'],
    ['half of an iPad on its side', 688, 1032, 'tall'],
  ])('%s', (_, w, h, kind) => {
    expect(layoutKind(w, h)).toBe(kind);
  });
});

describe('boardSizeFor', () => {
  it('leaves phones as they are, apart from whole squares', () => {
    expect(size(393, 852, 361)).toBe(360);
  });

  it('gives whole squares that fit on every tablet', () => {
    for (const [w, h] of [
      [744, 1133],
      [834, 1210],
      [1032, 1376],
      [688, 1032],
    ] as const) {
      const tall = size(w, h);
      const wide = size(h, w);
      expect(tall % 8).toBe(0);
      expect(tall).toBeLessThanOrEqual(w - 64);
      expect(wide % 8).toBe(0);
      if (layoutKind(h, w) === 'wide') {
        expect(wide).toBeLessThanOrEqual(w - 240);
        // Room for a readable panel beside the board.
        expect(h - wide).toBeGreaterThan(360);
      }
    }
  });

  it('is clearly larger on a tablet than on a phone', () => {
    expect(size(1032, 1376)).toBeGreaterThan(700);
    expect(size(1376, 1032)).toBeGreaterThan(700);
  });
});

it('keeps the buttons of a bar together on a wide screen only', () => {
  expect(gutter(393, 8)).toBe(8);
  expect(gutter(1100, 8)).toBe(200);
});
