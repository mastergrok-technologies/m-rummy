import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text as NativeText, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, SlideInDown, SlideInRight, SlideOutDown, SlideOutRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from './theme.js';
import { Icon } from './icons.js';

export const number = value => (Number(value) || 0).toLocaleString();

export function Text({ strong, display, soft, style, ...props }) {
  return <NativeText maxFontSizeMultiplier={1.25} {...props} style={[{ fontFamily: display ? font.display : strong ? font.strong : font.body, color: soft ? color.muted : color.text, fontSize: soft ? 14 : 15 }, style]} />;
}
export function Button({ title, onPress, kind = 'primary', disabled, busy, style, small, label }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress} hitSlop={small ? 5 : 0}
    style={({ pressed }) => [styles.button, small && styles.small, styles[kind], (disabled || busy) && styles.disabled, pressed && styles.pressed, style]}>
    {busy ? <ActivityIndicator color={kind === 'primary' ? color.onMarigold : color.text} /> : <Text strong numberOfLines={1} style={[small && { fontSize: 13 }, kind === 'primary' && { color: color.onMarigold }]}>{title}</Text>}
  </Pressable>;
}
/** An icon with a count of things waiting. */
export function IconButton({ icon, label, count = 0, onPress, size = 42, tint, style }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count} new` : label} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.icon, { width: size, height: size }, style, pressed && styles.pressed]}>
    <Icon name={icon} tint={tint} /><Badge count={count} style={{ position: 'absolute', top: -5, right: -5 }} /></Pressable>;
}
export function Badge({ count, style }) {
  return count ? <View style={[styles.badge, style]}><Text strong maxFontSizeMultiplier={1} style={{ fontSize: 11, color: color.onMarigold }}>{count > 9 ? '9+' : count}</Text></View> : null;
}
/** One choice out of a few. choices: [[key, label]] */
export function Choice({ choices, value, onChange, label, disabled }) {
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choice}>{choices.map(([key, text]) => {
    const on = key === value;
    return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!disabled }} disabled={disabled} onPress={() => onChange(key)} style={[styles.option, on && { backgroundColor: color.text }]}><Text strong={on} numberOfLines={1} style={[{ fontSize: 14 }, on && { color: color.night }]}>{text}</Text></Pressable>;
  })}</View>;
}
export function Switch({ title, detail, value, onChange }) {
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={title} onPress={() => onChange(!value)} style={styles.switchRow}>
    <View style={{ flex: 1 }}><Text strong>{title}</Text>{!!detail && <Text soft style={{ fontSize: 13 }}>{detail}</Text>}</View>
    <View style={[styles.track, value && { backgroundColor: color.marigold }]}><View style={[styles.knob, value && { alignSelf: 'flex-end' }]} /></View></Pressable>;
}
/** The phone keeps the text while you type, so a slow phone never drops letters. Change `key` to clear it. */
export function Input({ style, ...props }) {
  return <TextInput placeholderTextColor={color.muted} selectionColor={color.marigold} autoCorrect={false} disableFullscreenUI {...props} style={[styles.input, style]} />;
}
const portraits = [require('../assets/avatars/1.png'), require('../assets/avatars/2.png'), require('../assets/avatars/3.png'), require('../assets/avatars/4.png'), require('../assets/avatars/5.png'), require('../assets/avatars/6.png')];
export const avatarChoices = [1, 2, 3, 4, 5];
/** Your chosen picture; without one, a player at a table gets their seat's picture and anyone else their initial. */
export function Avatar({ person, seat, size = 40 }) {
  const picture = portraits[(person?.avatar || (seat ?? -1) + 1) - 1], round = { width: size, height: size, borderRadius: size / 2 };
  return <View accessible={false} style={[round, styles.avatar]}>{person?.bot || !picture ? <Text strong maxFontSizeMultiplier={1} style={{ fontSize: size * 0.42 }}>{person?.bot ? '✦' : (person?.name || '?').slice(0, 1).toUpperCase()}</Text> : <Image source={picture} style={round} />}</View>;
}
/** The phone's Back button. The screen or sheet opened last answers first. */
export function useBack(onBack) {
  const latest = useRef(onBack); latest.current = onBack;
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { latest.current(); return true; }); return () => back.remove(); }, []);
}
/** Slides up from the bottom, or in from the right when the phone is sideways. Back closes it. A new `page` starts at the top. */
export function Sheet({ title, onClose, children, footer, scroll = true, wide, page }) {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), side = width > height;
  useBack(onClose);
  const box = side ? { width: Math.min(width * 0.9, wide ? 560 : 420) + insets.right, paddingRight: insets.right, paddingTop: insets.top, borderTopLeftRadius: 20, borderBottomLeftRadius: 20 } : { maxHeight: '90%', width: '100%', maxWidth: 560, borderTopLeftRadius: 20, borderTopRightRadius: 20 };
  return <View style={styles.over}><Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={[styles.over, { backgroundColor: 'rgba(13,16,38,.66)' }]}><Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} /></Animated.View>
    <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={[styles.over, side ? { flexDirection: 'row', justifyContent: 'flex-end' } : { justifyContent: 'flex-end', alignItems: 'center' }]}>
      <Animated.View accessibilityViewIsModal entering={(side ? SlideInRight : SlideInDown).duration(220)} exiting={(side ? SlideOutRight : SlideOutDown).duration(170)} style={[styles.sheet, box]}>
        <View style={styles.sheetHead}><Text display accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 24, lineHeight: 34 }}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10} style={{ padding: 6 }}><Icon name="close" /></Pressable></View>
        {scroll ? <ScrollView key={page} keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: footer ? 14 : insets.bottom + 18, gap: 14 }}>{children}</ScrollView> : children}
        {footer && <View style={[styles.sheetFoot, { paddingBottom: insets.bottom + 12 }]}>{footer}</View>}
      </Animated.View></KeyboardAvoidingView></View>;
}
/** One message at a time; it leaves by itself, a long one later. */
export function Toast({ toast, onDone, place }) {
  useEffect(() => { if (!toast) return; const timer = setTimeout(onDone, Math.max(toast.bad ? 4500 : 2800, toast.text.length * 65)); return () => clearTimeout(timer); }, [toast?.id]);
  if (!toast) return null;
  return <Animated.View key={toast.id} entering={FadeInDown.duration(160)} exiting={FadeOut.duration(120)} pointerEvents="box-none" style={[styles.toastPlace, place]}>
    <Pressable onPress={onDone} accessibilityLiveRegion="polite" style={[styles.toast, toast.bad && { borderColor: color.danger }]}><Text>{toast.text}</Text></Pressable>
  </Animated.View>;
}
/** The time, refreshed often enough for a countdown. */
export function useNow(every = 500, on = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!on) return; setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), every); return () => clearInterval(timer); }, [every, on]);
  return now;
}
const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: 38, paddingHorizontal: 13, borderRadius: 10 },
  primary: { backgroundColor: color.marigold }, secondary: { backgroundColor: color.raised, borderWidth: 1, borderColor: color.line }, plain: {},
  disabled: { opacity: 0.45 }, pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  icon: { borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
  badge: { minWidth: 19, height: 19, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.marigold, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', borderRadius: 12, padding: 4, backgroundColor: 'rgba(13,16,38,.38)' }, option: { flex: 1, minHeight: 42, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52 }, track: { width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: color.line }, knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: color.text },
  input: { minHeight: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: color.night, borderWidth: 1, borderColor: color.line, color: color.text, fontFamily: font.body, fontSize: 16 },
  avatar: { backgroundColor: color.felt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  over: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 60 },
  sheet: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 12, paddingTop: 12, paddingBottom: 8 },
  sheetFoot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 10, paddingTop: 12, paddingHorizontal: 14, borderTopWidth: 1, borderColor: color.line },
  toastPlace: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 100, elevation: 100 },
  toast: { maxWidth: 560, paddingVertical: 11, paddingHorizontal: 18, borderRadius: 12, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
});
