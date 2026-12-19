import { Pressable, View } from 'react-native';

import { useColors } from '../../state/AppContext';
import { radius, space } from '../theme';
import { T } from '.';

/** Wrapping single-choice chips, for more options than a segmented control holds. */
export function Chips<V extends string | number>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { value: V; label: string }[];
  value: V | null;
  onChange: (v: V) => void;
  testID?: string;
}) {
  const c = useColors();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            hitSlop={4}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: on ? c.accent : c.border,
              backgroundColor: on ? c.accentSoft : c.surface,
            }}
          >
            <T variant="caption" color={on ? c.accent : c.text}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
