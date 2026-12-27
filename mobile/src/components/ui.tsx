import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type StyleProp,
  type ViewStyle,
  View
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii, shadow, spacing } from '../theme';
import { TONE_STYLES, type Tone } from '../utils/status';
import { initials } from '../utils/format';

export type IoniconName = keyof typeof Ionicons.glyphMap;

/* --------------------------------- text --------------------------------- */
export type TextVariant =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'italic'
  | 'body'
  | 'bodyMedium'
  | 'bodySemi'
  | 'small'
  | 'smallSemi'
  | 'caption'
  | 'button'
  | 'mono'
  | 'tiny';

const textStyles = StyleSheet.create({
  display: { fontFamily: fonts.serif, fontSize: 36, lineHeight: 42, color: colors.text },
  h1: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  h2: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.text },
  h3: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 24, color: colors.text },
  italic: { fontFamily: fonts.serifItalic, fontSize: 15, lineHeight: 22, color: colors.text },
  body: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 21, color: colors.text },
  bodyMedium: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 21, color: colors.text },
  bodySemi: { fontFamily: fonts.sansSemi, fontSize: 14, lineHeight: 21, color: colors.text },
  small: { fontFamily: fonts.sansMedium, fontSize: 12.5, lineHeight: 18, color: colors.textSoft },
  smallSemi: { fontFamily: fonts.sansSemi, fontSize: 12.5, lineHeight: 18, color: colors.text },
  caption: {
    fontFamily: fonts.sansBold,
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: colors.muted
  },
  button: { fontFamily: fonts.sansBold, fontSize: 14, lineHeight: 19, letterSpacing: 0.2, color: colors.text },
  mono: { fontFamily: fonts.sansSemi, fontSize: 13, lineHeight: 19, letterSpacing: 1.1, color: colors.text },
  tiny: { fontFamily: fonts.sansMedium, fontSize: 11, lineHeight: 15, color: colors.muted }
});

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: string;
  align?: TextStyle['textAlign'];
}

export function AppText({ variant = 'body', color, align, style, children, ...rest }: AppTextProps) {
  return (
    <Text
      {...rest}
      style={[textStyles[variant], color ? { color } : null, align ? { textAlign: align } : null, style]}
    >
      {children}
    </Text>
  );
}

/* -------------------------------- buttons ------------------------------- */
type ButtonVariant = 'primary' | 'gold' | 'ghost' | 'ghostLight' | 'danger' | 'soft' | 'success';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IoniconName;
  iconRight?: IoniconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.ink, fg: colors.onDark, border: colors.ink },
  gold: { bg: colors.gold, fg: colors.ink, border: colors.gold },
  ghost: { bg: 'transparent', fg: colors.text, border: colors.lineStrong },
  ghostLight: { bg: 'transparent', fg: colors.onDark, border: 'rgba(244, 239, 230, 0.28)' },
  danger: { bg: colors.danger, fg: colors.white, border: colors.danger },
  soft: { bg: colors.paperTint, fg: colors.text, border: colors.paperTint },
  success: { bg: colors.success, fg: colors.white, border: colors.success }
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = true,
  style
}: ButtonProps) {
  const palette = BUTTON_COLORS[variant];
  const isDisabled = disabled || loading;
  const height = size === 'sm' ? 38 : size === 'lg' ? 54 : 48;
  const iconSize = size === 'sm' ? 15 : 17;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          height,
          borderRadius: radii.pill,
          paddingHorizontal: size === 'sm' ? 14 : 20,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          backgroundColor: palette.bg,
          borderWidth: 1,
          borderColor: palette.border,
          opacity: isDisabled ? 0.5 : pressed ? 0.82 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start'
        },
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} style={{ marginRight: 8 }} />
      ) : icon ? (
        <Ionicons name={icon} size={iconSize} color={palette.fg} style={{ marginRight: 8 }} />
      ) : null}
      <AppText
        variant="button"
        color={palette.fg}
        style={{ fontSize: size === 'sm' ? 12.5 : 14 }}
        numberOfLines={1}
      >
        {label}
      </AppText>
      {iconRight && !loading ? (
        <Ionicons name={iconRight} size={iconSize} color={palette.fg} style={{ marginLeft: 8 }} />
      ) : null}
    </Pressable>
  );
}

