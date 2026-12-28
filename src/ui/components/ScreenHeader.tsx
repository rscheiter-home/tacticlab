import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '../../state/AppContext';
import { TabIcon } from '../icons';
import { space } from '../theme';
import { T } from './index';

/** Title of a tab, with Settings one tap away on every one of them. */
export function TabHeader({ title, children }: { title: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <T variant="display" style={{ flex: 1 }}>
        {title}
      </T>
      {children}
      <Pressable
        onPress={() => router.push('/settings')}
        accessibilityRole="button"
        accessibilityLabel="Settings"
        testID="open-settings"
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          marginRight: -space.sm,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <TabIcon name="settings" color={c.textMuted} size={26} />
      </Pressable>
    </View>
  );
}

/** Title of a screen opened on top of the tabs. */
export function BackHeader({ title }: { title: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        testID="go-back"
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          marginLeft: -space.md,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text style={{ fontSize: 32, lineHeight: 36, color: c.text }}>‹</Text>
      </Pressable>
      <T variant="display" style={{ flex: 1 }}>
        {title}
      </T>
    </View>
  );
}
