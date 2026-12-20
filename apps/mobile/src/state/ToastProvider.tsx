import React, { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radii } from "@/theme";
import { AppText } from "@/components/ui";

export type ToastTone = "info" | "success" | "warn" | "error";

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  show: (message: string, tone?: ToastTone, durationMs?: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toneStyle: Record<ToastTone, { border: string; icon: string }> = {
  info: { border: "rgba(244,201,93,0.55)", icon: "✨" },
  success: { border: "rgba(143,227,192,0.65)", icon: "✅" },
  warn: { border: "rgba(255,192,105,0.65)", icon: "⚠️" },
  error: { border: "rgba(255,139,139,0.7)", icon: "🚫" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const show = useCallback(
    (message: string, tone: ToastTone = "info", durationMs = 3400) => {
      if (timer.current) clearTimeout(timer.current);
      counter.current += 1;
      setToast({ id: counter.current, message, tone });
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(
          ({ finished }) => {
            if (finished) setToast((current) => (current && current.id === counter.current ? null : current));
          },
        );
      }, durationMs);
    },
    [opacity],
  );

  const tone = toast ? toneStyle[toast.tone] : toneStyle.info;

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={[styles.overlay, { top: insets.top + 8 }]}>
          <Animated.View
            style={[
              styles.toast,
              { borderColor: tone.border, opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] },
            ]}
          >
            <AppText style={{ fontSize: 15 }}>{tone.icon}</AppText>
            <AppText variant="small" color={colors.cream} style={{ flex: 1, fontWeight: "600" }}>
              {toast.message}
            </AppText>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1000,
    paddingHorizontal: 14,
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: 560,
    width: "100%",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: "#0D382D",
    borderWidth: 1.5,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
