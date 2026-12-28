import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { APP_NAME } from '../config';
import { STARTING_LEVELS } from '../domain/rating';
import { useApp } from '../state/AppContext';
import { Button, Screen, T } from '../ui/components';
import { radius, space } from '../ui/theme';

export default function Onboarding() {
  const { trainer, refreshPlayer, colors: c } = useApp();
  const [choice, setChoice] = useState<number>(1);
  const [saving, setSaving] = useState(false);

  const start = async () => {
    setSaving(true);
    await trainer.completeOnboarding(STARTING_LEVELS[choice]!.rating);
    await refreshPlayer();
    router.replace('/');
  };

  return (
    <Screen>
      <View style={{ marginTop: space.xxl }}>
        <T variant="display">Welcome to {APP_NAME}</T>
        <T muted style={{ marginTop: space.sm }}>
          Train your chess tactics with 50,000 puzzles from Lichess. Works offline, without an account or ads.
        </T>
      </View>
      <T variant="heading" style={{ marginTop: space.xxl, marginBottom: space.md }}>
        How strong are you?
      </T>
      <View style={{ gap: space.sm }}>
        {STARTING_LEVELS.map((lvl, i) => {
          const sel = i === choice;
          return (
            <Pressable
              key={lvl.label}
              onPress={() => setChoice(i)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              testID={`level-${i}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: space.lg,
                borderRadius: radius.md,
                borderWidth: sel ? 2 : 1,
                borderColor: sel ? c.accent : c.border,
                backgroundColor: sel ? c.accentSoft : c.surface,
              }}
            >
              <T variant="bodyStrong">{lvl.label}</T>
              <T muted style={{ fontVariant: ['tabular-nums'] }}>
                ~{lvl.rating}
              </T>
            </Pressable>
          );
        })}
      </View>
      <T variant="caption" muted style={{ marginTop: space.md }}>
        The number is the puzzle rating you start with. It adjusts quickly as you solve.
      </T>
      <Button
        title="Start training"
        onPress={start}
        loading={saving}
        style={{ marginTop: space.xl }}
        testID="onboarding-start"
      />
    </Screen>
  );
}
