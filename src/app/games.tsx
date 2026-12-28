import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { filterGames, NO_FILTER, STRENGTH_BANDS, type GameFilter, type GameListItem } from '../domain/game/gameStats';
import { useApp } from '../state/AppContext';
import { Button, Divider, EmptyState, Loading, SectionTitle, T } from '../ui/components';
import { Chips } from '../ui/components/Chips';
import { Sheet } from '../ui/components/Sheet';
import { GameRow } from '../ui/game/GameRow';
import { CONTENT_MAX } from '../ui/layout';
import { space } from '../ui/theme';

/** Chips need plain values; `any` stands for "no restriction". */
const ANY = 'any';

const column = { width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', paddingHorizontal: space.lg } as const;

export default function GamesScreen() {
  const { games, colors: c, dataVersion } = useApp();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<GameListItem[] | null>(null);
  const [filter, setFilter] = useState<GameFilter>(NO_FILTER);
  const [open, setOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void games.repo.list('finished').then((g) => alive && setItems(g));
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [games, dataVersion]),
  );
  const shown = useMemo(() => filterGames(items ?? [], filter), [items, filter]);
  const active = Object.values(filter).filter((v) => v !== null).length;
  if (!items) return <Loading />;

  const set = (patch: Partial<GameFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const group = <K extends keyof GameFilter>(
    title: string,
    key: K,
    options: { value: string; label: string; to: GameFilter[K] }[],
  ) => (
    <View key={key}>
      <SectionTitle style={{ marginTop: space.lg }}>{title}</SectionTitle>
      <Chips
        options={[{ value: ANY, label: 'All' }, ...options]}
        value={options.find((o) => o.to === filter[key])?.value ?? ANY}
        onChange={(v) => set({ [key]: options.find((o) => o.value === v)?.to ?? null })}
        testID={`filter-${key}`}
      />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + space.md }}>
      <View style={[column, { flexDirection: 'row', alignItems: 'center', gap: space.md }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="close-games"
        >
          <Text style={{ fontSize: 26, color: c.text }}>‹</Text>
        </Pressable>
        <T variant="title" style={{ flex: 1 }}>
          Game history
        </T>
        <Button
          title={active ? `Filter (${active})` : 'Filter'}
          variant={active ? 'primary' : 'secondary'}
          compact
          onPress={() => setOpen(true)}
          testID="open-filter"
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(g) => String(g.id)}
        contentContainerStyle={[column, { paddingBottom: insets.bottom + space.xxl }]}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <>
            {items.length > 0 && (
              <T variant="caption" muted style={{ paddingVertical: space.sm }} testID="game-count">
                {shown.length === items.length ? `${items.length} games` : `${shown.length} of ${items.length} games`}
              </T>
            )}
          </>
        }
        ListEmptyComponent={
          items.length ? (
            <EmptyState
              glyph="♟"
              title="No games fit this filter"
              message="Remove a filter to see more games."
              action={<Button title="Clear filter" variant="secondary" onPress={() => setFilter(NO_FILTER)} />}
            />
          ) : (
            <EmptyState glyph="♟" title="No games yet" message="Finished and imported games appear here." />
          )
        }
        renderItem={({ item }) => (
          <GameRow
            game={item}
            onPress={() => router.push({ pathname: '/game-review', params: { id: String(item.id) } })}
          />
        )}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Filter games">
        {group('Result', 'outcome', [
          { value: 'win', label: 'Wins', to: 'win' },
          { value: 'draw', label: 'Draws', to: 'draw' },
          { value: 'loss', label: 'Losses', to: 'loss' },
        ])}
        {group('Rating', 'rated', [
          { value: 'rated', label: 'Rated', to: true },
          { value: 'unrated', label: 'Unrated', to: false },
        ])}
        {group('Your color', 'color', [
          { value: 'w', label: 'White', to: 'w' },
          { value: 'b', label: 'Black', to: 'b' },
        ])}
        {group('Mode', 'mode', [
          { value: 'rated', label: 'Rated', to: 'rated' },
          { value: 'friendly', label: 'Friendly', to: 'friendly' },
          { value: 'assisted', label: 'Assisted', to: 'assisted' },
          { value: 'import', label: 'Imported', to: 'import' },
        ])}
        {group(
          'Opponent strength',
          'strength',
          STRENGTH_BANDS.map((b) => ({ value: b.key, label: b.label, to: b.key })),
        )}
        {group('Analysis', 'analyzed', [
          { value: 'yes', label: 'Analyzed', to: true },
          { value: 'no', label: 'Not analyzed', to: false },
        ])}
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xl }}>
          <Button title="Clear" variant="secondary" style={{ flex: 1 }} onPress={() => setFilter(NO_FILTER)} />
          <Button
            title={`Show ${shown.length}`}
            style={{ flex: 1 }}
            onPress={() => setOpen(false)}
            testID="apply-filter"
          />
        </View>
      </Sheet>
    </View>
  );
}
