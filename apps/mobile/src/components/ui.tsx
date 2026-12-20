import React, { forwardRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radii, shadow, spacing } from "@/theme";

/* -------------------------------------------------------------------------- */
/*  Text                                                                       */
/* -------------------------------------------------------------------------- */

export type TextVariant =
  | "display"
  | "title"
  | "heading"
  | "subtitle"
  | "body"
  | "bodyStrong"
  | "small"
  | "tiny"
  | "label"
  | "button"
  | "mono";

const textStyles: Record<TextVariant, TextStyle> = {
  display: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "700",
    color: colors.cream,
    letterSpacing: -0.6,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "700",
    color: colors.cream,
    letterSpacing: -0.3,
  },
  heading: {
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "700",
    color: colors.cream,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  bodyStrong: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "700",
    color: colors.cream,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  tiny: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textDim,
  },
  label: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: colors.gold,
  },
  button: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: string;
  center?: boolean;
}

export function AppText({ variant = "body", color, center, style, children, ...rest }: AppTextProps) {
  return (
    <Text
      {...rest}
      style={[
        textStyles[variant],
        color ? { color } : null,
        center ? { textAlign: "center" } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/* -------------------------------------------------------------------------- */
/*  Buttons                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "gold" | "outline" | "ghost" | "danger" | "soft";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

const buttonBase: Record<ButtonVariant, { box: ViewStyle; text: string; spinner: string }> = {
  primary: {
    box: { backgroundColor: colors.cranberry, borderColor: "#F05065", borderWidth: 1 },
    text: colors.cream,
    spinner: colors.cream,
  },
  gold: {
    box: { backgroundColor: colors.gold, borderColor: colors.goldSoft, borderWidth: 1 },
    text: colors.ink,
    spinner: colors.ink,
  },
  outline: {
    box: { backgroundColor: "transparent", borderColor: colors.borderStrong, borderWidth: 1.5 },
    text: colors.cream,
    spinner: colors.gold,
  },
  ghost: {
    box: { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 1 },
    text: colors.gold,
    spinner: colors.gold,
  },
  danger: {
    box: { backgroundColor: colors.dangerBg, borderColor: "rgba(255,139,139,0.45)", borderWidth: 1 },
    text: "#FFC2C2",
    spinner: "#FFC2C2",
  },
  soft: {
    box: { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1 },
    text: colors.cream,
    spinner: colors.gold,
  },
};

const buttonSizes: Record<ButtonSize, { box: ViewStyle; font: number; icon: number }> = {
  sm: { box: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: radii.md }, font: 13, icon: 12.5 },
  md: { box: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: radii.lg }, font: 15, icon: 14 },
  lg: { box: { paddingVertical: 15, paddingHorizontal: 22, borderRadius: radii.lg }, font: 16, icon: 15 },
};

export function Button({
  title,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  full = false,
  icon,
  style,
  textStyle,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const palette = buttonBase[variant];
  const sizing = buttonSizes[size];
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.buttonBase,
        palette.box,
        sizing.box,
        full ? styles.fullWidth : null,
        pressed && !inactive ? { opacity: 0.86, transform: [{ scale: 0.985 }] } : null,
        disabled ? { opacity: 0.45 } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.spinner} />
      ) : (
        <AppText
          variant="button"
          color={palette.text}
          style={[{ fontSize: sizing.font }, textStyle]}
          numberOfLines={1}
        >
          {icon ? `${icon}  ` : ""}
          {title}
        </AppText>
      )}
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/*  Surfaces                                                                   */
/* -------------------------------------------------------------------------- */

export function Card({
  children,
  style,
  tone = "default",
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: "default" | "raised" | "gold" | "dashed";
  padded?: boolean;
}) {
  return (
    <View
      style={[
        styles.card,
        padded ? { padding: spacing.lg } : null,
        tone === "raised" ? { backgroundColor: colors.surfaceAlt, borderColor: colors.borderStrong } : null,
        tone === "gold"
          ? { backgroundColor: "#123A2C", borderColor: colors.borderStrong, borderWidth: 1.5 }
          : null,
        tone === "dashed"
          ? { backgroundColor: "transparent", borderStyle: "dashed", borderColor: "rgba(244,201,93,0.28)" }
          : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type PillTone = "gold" | "cranberry" | "mint" | "neutral" | "danger" | "warn" | "ink";

const pillPalettes: Record<PillTone, { bg: string; border: string; text: string }> = {
  gold: { bg: "rgba(244,201,93,0.14)", border: "rgba(244,201,93,0.5)", text: colors.goldSoft },
  ink: { bg: colors.gold, border: colors.goldSoft, text: colors.ink },
  cranberry: { bg: "rgba(215,38,61,0.2)", border: "rgba(255,140,153,0.5)", text: "#FFB7C0" },
  mint: { bg: "rgba(143,227,192,0.12)", border: "rgba(143,227,192,0.45)", text: colors.mint },
  neutral: { bg: "rgba(255,255,255,0.06)", border: "rgba(255,255,255,0.16)", text: colors.textMuted },
  danger: { bg: colors.dangerBg, border: "rgba(255,139,139,0.5)", text: "#FFC2C2" },
  warn: { bg: colors.warnBg, border: "rgba(255,192,105,0.5)", text: colors.warn },
};

export function Pill({
  label,
  tone = "neutral",
  icon,
  style,
}: {
  label: string;
  tone?: PillTone;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const p = pillPalettes[tone];
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          paddingHorizontal: 9,
          paddingVertical: 4,
          borderRadius: radii.pill,
          backgroundColor: p.bg,
          borderWidth: 1,
          borderColor: p.border,
        },
        style,
      ]}
    >
      <AppText
        style={{
          fontSize: 10.5,
          lineHeight: 14,
          fontWeight: "800",
          letterSpacing: 0.6,
          textTransform: "uppercase",
          color: p.text,
        }}
      >
        {icon ? `${icon} ` : ""}
        {label}
      </AppText>
    </View>
  );
}

export function Avatar({
  emoji,
  size = 44,
  tone = "surface",
  ring = true,
}: {
  emoji: string;
  size?: number;
  tone?: "surface" | "gold" | "cranberry" | "ink";
  ring?: boolean;
}) {
  const bg =
    tone === "gold"
      ? colors.gold
      : tone === "cranberry"
        ? colors.cranberry
        : tone === "ink"
          ? colors.bgDeep
          : colors.surfaceAlt;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg,
        borderWidth: ring ? 1.5 : 0,
        borderColor: ring ? "rgba(244,201,93,0.5)" : "transparent",
      }}
    >
      <AppText style={{ fontSize: size * 0.48, lineHeight: size * 0.62 }}>{emoji}</AppText>
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: colors.border }, style]} />;
}

