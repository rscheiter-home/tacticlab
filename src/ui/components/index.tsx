import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '../../state/AppContext';
import { CONTENT_MAX } from '../layout';
import { radius, space, type } from '../theme';

export function Screen({
  children,
  scroll = true,
  padded = true,
  sheet = false,
  stacked = false,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Shown as a modal card. On iOS it starts below the status bar, which the insets do not know. */
  sheet?: boolean;
  /** Opened on top of the tabs, so no tab bar keeps the content above the system's bottom edge. */
  stacked?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const content = [
    {
      paddingTop: sheet && Platform.OS === 'ios' ? space.xl : insets.top + space.md,
      paddingHorizontal: padded ? space.lg : 0,
      paddingBottom: space.xxl + (stacked ? insets.bottom : 0),
      width: '100%' as const,
      maxWidth: CONTENT_MAX,
      alignSelf: 'center' as const,
    },
    style,
  ];
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={[{ flex: 1 }, content]}>{children}</View>
      </View>
    );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={content}>
      {children}
    </ScrollView>
  );
}

export function T({
  children,
  variant = 'body',
  muted,
  color,
  style,
  numberOfLines,
  center,
  testID,
}: {
  children: ReactNode;
  testID?: string;
  variant?: keyof typeof type;
  muted?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  center?: boolean;
}) {
  const c = useColors();
  const base = type[variant] as TextStyle;
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      style={[base, { color: color ?? (muted ? c.textMuted : c.text) }, center && { textAlign: 'center' }, style]}
    >
      {children}
    </Text>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const c = useColors();
  const base: ViewStyle = {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [base, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }, style]}
    >
      {children}
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  compact,
  testID,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const bg = {
    primary: c.accent,
    secondary: c.surfaceAlt,
    ghost: 'transparent',
    danger: c.dangerSoft,
  }[variant];
  const fg = { primary: c.accentText, secondary: c.text, ghost: c.accent, danger: c.danger }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.md,
          paddingVertical: compact ? space.sm : space.md + 2,
          paddingHorizontal: compact ? space.md : space.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
          minHeight: 44,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <Text style={[compact ? type.caption : type.bodyStrong, { color: fg }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  label,
  glyph,
  onPress,
  active,
  disabled,
  testID,
}: {
  label: string;
  glyph: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => ({
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 60,
        paddingVertical: space.sm,
        borderRadius: radius.md,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ fontSize: 22, color: active ? c.accent : c.text }}>{glyph}</Text>
      <Text style={[type.caption, { color: active ? c.accent : c.textMuted, marginTop: 2, fontSize: 11 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<V extends string | number>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  testID?: string;
}) {
  const c = useColors();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: radius.md, padding: 3 }}
    >
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            style={{
              flex: 1,
              paddingVertical: space.sm,
              borderRadius: radius.sm + 1,
              alignItems: 'center',
              backgroundColor: sel ? c.surface : 'transparent',
              shadowColor: '#000',
              shadowOpacity: sel ? 0.08 : 0,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text style={[type.caption, { color: sel ? c.text : c.textMuted, fontWeight: sel ? '600' : '500' }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({
  title,
  subtitle,
  right,
  chevron = !right,
  onPress,
  testID,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  /** The arrow of a row that opens something. By default only when nothing else is on the right. */
  chevron?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const c = useColors();
  const inner = (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md, minHeight: 48 }}
    >
      <View style={{ flex: 1 }}>
        <T variant="body">{title}</T>
        {subtitle ? (
          <T variant="caption" muted style={{ marginTop: 2 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
      {onPress && chevron ? <Text style={{ color: c.textMuted, fontSize: 18 }}>›</Text> : null}
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => pressed && { opacity: 0.6 }}
    >
      {inner}
    </Pressable>
  );
}

export function SwitchRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const c = useColors();
  return (
    <Row
      title={title}
      subtitle={subtitle}
      right={
        <Switch value={value} onValueChange={onChange} trackColor={{ true: c.accent }} accessibilityLabel={title} />
      }
    />
  );
}

export function Divider() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <T variant="overline" muted style={[{ marginTop: space.xl, marginBottom: space.sm }, style]}>
      {children}
    </T>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T variant="number" numberOfLines={1}>
        {value}
      </T>
      <T variant="caption" muted numberOfLines={1}>
        {label}
      </T>
      {hint ? (
        <T variant="caption" muted style={{ fontSize: 11 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function EmptyState({
  glyph,
  title,
  message,
  action,
}: {
  glyph: string;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg, gap: space.sm }}>
      <Text style={{ fontSize: 40 }}>{glyph}</Text>
      <T variant="heading" center>
        {title}
      </T>
      <T muted center>
        {message}
      </T>
      {action ? <View style={{ marginTop: space.md, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const c = useColors();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.max(0, Math.min(1, value)) * 100}%`,
          height: '100%',
          backgroundColor: color ?? c.accent,
          borderRadius: 3,
        }}
      />
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator color={c.accent} />
    </View>
  );
}
