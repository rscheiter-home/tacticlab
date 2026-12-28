import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProvider, useApp, type BootState } from '../state/AppContext';
import { DARK, LIGHT, space, type } from '../ui/theme';

export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function BootScreen({ state, isDark }: { state: BootState; isDark: boolean }) {
  const c = isDark ? DARK : LIGHT;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, padding: space.xl }}>
      {state.status === 'error' ? (
        <>
          <Text style={[type.heading, { color: c.text, textAlign: 'center' }]}>TacticLab could not start</Text>
          <Text style={[type.body, { color: c.textMuted, textAlign: 'center', marginTop: space.sm }]}>
            {state.message}
          </Text>
          <Text style={[type.caption, { color: c.textMuted, textAlign: 'center', marginTop: space.lg }]}>
            Your progress has not been changed. Please restart the app.
          </Text>
        </>
      ) : (
        <ActivityIndicator color={c.accent} />
      )}
    </View>
  );
}

function Navigator() {
  const { colors, isDark } = useApp();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="themes" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="session" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="analysis" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="game" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="game-review" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="game-setup" options={{ presentation: 'modal' }} />
        <Stack.Screen name="import-game" options={{ presentation: 'modal' }} />
        <Stack.Screen name="rush" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="engine-license" options={{ presentation: 'modal' }} />
        <Stack.Screen name="custom" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const onBoot = useCallback((s: BootState) => {
    if (s.status !== 'loading') void SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return (
    <SafeAreaProvider>
      <AppProvider onBoot={onBoot} renderBoot={(s, dark) => <BootScreen state={s} isDark={dark} />}>
        <Navigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
