import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { remainingSeconds } from '../../../public/board-state.js';
import { Text } from '../ui.js';
import { color } from '../theme.js';
import { CardBack, CardFace } from './CardFace.js';

const place = box => ({ position: 'absolute', left: box.x, top: box.y, width: box.width, height: box.height });

/** Declare (1) or Discard (2): a wide drop target that is also a button for the selected card. */
export function PlayZone({ box, index, title, hint, ready, hover, onPress }) {
  const lit = useAnimatedStyle(() => ({ opacity: withTiming(hover.value === index ? 1 : 0, { duration: 90 }) }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: withTiming(hover.value === index ? 1.04 : 1, { duration: 110 }) }] }));
  return <Animated.View style={[place(box), grow]}>
    <Pressable testID={title.toLowerCase()} accessibilityRole="button" accessibilityLabel={`${title} your selected card`} onPress={onPress} style={({ pressed }) => [styles.zone, ready && styles.ready, pressed && { opacity: 0.75 }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.lit, lit]} />
      <Text strong style={{ fontSize: 18 }}>{title}</Text>
      <Text numberOfLines={2} style={styles.hint}>{hint}</Text>
    </Pressable></Animated.View>;
}
export function Pile({ box, label, card, wild, back, active, onPress, testID }) {
  const pulse = useSharedValue(0);
  useEffect(() => { pulse.value = active ? withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0.25, { duration: 650 })), -1) : withTiming(0); }, [active]);
  const glow = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} disabled={!onPress} onPress={onPress} hitSlop={8} style={({ pressed }) => [place(box), pressed && { transform: [{ scale: 0.94 }] }]}>
    <Animated.View pointerEvents="none" style={[styles.glow, { borderRadius: box.width * 0.17 }, glow]} />
    {back ? <CardBack width={box.width} height={box.height} /> : card ? <CardFace card={card} width={box.width} height={box.height} wild={wild} /> : <View style={[styles.empty, { borderRadius: box.width * 0.12 }]} />}
    <Text numberOfLines={1} maxFontSizeMultiplier={1} style={styles.pileLabel}>{label}</Text>
  </Pressable>;
}
/** Seconds left in the current turn. It ticks by itself, so the table does not redraw for it. */
export function Clock({ deadline, offset, style }) {
  const [left, setLeft] = useState(() => remainingSeconds(deadline, offset));
  useEffect(() => { const read = () => setLeft(remainingSeconds(deadline, offset)); read(); const timer = setInterval(read, 500); return () => clearInterval(timer); }, [deadline, offset]);
  return <Text strong maxFontSizeMultiplier={1} style={[{ fontVariant: ['tabular-nums'] }, left <= 10 && { color: color.danger }, style]}>{left}s</Text>;
}
export function Seat({ player, turn, deadline, offset }) {
  const out = player.dropped || player.eliminated || player.sitOut;
  return <View accessible style={[styles.seat, turn && styles.turn, out && { opacity: 0.55 }]}>
    <View style={{ flexShrink: 1 }}><Text strong numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 13 }}>{player.name}</Text>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 11.5, color: color.muted }}>{player.eliminated ? 'Out' : player.sitOut ? 'Sitting out' : player.dropped ? 'Dropped' : player.presence === 'offline' || player.presence === 'away' ? 'Away' : `${player.total} pts`}</Text></View>
    {turn && <Clock deadline={deadline} offset={offset} style={{ fontSize: 14 }} />}
  </View>;
}
const styles = StyleSheet.create({
  zone: { flex: 1, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(244,243,250,.35)', alignItems: 'center', justifyContent: 'center', padding: 6, overflow: 'hidden' },
  ready: { borderColor: color.marigold, borderStyle: 'solid', backgroundColor: 'rgba(11,84,64,.7)' }, lit: { backgroundColor: 'rgba(240,162,26,.45)' },
  hint: { fontSize: 12, textAlign: 'center', color: '#cfe6dc' },
  glow: { position: 'absolute', left: -5, right: -5, top: -5, bottom: -5, borderWidth: 3, borderColor: color.marigold },
  empty: { flex: 1, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(244,243,250,.4)' },
  pileLabel: { position: 'absolute', top: '100%', marginTop: 3, left: -20, right: -20, textAlign: 'center', fontSize: 11.5, color: '#dcefe6' },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, maxWidth: 150, minWidth: 64, height: 42, paddingHorizontal: 11, borderRadius: 12, backgroundColor: color.surface, borderWidth: 1.5, borderColor: 'transparent' },
  turn: { borderColor: color.marigold },
});
