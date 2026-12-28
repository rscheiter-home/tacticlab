import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { THEME_CATEGORIES } from '../domain/themes';
import { useApp } from '../state/AppContext';
import { Button, Card, Screen, SectionTitle, Segmented, T } from '../ui/components';
import { radius, space } from '../ui/theme';

const PRESETS = [
  { key: 'easy', label: 'Easy', offset: [-500, -200] },
  { key: 'level', label: 'My level', offset: [-150, 150] },
  { key: 'hard', label: 'Hard', offset: [150, 450] },
  { key: 'any', label: 'Any', offset: null },
] as const;

type PresetKey = (typeof PRESETS)[number]['key'];

const CHIP_THEMES = THEME_CATEGORIES.filter((c) => c.group === 'motif' || c.group === 'mate' || c.group === 'phase');

export default function CustomScreen() {
  const { trainer, player, colors: c } = useApp();
  const [preset, setPreset] = useState<PresetKey>('level');
  const [themes, setThemes] = useState<string[]>([]);
  const [length, setLength] = useState<number>(10);
  const [matching, setMatching] = useState<number | null>(null);

  const p = PRESETS.find((x) => x.key === preset)!;
  const r = Math.round(player.rating / 50) * 50;
  const min = p.offset ? Math.max(400, r + p.offset[0]) : 400;
  const max = p.offset ? Math.min(3200, r + p.offset[1]) : 3200;

  useEffect(() => {
    let alive = true;
    void trainer.puzzles.countMatching(min, max, themes).then((n) => {
      if (alive) setMatching(n);
    });
    return () => {
      alive = false;
    };
  }, [trainer, min, max, themes]);

  const toggle = (k: string) => setThemes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));

  const start = () => {
    router.replace({
      pathname: '/session',
      params: { mode: 'custom', min: String(min), max: String(max), themes: themes.join(','), length: String(length) },
    });
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T variant="title">Custom session</T>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
        </Pressable>
      </View>

      <SectionTitle>Difficulty</SectionTitle>
      <Segmented options={PRESETS.map((x) => ({ value: x.key, label: x.label }))} value={preset} onChange={setPreset} />
      <T variant="caption" muted style={{ marginTop: space.sm }}>
        Puzzles rated {min} to {max}
      </T>

      <SectionTitle>Number of puzzles</SectionTitle>
      <Segmented
        options={[
          { value: 5, label: '5' },
          { value: 10, label: '10' },
          { value: 20, label: '20' },
          { value: 30, label: '30' },
        ]}
        value={length}
        onChange={setLength}
      />

      <SectionTitle>Themes {themes.length > 0 ? `(${themes.length})` : '(all)'}</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {CHIP_THEMES.map((cat) => {
          const on = themes.includes(cat.key);
          return (
            <Pressable
              key={cat.key}
              onPress={() => toggle(cat.key)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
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
                {cat.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      <Card style={{ marginTop: space.xl, alignItems: 'center' }}>
        <T muted>{matching === null ? ' ' : `${matching.toLocaleString()} puzzles fit your choices`}</T>
      </Card>
      <Button
        title="Start session"
        onPress={start}
        disabled={matching === 0}
        style={{ marginTop: space.md }}
        testID="start-custom"
      />
    </Screen>
  );
}