export function SectionTitle({
  title,
  kicker,
  right,
  style,
}: {
  title: string;
  kicker?: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 10 },
        style,
      ]}
    >
      <View style={{ flex: 1 }}>
        {kicker ? (
          <AppText variant="label" style={{ marginBottom: 3 }}>
            {kicker}
          </AppText>
        ) : null}
        <AppText variant="heading">{title}</AppText>
      </View>
      {right}
    </View>
  );
}

export function Banner({
  tone = "info",
  icon,
  title,
  lines,
  children,
  style,
}: {
  tone?: "info" | "warn" | "error" | "success" | "gold";
  icon?: string;
  title?: string;
  lines?: string[];
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const map = {
    info: { bg: "rgba(63,184,160,0.10)", border: "rgba(63,184,160,0.4)", icon: "ℹ️", text: colors.text },
    warn: { bg: colors.warnBg, border: "rgba(255,192,105,0.45)", icon: "⚠️", text: "#FFE2B8" },
    error: { bg: colors.dangerBg, border: "rgba(255,139,139,0.5)", icon: "🚫", text: "#FFD1D1" },
    success: { bg: colors.successBg, border: "rgba(143,227,192,0.45)", icon: "✅", text: "#D2F6E7" },
    gold: { bg: "rgba(244,201,93,0.10)", border: colors.borderStrong, icon: "✨", text: colors.goldSoft },
  }[tone];
  return (
    <View
      style={[
        {
          flexDirection: "row",
          gap: 10,
          padding: 12,
          borderRadius: radii.lg,
          backgroundColor: map.bg,
          borderWidth: 1,
          borderColor: map.border,
        },
        style,
      ]}
    >
      <AppText style={{ fontSize: 15, lineHeight: 21 }}>{icon ?? map.icon}</AppText>
      <View style={{ flex: 1, gap: 3 }}>
        {title ? (
          <AppText variant="bodyStrong" color={map.text}>
            {title}
          </AppText>
        ) : null}
        {lines?.map((line, i) => (
          <AppText key={i} variant="small" color={map.text}>
            {line}
          </AppText>
        ))}
        {children}
      </View>
    </View>
  );
}

export function ProgressBar({
  value,
  max,
  tone = "gold",
  height = 8,
}: {
  value: number;
  max: number;
  tone?: "gold" | "cranberry" | "mint";
  height?: number;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const bg = tone === "cranberry" ? colors.cranberry : tone === "mint" ? colors.mint : colors.gold;
  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: "rgba(255,255,255,0.08)",
        overflow: "hidden",
      }}
    >
      <View style={{ width: `${pct * 100}%`, height: "100%", backgroundColor: bg, borderRadius: height / 2 }} />
    </View>
  );
}

