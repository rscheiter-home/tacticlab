import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Minimal stroke icons drawn for TacticLab (no icon-font dependency). */

type IconName = 'train' | 'play' | 'explore' | 'review' | 'progress' | 'settings';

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
      {name === 'explore' && (
        <>
          <Rect x="3.5" y="3.5" width="7" height="7" rx="1.5" {...p} />
          <Rect x="13.5" y="3.5" width="7" height="7" rx="1.5" {...p} />
          <Rect x="3.5" y="13.5" width="7" height="7" rx="1.5" {...p} />
          <Rect x="13.5" y="13.5" width="7" height="7" rx="1.5" {...p} />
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
          <Path d="M4 7h10M18 7h2M4 17h2M10 17h10" {...p} />
          <Circle cx="16" cy="7" r="2.2" {...p} />
          <Circle cx="8" cy="17" r="2.2" {...p} />
        </>
      )}
    </Svg>
  );
}
