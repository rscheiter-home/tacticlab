import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { customTime, sameTime, TIME_PRESETS, timeLabel } from '../domain/game/clock';
import type { GameMode } from '../domain/game/game';
import { ratingPreview, signed } from '../domain/game/gameRating';
import {
  clampStrength,
  ENGINE_MIN_ELO,
  matchup,
  MATCHUP_LABEL,
  MAX_STRENGTH,
  MIN_STRENGTH,
  recommendedStrength,
  STRENGTH_PRESETS,
  STRENGTH_STEP,
} from '../domain/game/strength';
import { STARTING_LEVELS } from '../domain/rating';
import type { GamePlayer, GamePrefs } from '../services/games';
import { useApp } from '../state/AppContext';
import { Button, Card, Loading, Screen, SectionTitle, Segmented, SwitchRow, T } from '../ui/components';
import { Chips } from '../ui/components/Chips';
import { useStartGame } from '../ui/game/useStartGame';
import { CONTENT_MAX } from '../ui/layout';
import { space } from '../ui/theme';

const MODE_TEXT: Record<GameMode, string> = {
  rated: 'Counts for your gameplay rating. No hints, no engine scores, no taking back moves.',
  friendly: 'Does not change your rating. You can take back moves and show the evaluation bar.',
  assisted: 'Does not change your rating. Like friendly, plus hints and arrows for the best move.',
};

const LEVELS = ['New to chess', 'Casual player', 'Club player', 'Strong club player', 'Expert'];

export default function GameSetupScreen() {
  const { games } = useApp();
  const [loaded, setLoaded] = useState<{ prefs: GamePrefs; player: GamePlayer } | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([games.prefs(), games.player()]).then(([prefs, player]) => {
      if (alive) setLoaded({ prefs, player });
    });
    return () => {
      alive = false;
    };
  }, [games]);
  return loaded ? <Setup {...loaded} /> : <Loading />;
}