export function EmptyState({
  emoji,
  title,
  body,
  action,
  style,
}: {
  emoji: string;
  title: string;
  body?: string;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={[{ alignItems: "center", paddingVertical: 28, gap: 8 }, style]}>
      <AppText style={{ fontSize: 40, lineHeight: 50 }}>{emoji}</AppText>
      <AppText variant="heading" center>
        {title}
      </AppText>
      {body ? (
        <AppText variant="small" center style={{ maxWidth: 320 }}>
          {body}
        </AppText>
      ) : null}
      {action ? <View style={{ marginTop: 8 }}>{action}</View> : null}
    </Card>
  );
}

export function Loader({ label = "Loading…" }: { label?: string }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, gap: 10 }}>
      <ActivityIndicator color={colors.gold} size="large" />
      <AppText variant="small">{label}</AppText>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Form fields                                                                */
/* -------------------------------------------------------------------------- */

export interface FieldProps extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  prefix?: string;
  right?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export const Field = forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function Field(
  { label, hint, error, prefix, right, containerStyle, style, multiline, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      {label ? (
        <AppText variant="label" color={focused ? colors.gold : colors.textMuted}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.inputWrap,
          focused ? { borderColor: colors.gold } : null,
          error ? { borderColor: "rgba(255,139,139,0.75)" } : null,
          multiline ? { alignItems: "flex-start", paddingVertical: 4 } : null,
        ]}
      >
        {prefix ? (
          <AppText variant="bodyStrong" color={colors.gold} style={{ marginRight: 8, marginTop: multiline ? 10 : 0 }}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          ref={ref}
          {...rest}
          multiline={multiline}
          placeholderTextColor={colors.textDim}
          selectionColor={colors.gold}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            multiline ? { minHeight: 82, textAlignVertical: "top", paddingTop: 9 } : null,
            Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null,
            style,
          ]}
        />
        {right}
      </View>
      {error ? (
        <AppText variant="small" color={colors.danger}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="tiny">{hint}</AppText>
      ) : null}
    </View>
  );
});

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  sub?: string;
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  options: ChipOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              {
                paddingVertical: compact ? 7 : 10,
                paddingHorizontal: compact ? 11 : 14,
                borderRadius: radii.md,
                backgroundColor: active ? colors.gold : colors.surfaceAlt,
                borderWidth: 1,
                borderColor: active ? colors.goldSoft : colors.border,
                opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
              },
            ]}
          >
            <AppText
              variant="bodyStrong"
              color={active ? colors.ink : colors.text}
              style={{ fontSize: compact ? 12.5 : 14 }}
            >
              {option.label}
            </AppText>
            {option.sub ? (
              <AppText style={{ fontSize: 10.5, marginTop: 2, color: active ? "#3C3212" : colors.textDim }}>
                {option.sub}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sheets                                                                     */
/* -------------------------------------------------------------------------- */

export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sheet" />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 12) + 10, maxHeight: "92%" },
          ]}
        >
          <View style={styles.sheetHandle} />
          {title ? (
            <View style={{ paddingHorizontal: spacing.xl, marginBottom: 10 }}>
              <AppText variant="title">{title}</AppText>
              {subtitle ? (
                <AppText variant="small" style={{ marginTop: 4 }}>
                  {subtitle}
                </AppText>
              ) : null}
            </View>
          ) : null}
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View style={{ paddingHorizontal: spacing.xl, paddingTop: 12, gap: 8 }}>{footer}</View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  loading = false,
  icon,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ButtonVariant;
  loading?: boolean;
  icon?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title}>
      <View style={{ gap: 14 }}>
        {icon ? <AppText style={{ fontSize: 36, lineHeight: 44 }}>{icon}</AppText> : null}
        <AppText variant="body">{message}</AppText>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <Button title={cancelLabel} variant="soft" onPress={onCancel} disabled={loading} style={{ flex: 1 }} />
          <Button title={confirmLabel} variant={tone} loading={loading} onPress={onConfirm} style={{ flex: 1.3 }} />
        </View>
      </View>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/*  Misc                                                                       */