interface IconButtonProps {
  name: IoniconName;
  onPress: () => void;
  tone?: 'light' | 'ghostLight' | 'soft' | 'gold';
  size?: number;
  iconSize?: number;
  badge?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  name,
  onPress,
  tone = 'ghostLight',
  size = 42,
  iconSize = 20,
  badge,
  accessibilityLabel,
  style
}: IconButtonProps) {
  const map = {
    light: { bg: colors.paper, fg: colors.text, border: colors.line },
    ghostLight: { bg: 'rgba(244, 239, 230, 0.08)', fg: colors.onDark, border: 'rgba(244, 239, 230, 0.18)' },
    soft: { bg: colors.paperTint, fg: colors.text, border: 'transparent' },
    gold: { bg: colors.gold, fg: colors.ink, border: colors.gold }
  };
  const palette = map[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || name}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.bg,
          borderWidth: 1,
          borderColor: palette.border,
          opacity: pressed ? 0.75 : 1
        },
        style
      ]}
    >
      <Ionicons name={name} size={iconSize} color={palette.fg} />
      {badge && badge > 0 ? (
        <View style={styles.iconBadge}>
          <AppText variant="tiny" color={colors.white} style={styles.iconBadgeText}>
            {badge > 99 ? '99+' : String(badge)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/* --------------------------------- cards -------------------------------- */
interface CardProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padded?: boolean;
}

export function Card({ children, style, onPress, padded = true }: CardProps) {
  const base = [styles.card, padded ? styles.cardPadded : null, style];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [base, pressed ? { opacity: 0.86, transform: [{ scale: 0.995 }] } : null]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

interface TonePillProps {
  label: string;
  tone?: Tone;
  icon?: IoniconName;
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
  textColor?: string;
}

export function TonePill({ label, tone = 'neutral', icon, style, textColor }: TonePillProps) {
  const palette = TONE_STYLES[tone];
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: radii.pill,
          backgroundColor: palette.bg
        },
        style
      ]}
    >
      {icon ? <Ionicons name={icon} size={12} color={textColor || palette.fg} style={{ marginRight: 4 }} /> : null}
      <AppText variant="tiny" color={textColor || palette.fg} style={{ fontFamily: fonts.sansBold, letterSpacing: 0.3 }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

export function Avatar({ name, size = 44, tone = 'ink' }: { name: string; size?: number; tone?: 'ink' | 'gold' | 'soft' }) {
  const palette =
    tone === 'ink'
      ? { bg: colors.ink, fg: colors.onDark }
      : tone === 'gold'
        ? { bg: colors.gold, fg: colors.ink }
        : { bg: colors.paperTint, fg: colors.text };
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: palette.bg,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <AppText style={{ fontFamily: fonts.sansBold, fontSize: size * 0.34, color: palette.fg }}>{initials(name)}</AppText>
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.line, marginVertical: spacing.md }, style]} />;
}

