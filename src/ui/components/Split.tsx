import type { ReactNode } from 'react';
import { View } from 'react-native';

import { CONTENT_MAX, type LayoutKind } from '../layout';

/**
 * A board and what belongs to it. On a phone and a tall tablet the panels are under the board, on a wide
 * tablet beside it. The element tree is the same in all of them, so turning the device keeps the state.
 */
export function Split({
  kind,
  boardWidth,
  board,
  fill = false,
  children,
}: {
  kind: LayoutKind;
  /** Width of the board with its evaluation bar. */
  boardWidth: number;
  board: ReactNode;
  /** The panels take all the height that is left, for screens whose panel scrolls. */
  fill?: boolean;
  children?: ReactNode;
}) {
  const wide = kind === 'wide';
  return (
    <View
      style={{ flex: 1, flexDirection: wide ? 'row' : 'column', justifyContent: wide || !fill ? 'center' : undefined }}
    >
      <View
        style={
          kind === 'phone'
            ? undefined
            : { width: boardWidth, alignSelf: 'center', marginLeft: wide ? 24 : 0, justifyContent: 'center' }
        }
      >
        {board}
      </View>
      <View
        style={[
          (fill || wide) && { flex: 1 },
          kind !== 'phone' && { width: '100%', maxWidth: wide ? 560 : CONTENT_MAX },
          kind === 'tall' && { alignSelf: 'center' },
          wide && !fill && { justifyContent: 'center' },
        ]}
      >
        {children}
      </View>
    </View>
  );
}