/* -------------------------------------------------------------------------- */

export function StatTile({
  label,
  value,
  icon,
  tone = "default",
}: {
  label: string;
  value: string | number;
  icon?: string;
  tone?: "default" | "gold" | "cranberry";
}) {
  return (
    <View
      style={[
        styles.statTile,
        tone === "gold"
          ? { borderColor: colors.borderStrong, backgroundColor: "#0F3A2D" }
          : tone === "cranberry"
            ? { borderColor: "rgba(255,140,153,0.35)", backgroundColor: "#2A1419" }
            : null,
      ]}
    >
      <AppText style={{ fontSize: 16 }}>{icon ?? "•"}</AppText>
      <AppText
        variant="title"
        style={{ fontSize: 26, lineHeight: 30, marginTop: 4 }}
        color={tone === "gold" ? colors.gold : tone === "cranberry" ? "#FFB7C0" : colors.cream}
      >
        {value}
      </AppText>
      <AppText variant="tiny" style={{ marginTop: 2, textTransform: "uppercase", letterSpacing: 0.7, fontWeight: "700" }}>
        {label}
      </AppText>
    </View>
  );
}

/** Tappable row used in lists and settings. */
export function Row({
  children,
  onPress,
  style,
  disabled,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  if (!onPress) {
    return <View style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, style]}>{children}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", gap: 12, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export type { KeyboardTypeOptions };

const styles = StyleSheet.create({
  buttonBase: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    minHeight: 44,
  },
  fullWidth: {
    alignSelf: "stretch",
    width: "100%",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
  },
  statTile: {
    flex: 1,
    minWidth: 130,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.input,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: "rgba(244,201,93,0.18)",
    paddingHorizontal: 14,
    minHeight: 48,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15.5,
    paddingVertical: 12,
    minHeight: 46,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  sheet: {
    width: "100%",
    maxWidth: 600,
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.borderStrong,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.22)",
    marginBottom: 12,
  },
});