/* ------------------------------- form fields ----------------------------- */
interface FieldProps extends TextInputProps {
  label?: string;
  error?: string | null;
  hint?: string;
  dark?: boolean;
  right?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export function TextField({ label, error, hint, dark, right, containerStyle, style, multiline, ...rest }: FieldProps) {
  return (
    <View style={[{ marginBottom: spacing.md }, containerStyle]}>
      {label ? (
        <AppText variant="caption" color={dark ? colors.onDarkMuted : colors.muted} style={{ marginBottom: 7 }}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.fieldBox,
          dark ? styles.fieldBoxDark : null,
          multiline ? { alignItems: 'flex-start', paddingVertical: 6 } : null,
          error ? { borderColor: colors.danger } : null
        ]}
      >
        <TextInput
          {...rest}
          multiline={multiline}
          placeholderTextColor={dark ? 'rgba(244, 239, 230, 0.38)' : 'rgba(117, 108, 95, 0.65)'}
          style={[
            styles.input,
            dark ? { color: colors.onDark } : null,
            multiline ? styles.inputMultiline : null,
            style
          ]}
        />
        {right ? <View style={{ paddingRight: 12 }}>{right}</View> : null}
      </View>
      {error ? (
        <AppText variant="small" color={colors.danger} style={{ marginTop: 6 }}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="small" color={dark ? colors.onDarkMuted : colors.muted} style={{ marginTop: 6 }}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

export function PasswordField(props: Omit<FieldProps, 'secureTextEntry' | 'right'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry={!visible}
      right={
        <Pressable onPress={() => setVisible((v) => !v)} hitSlop={10} accessibilityLabel={visible ? 'Hide password' : 'Show password'}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={props.dark ? colors.onDarkMuted : colors.muted} />
        </Pressable>
      }
    />
  );
}

/* --------------------------------- sheet -------------------------------- */
interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Sheet({ visible, title, subtitle, onClose, children, footer }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheetRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sheet" />
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom, 14) + 10 }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHead}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <AppText variant="h3">{title}</AppText>
                {subtitle ? (
                  <AppText variant="small" color={colors.muted} style={{ marginTop: 3 }}>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
              <IconButton name="close" onPress={onClose} tone="soft" size={36} iconSize={18} accessibilityLabel="Close" />
            </View>
            <ScrollView
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ paddingBottom: 6 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            {footer ? <View style={{ paddingTop: 8 }}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ------------------------------ select field ----------------------------- */
export interface SelectOption {
  label: string;
  value: string;
  sublabel?: string;
  disabled?: boolean;
}

interface SelectFieldProps {
  label?: string;
  value: string | null | undefined;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  disabled?: boolean;
  sheetTitle?: string;
  emptyText?: string;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  error,
  hint,
  disabled,
  sheetTitle,
  emptyText = 'No options available.'
}: SelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((o) => o.value === value) || null;
  const filtered = search.trim()
    ? options.filter((o) => `${o.label} ${o.sublabel || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
    : options;

  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? (
        <AppText variant="caption" color={colors.muted} style={{ marginBottom: 7 }}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        onPress={() => {
          if (disabled) return;
          setSearch('');
          setOpen(true);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${selected ? selected.label : placeholder}` : placeholder}
        style={({ pressed }) => [
          styles.fieldBox,
          { paddingVertical: 13, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 },
          error ? { borderColor: colors.danger } : null
        ]}
      >
        <AppText variant={selected ? 'bodySemi' : 'body'} color={selected ? colors.text : colors.muted} style={{ flex: 1 }} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </AppText>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      {error ? (
        <AppText variant="small" color={colors.danger} style={{ marginTop: 6 }}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="tiny" color={colors.muted} style={{ marginTop: 6 }}>
          {hint}
        </AppText>
      ) : null}
      <Sheet visible={open} title={sheetTitle || label || 'Choose an option'} onClose={() => setOpen(false)}>
        {options.length > 6 ? (
          <TextField
            placeholder="Search…"
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            containerStyle={{ marginBottom: spacing.sm }}
          />
        ) : null}
        {filtered.length === 0 ? (
          <AppText variant="small" color={colors.muted} style={{ paddingVertical: 16, textAlign: 'center' }}>
            {emptyText}
          </AppText>
        ) : (
          filtered.map((option) => {
            const active = option.value === value;
            return (
              <Pressable
                key={option.value}
                disabled={option.disabled}
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.optionRow,
                  active ? { backgroundColor: colors.paperTint } : null,
                  pressed ? { opacity: 0.75 } : null,
                  option.disabled ? { opacity: 0.4 } : null
                ]}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <AppText variant={active ? 'bodySemi' : 'bodyMedium'}>{option.label}</AppText>
                  {option.sublabel ? (
                    <AppText variant="small" color={colors.muted} style={{ marginTop: 2 }}>
                      {option.sublabel}
                    </AppText>
                  ) : null}
                </View>
                {active ? <Ionicons name="checkmark-circle" size={20} color={colors.goldDeep} /> : null}
              </Pressable>
            );
          })
        )}
      </Sheet>
    </View>
  );
}

/* ------------------------------ segmented tabs --------------------------- */
interface SegmentedProps {
  options: { label: string; value: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

export function Segmented({ options, value, onChange, style }: SegmentedProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingRight: 4 }}
      style={style}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 14,
                height: 38,
                borderRadius: radii.pill,
                backgroundColor: active ? colors.ink : 'rgba(255, 253, 249, 0.75)',
                borderWidth: 1,
                borderColor: active ? colors.ink : colors.line,
                opacity: pressed ? 0.8 : 1
              }
            ]}
          >
            <AppText variant="smallSemi" color={active ? colors.onDark : colors.textSoft}>
              {option.label}
            </AppText>
            {typeof option.count === 'number' ? (
              <View
                style={{
                  marginLeft: 6,
                  minWidth: 20,
                  paddingHorizontal: 6,
                  height: 18,
                  borderRadius: 9,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? colors.gold : colors.paperTint
                }}
              >
                <AppText variant="tiny" color={active ? colors.ink : colors.textSoft} style={{ fontFamily: fonts.sansBold, fontSize: 10 }}>
                  {option.count}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* -------------------------------- feedback ------------------------------- */
export function Notice({
  tone = 'info',
  icon,
  title,
  message,
  style,
  actionLabel,
  onAction
}: {
  tone?: Tone;
  icon?: IoniconName;
  title?: string;
  message: string;
  style?: StyleProp<ViewStyle>;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const palette = TONE_STYLES[tone];
  return (
    <View style={[{ backgroundColor: palette.bg, borderRadius: radii.md, padding: 14, flexDirection: 'row' }, style]}>
      {icon ? <Ionicons name={icon} size={18} color={palette.fg} style={{ marginRight: 10, marginTop: 1 }} /> : null}
      <View style={{ flex: 1 }}>
        {title ? (
          <AppText variant="bodySemi" color={palette.fg} style={{ marginBottom: 2 }}>
            {title}
          </AppText>
        ) : null}
        <AppText variant="small" color={palette.fg}>
          {message}
        </AppText>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} style={{ marginTop: 8, alignSelf: 'flex-start' }}>
            <AppText variant="smallSemi" color={palette.fg} style={{ textDecorationLine: 'underline' }}>
              {actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <Notice tone="danger" icon="alert-circle-outline" message={message} actionLabel={onRetry ? 'Try again' : undefined} onAction={onRetry} />;
}

export function LoadingView({ label = 'Loading…', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <View style={{ paddingVertical: 48, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="small" color={dark ? colors.gold : colors.goldDeep} />
      <AppText variant="small" color={dark ? colors.onDarkMuted : colors.muted} style={{ marginTop: 10 }}>
        {label}
      </AppText>
    </View>
  );
}

export function EmptyState({
  icon = 'sparkles-outline',
  title,
  message,
  actionLabel,
  onAction
}: {
  icon?: IoniconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 }}>
      <View
        style={{
          width: 62,
          height: 62,
          borderRadius: 31,
          backgroundColor: colors.paperTint,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 14
        }}
      >
        <Ionicons name={icon} size={26} color={colors.goldDeep} />
      </View>
      <AppText variant="h3" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText variant="small" color={colors.muted} align="center" style={{ marginTop: 6, maxWidth: 280 }}>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="primary" size="sm" fullWidth={false} style={{ marginTop: 16 }} />
      ) : null}
    </View>
  );
}

/* --------------------------------- stats --------------------------------- */
interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: IoniconName;
  tone?: Tone;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function StatCard({ label, value, hint, icon, tone = 'gold', onPress, style }: StatCardProps) {
  const palette = TONE_STYLES[tone];
  const content = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <AppText variant="caption" color={colors.muted} numberOfLines={1} style={{ flex: 1, paddingRight: 6 }}>
          {label}
        </AppText>
        {icon ? (
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={14} color={palette.fg} />
          </View>
        ) : null}
      </View>
      <AppText style={{ fontFamily: fonts.serif, fontSize: 26, lineHeight: 30, color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      {hint ? (
        <AppText variant="tiny" color={colors.muted} style={{ marginTop: 4 }} numberOfLines={1}>
          {hint}
        </AppText>
      ) : null}
    </>
  );
  const base = [styles.statCard, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [base, pressed ? { opacity: 0.85 } : null]}>
        {content}
      </Pressable>
    );
  }
  return <View style={base}>{content}</View>;
}

export function SectionTitle({
  eyebrow,
  title,
  actionLabel,
  onAction,
  style
}: {
  eyebrow?: string;
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 }, style]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        {eyebrow ? (
          <AppText variant="caption" color={colors.goldDeep} style={{ marginBottom: 3 }}>
            {eyebrow}
          </AppText>
        ) : null}
        <AppText variant="h3">{title}</AppText>
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 2 }}>
          <AppText variant="smallSemi" color={colors.goldDeep}>
            {actionLabel}
          </AppText>
          <Ionicons name="chevron-forward" size={14} color={colors.goldDeep} style={{ marginLeft: 1 }} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function InfoRow({
  icon,
  label,
  value,
  valueColor,
  mono = false,
  style
}: {
  icon?: IoniconName;
  label: string;
  value: string;
  valueColor?: string;
  mono?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 7 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', width: 118 }}>
        {icon ? <Ionicons name={icon} size={14} color={colors.muted} style={{ marginRight: 6 }} /> : null}
        <AppText variant="small" color={colors.muted}>
          {label}
        </AppText>
      </View>
      <AppText
        variant={mono ? 'mono' : 'smallSemi'}
        color={valueColor || colors.text}
        style={{ flex: 1, textAlign: 'right' }}
        selectable
      >
        {value}
      </AppText>
    </View>
  );
}

