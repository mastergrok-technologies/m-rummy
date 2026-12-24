import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { color, font } from './theme.js';

export function Text({ strong, display, style, ...props }) {
  return <NativeText maxFontSizeMultiplier={1.25} {...props} style={[{ fontFamily: display ? font.display : strong ? font.strong : font.body, color: color.text, fontSize: 15 }, style]} />;
}
export function Button({ title, onPress, kind = 'primary', disabled, busy, style, small }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress} hitSlop={small ? 5 : 0}
    style={({ pressed }) => [styles.button, small && styles.small, styles[kind], (disabled || busy) && styles.disabled, pressed && styles.pressed, style]}>
    {busy ? <ActivityIndicator color={kind === 'primary' ? color.onMarigold : color.text} /> : <Text strong numberOfLines={1} style={[small && { fontSize: 13 }, kind === 'primary' && { color: color.onMarigold }]}>{title}</Text>}
  </Pressable>;
}
/** One message at a time; it leaves by itself. */
export function Toast({ toast, onDone, place }) {
  useEffect(() => { if (!toast) return; const timer = setTimeout(onDone, toast.bad ? 4500 : 2800); return () => clearTimeout(timer); }, [toast?.id]);
  if (!toast) return null;
  return <Animated.View key={toast.id} entering={FadeInDown.duration(160)} exiting={FadeOut.duration(120)} pointerEvents="box-none" style={[styles.toastPlace, place]}>
    <Pressable onPress={onDone} accessibilityLiveRegion="polite" style={[styles.toast, toast.bad && { borderColor: color.danger }]}><Text>{toast.text}</Text></Pressable>
  </Animated.View>;
}
const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: 38, paddingHorizontal: 13, borderRadius: 10 },
  primary: { backgroundColor: color.marigold }, secondary: { backgroundColor: color.raised, borderWidth: 1, borderColor: color.line }, plain: {},
  disabled: { opacity: 0.45 }, pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  toastPlace: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 100, elevation: 100 },
  toast: { maxWidth: 560, paddingVertical: 11, paddingHorizontal: 18, borderRadius: 12, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
});
