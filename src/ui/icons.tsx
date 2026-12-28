import type { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

/** Minimal stroke icons drawn for TacticLab (no icon-font dependency). */

type IconName = 'train' | 'play' | 'review' | 'progress' | 'settings';

export function TabIcon({ name, color, size = 24 }: { name: IconName; color: ColorValue; size?: number }) {
  const p = {
    stroke: color,
    strokeWidth: 1.8,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'train' && (
        <>
          <Circle cx="12" cy="12" r="8.5" {...p} />
          <Circle cx="12" cy="12" r="4.5" {...p} />
          <Circle cx="12" cy="12" r="1.2" fill={color} />
        </>
      )}
      {name === 'play' && (
        <>
          <Circle cx="12" cy="6.8" r="3.1" {...p} />
          <Path d="M9 10h6M10.3 10c0 3.2-.9 5.2-2.8 7h9c-1.9-1.8-2.8-3.8-2.8-7" {...p} />
          <Path d="M6.5 20.3h11" {...p} />
        </>
      )}
      {name === 'review' && (
        <>
          <Path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L19.5 9" {...p} />
          <Path d="M19.5 4.5V9H15" {...p} />
          <Path d="M19.5 12a7.5 7.5 0 0 1-13 5.1L4.5 15" {...p} />
          <Path d="M4.5 19.5V15H9" {...p} />
        </>
      )}
      {name === 'progress' && (
        <>
          <Path d="M4 19.5h16" {...p} />
          <Path d="M5 15.5l4.5-4.5 3.5 3 6-6.5" {...p} />
          <Path d="M15 7.5h4v4" {...p} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Path
            d="M18.18 10.34L20.79 10.61L20.79 13.39L18.18 13.66L17.54 15.20L19.20 17.23L17.23 19.20L15.20 17.54L13.66 18.18L13.39 20.79L10.61 20.79L10.34 18.18L8.80 17.54L6.77 19.20L4.80 17.23L6.46 15.20L5.82 13.66L3.21 13.39L3.21 10.61L5.82 10.34L6.46 8.80L4.80 6.77L6.77 4.80L8.80 6.46L10.34 5.82L10.61 3.21L13.39 3.21L13.66 5.82L15.20 6.46L17.23 4.80L19.20 6.77L17.54 8.80Z"
            {...p}
          />
          <Circle cx="12" cy="12" r="2.8" {...p} />
        </>
      )}
    </Svg>
  );
}