/* ------------------------------ page header ------------------------------ */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  onBack,
  right,
  children
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: colors.ink, paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 42 }}>
        {onBack ? (
          <IconButton name="arrow-back" onPress={onBack} tone="ghostLight" size={40} accessibilityLabel="Go back" style={{ marginRight: 12 }} />
        ) : null}
        <View style={{ flex: 1 }}>
          {eyebrow ? (
            <AppText variant="caption" color={colors.gold} style={{ marginBottom: 4 }}>
              {eyebrow}
            </AppText>
          ) : null}
          <AppText variant="h1" color={colors.onDark} numberOfLines={1}>
            {title}
          </AppText>
        </View>
        {right ? <View style={{ marginLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>{right}</View> : null}
      </View>
      {subtitle ? (
        <AppText variant="small" color={colors.onDarkMuted} style={{ marginTop: 8 }}>
          {subtitle}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

export function Body({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 36 }, style]}>{children}</View>;
}

/* --------------------------------- styles -------------------------------- */
const styles = StyleSheet.create({
  iconBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.ink
  },
  iconBadgeText: { color: colors.white, fontFamily: fonts.sansBold, fontSize: 9.5, lineHeight: 12 },
  card: {
    backgroundColor: colors.paper,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card
  },
  cardPadded: { padding: 16 },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    minHeight: 48
  },
  fieldBoxDark: {
    backgroundColor: 'rgba(244, 239, 230, 0.06)',
    borderColor: 'rgba(244, 239, 230, 0.18)'
  },
  input: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14.5,
    fontFamily: fonts.sansMedium,
    color: colors.text
  },
  inputMultiline: { minHeight: 92, textAlignVertical: 'top', paddingTop: 10 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheetCard: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '90%'
  },
  sheetHandle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    marginBottom: 2
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.paper,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13
  }
});

export { spacing, radii, colors, fonts };