function Setup({ prefs: initial, player }: { prefs: GamePrefs; player: GamePlayer }) {
  const { games, colors: c } = useApp();
  const insets = useSafeAreaInsets();
  const start = useStartGame('replace');
  const [prefs, setPrefs] = useState(initial);
  /** Only while the one-time starting estimate is open. */
  const [level, setLevel] = useState(player.rating);
  const rating = player.needsStart ? level : player.rating;
  const set = (patch: Partial<GamePrefs>) => setPrefs((p) => ({ ...p, ...patch }));

  const recommended = recommendedStrength(rating);
  const strength = prefs.strength ?? recommended;
  const setStrength = (n: number) => {
    const s = clampStrength(n);
    set({ strength: s === recommended ? null : s });
  };
  const m = matchup(strength, rating);
  const preview = ratingPreview(rating, strength, player.ratedGames);

  const preset = TIME_PRESETS.findIndex((p) => sameTime(p.tc, prefs.timeControl));
  const tc = prefs.timeControl;
  const [custom, setCustom] = useState(preset < 0);
  const minutes = tc ? tc.initialMs / 60_000 : 10;
  const increment = tc ? tc.incrementMs / 1000 : 0;

  const go = async () => {
    if (player.needsStart && prefs.mode === 'rated') await games.setStartRating(level);
    await games.savePrefs(prefs);
    // This screen is a modal on top of Play; the game replaces it.
    await start(prefs);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen sheet>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T variant="title">New game</T>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
          </Pressable>
        </View>

        <SectionTitle>Mode</SectionTitle>
        <Segmented<GameMode>
          options={[
            { value: 'rated', label: 'Rated' },
            { value: 'friendly', label: 'Friendly' },
            { value: 'assisted', label: 'Assisted' },
          ]}
          value={prefs.mode}
          onChange={(mode) => set({ mode })}
          testID="mode"
        />
        <T variant="caption" muted style={{ marginTop: space.sm }}>
          {MODE_TEXT[prefs.mode]}
        </T>

        {player.needsStart && prefs.mode === 'rated' && (
          <>
            <SectionTitle>Your level</SectionTitle>
            <Chips
              options={STARTING_LEVELS.map((l, i) => ({
                value: l.rating as number,
                label: `${LEVELS[i]} (${l.rating})`,
              }))}
              value={level}
              onChange={setLevel}
              testID="start-level"
            />
            <T variant="caption" muted style={{ marginTop: space.sm }}>
              A first estimate for your gameplay rating. You choose it once; after that your games decide.
            </T>
          </>
        )}

        <SectionTitle>Opponent</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Step
              label="Weaker"
              glyph="−"
              onPress={() => setStrength(strength - STRENGTH_STEP * 2)}
              disabled={strength <= MIN_STRENGTH}
            />
            <View style={{ alignItems: 'center' }}>
              <T variant="display" style={{ fontVariant: ['tabular-nums'] }} testID="strength">
                {strength}
              </T>
              <T
                variant="caption"
                color={m === 'even' ? c.success : m === 'harder' || m === 'muchHarder' ? c.warning : c.textMuted}
              >
                {MATCHUP_LABEL[m]}
              </T>
            </View>
            <Step
              label="Stronger"
              glyph="+"
              onPress={() => setStrength(strength + STRENGTH_STEP * 2)}
              disabled={strength >= MAX_STRENGTH}
            />
          </View>
          <View style={{ marginTop: space.md }}>
            <Chips
              options={STRENGTH_PRESETS.map((p) => ({ value: p.strength as number, label: p.label }))}
              value={strength}
              onChange={setStrength}
              testID="strength-presets"
            />
          </View>
          <T variant="caption" muted style={{ marginTop: space.md }}>
            The approximate rating of the computer{strength < ENGINE_MIN_ELO ? ', less exact below 1320' : ''}. Your
            gameplay rating is {rating}
            {player.provisional ? ' (provisional)' : ''}.
          </T>
          {strength !== recommended && (
            <Button
              title={`Reset to recommended (${recommended})`}
              variant="ghost"
              compact
              onPress={() => set({ strength: null })}
              testID="reset-strength"
            />
          )}
        </Card>
        {prefs.mode === 'rated' && (
          <>
            <T variant="caption" muted center style={{ marginTop: space.md }}>
              How this game would change your gameplay rating
            </T>
            <View style={{ flexDirection: 'row', marginTop: space.sm }} testID="rating-preview">
              {(['win', 'draw', 'loss'] as const).map((o) => (
                <View key={o} style={{ flex: 1, alignItems: 'center' }}>
                  <T
                    variant="bodyStrong"
                    color={preview[o] > 0 ? c.success : preview[o] < 0 ? c.danger : c.textMuted}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {signed(preview[o])}
                  </T>
                  <T variant="caption" muted>
                    {o === 'win' ? 'Win' : o === 'draw' ? 'Draw' : 'Loss'}
                  </T>
                </View>
              ))}
            </View>
          </>
        )}

        <SectionTitle>Your color</SectionTitle>
        <Segmented
          options={[
            { value: 'w', label: 'White' },
            { value: 'random', label: 'Random' },
            { value: 'b', label: 'Black' },
          ]}
          value={prefs.color}
          onChange={(color) => set({ color })}
          testID="color"
        />

        <SectionTitle>Time</SectionTitle>
        <Chips
          options={[...TIME_PRESETS.map((p, i) => ({ value: i, label: p.label })), { value: -1, label: 'Custom' }]}
          value={custom ? -1 : preset}
          onChange={(i) => {
            setCustom(i < 0);
            set({ timeControl: i < 0 ? (tc ?? customTime(10)) : TIME_PRESETS[i]!.tc });
          }}
          testID="time"
        />
        <T variant="caption" muted style={{ marginTop: space.sm }}>
          {tc
            ? `${tc.initialMs / 60000} minutes for each player${tc.incrementMs ? `, plus ${tc.incrementMs / 1000} seconds after every move` : ' for the whole game'}.`
            : 'Neither player has a clock.'}
        </T>
        {custom && (
          <Card style={{ marginTop: space.md, gap: space.md }}>
            <Counter
              label="Minutes per player"
              value={minutes}
              min={1}
              max={180}
              step={minutes >= 30 ? 5 : 1}
              onChange={(v) => set({ timeControl: customTime(v, increment) })}
            />
            <Counter
              label="Seconds added per move"
              value={increment}
              min={0}
              max={60}
              step={increment >= 10 ? 5 : 1}
              onChange={(v) => set({ timeControl: customTime(minutes, v) })}
            />
          </Card>
        )}

        {prefs.mode !== 'rated' && (
          <Card style={{ marginTop: space.lg, paddingVertical: space.xs }}>
            <SwitchRow
              title="Evaluation bar"
              subtitle="Shows who is better, as the engine sees it"
              value={prefs.evalBar}
              onChange={(evalBar) => set({ evalBar })}
            />
            {prefs.mode === 'assisted' && (
              <SwitchRow
                title="Best-move arrows"
                subtitle="Shows the engine's move when it is your turn"
                value={prefs.arrows}
                onChange={(arrows) => set({ arrows })}
              />
            )}
          </Card>
        )}
      </Screen>
      {/* Always in view: with the last settings a new game needs no scrolling. */}
      <View
        style={{
          backgroundColor: c.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: c.border,
          paddingTop: space.md,
          paddingBottom: insets.bottom + space.md,
          paddingHorizontal: space.lg,
        }}
      >
        <Button
          title={`Start game · ${timeLabel(tc)}`}
          onPress={() => void go()}
          style={{ width: '100%', maxWidth: CONTENT_MAX - 2 * space.lg, alignSelf: 'center' }}
          testID="start-game"
        />
      </View>
    </View>
  );
}

function Step({
  label,
  glyph,
  onPress,
  disabled,
}: {
  label: string;
  glyph: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const { colors: c } = useApp();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.surfaceAlt,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ fontSize: 26, color: c.text, lineHeight: 30 }}>{glyph}</Text>
    </Pressable>
  );
}

function Counter({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <T style={{ flex: 1 }}>{label}</T>
      <Step
        label={`Less: ${label}`}
        glyph="−"
        onPress={() => onChange(Math.max(min, value - step))}
        disabled={value <= min}
      />
      <T variant="bodyStrong" center style={{ width: 36, fontVariant: ['tabular-nums'] }}>
        {value}
      </T>
      <Step
        label={`More: ${label}`}
        glyph="+"
        onPress={() => onChange(Math.min(max, value + step))}
        disabled={value >= max}
      />
    </View>
  );
}
