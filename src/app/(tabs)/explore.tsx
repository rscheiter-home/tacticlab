import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import type { ThemeStat } from '../../data/progressRepo';
import { expandTags } from '../../data/puzzleRepo';
import { smoothedAccuracy } from '../../domain/stats';
import { GROUP_LABELS, THEME_CATEGORIES, type ThemeCategory, type ThemeGroup } from '../../domain/themes';
import { useApp } from '../../state/AppContext';
import { Card, Divider, ProgressBar, Row, Screen, SectionTitle, T } from '../../ui/components';
import { space } from '../../ui/theme';

const GROUP_ORDER: ThemeGroup[] = ['motif', 'mate', 'phase', 'goal', 'length'];

export default function ExploreScreen() {
  const { trainer, colors: c, dataVersion } = useApp();
  const [available, setAvailable] = useState<Map<string, number> | null>(null);
  const [stats, setStats] = useState<Map<string, ThemeStat>>(new Map());

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const [counts, s] = await Promise.all([trainer.puzzles.themeCounts(), trainer.progress.themeStats()]);
        if (!alive) return;
        const byTag = new Map(counts.map((t) => [t.theme, t.count]));
        // Category availability is derived from the actual dataset.
        const avail = new Map<string, number>();
        for (const cat of THEME_CATEGORIES) {
          const n = Math.max(0, ...expandTags([cat.key]).map((t) => byTag.get(t) ?? 0));
          if (n > 0) avail.set(cat.key, n);
        }
        setAvailable(avail);
        setStats(new Map(s.map((x) => [x.theme, x])));
      })();
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trainer, dataVersion]),
  );

  const start = (cat: ThemeCategory) =>
    router.push({ pathname: '/session', params: { mode: 'theme', theme: cat.key } });

  return (
    <Screen>
      <T variant="display">Explore</T>
      <T muted style={{ marginTop: 2 }}>
        Practise a single theme, or build your own session.
      </T>

      <Card
        onPress={() => router.push('/custom')}
        style={{ marginTop: space.xl, flexDirection: 'row', alignItems: 'center' }}
        accessibilityLabel="Create a custom session"
        testID="open-custom"
      >
        <View style={{ flex: 1 }}>
          <T variant="heading">Custom session</T>
          <T variant="caption" muted style={{ marginTop: 2 }}>
            Choose difficulty, themes and length.
          </T>
        </View>
        <T variant="heading" color={c.accent}>
          ›
        </T>
      </Card>

      {available &&
        GROUP_ORDER.map((g) => {
          const cats = THEME_CATEGORIES.filter((cat) => cat.group === g && available.has(cat.key));
          if (cats.length === 0) return null;
          return (
            <View key={g}>
              <SectionTitle>{GROUP_LABELS[g]}</SectionTitle>
              <Card style={{ paddingVertical: space.xs }}>
                {cats.map((cat, i) => {
                  const st = stats.get(cat.key);
                  const acc = st && st.attempts > 0 ? smoothedAccuracy(st.solved, st.attempts) : null;
                  return (
                    <View key={cat.key}>
                      {i > 0 && <Divider />}
                      <Row
                        title={cat.label}
                        subtitle={
                          st && st.attempts > 0
                            ? `${st.solved}/${st.attempts} solved · ${available.get(cat.key)!.toLocaleString()} puzzles`
                            : cat.description
                        }
                        onPress={() => start(cat)}
                        testID={`theme-${cat.key}`}
                        right={
                          acc !== null ? (
                            <View style={{ width: 54 }}>
                              <ProgressBar
                                value={acc}
                                color={acc < 0.5 ? c.danger : acc < 0.7 ? c.warning : c.success}
                              />
                            </View>
                          ) : undefined
                        }
                      />
                    </View>
                  );
                })}
              </Card>
            </View>
          );
        })}
    </Screen>
  );
}
