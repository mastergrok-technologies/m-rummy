import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { remainingSeconds } from '../../../public/board-state.js';
import Svg, { Circle } from 'react-native-svg';
import { Icon } from '../icons.js';
import { Avatar, Text, useNow } from '../ui.js';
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
/** `calm`: a clock that is always short, such as the next number in Tambola, never turns red. */
export function Clock({ deadline, offset, style, calm }) {
  const [left, setLeft] = useState(() => remainingSeconds(deadline, offset));
  useEffect(() => { const read = () => setLeft(remainingSeconds(deadline, offset)); read(); const timer = setInterval(read, 500); return () => clearInterval(timer); }, [deadline, offset]);
  return <Text strong maxFontSizeMultiplier={1} style={[{ fontVariant: ['tabular-nums'] }, style, !calm && left <= 10 && { color: color.danger }]}>{left}s</Text>;
}
/** Time left as a ring around the player's picture. */
function TurnRing({ deadline, offset, size }) {
  const left = Math.max(0, deadline - offset - useNow(500)), around = Math.PI * (size - 3), late = left <= 10000;
  return <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}><Circle cx={size / 2} cy={size / 2} r={(size - 3) / 2} fill="none" stroke={late ? color.danger : color.marigold} strokeWidth={3} strokeDasharray={around} strokeDashoffset={around * (1 - Math.min(1, left / 60000))} /></Svg>;
}
const seatState = player => player.eliminated ? 'Out' : player.late ? 'Next deal' : player.sitOut ? 'Sitting out' : player.dropped ? 'Dropped' : ['offline', 'away'].includes(player.presence) ? 'Away' : `${player.total} pts`;
/** On a player's picture while they are in the voice call. It lights up while they talk. */
export function VoiceMark({ mark }) {
  const talking = mark === 'talking';
  return mark ? <View style={[styles.mark, talking && { backgroundColor: color.good }]}><Icon name={mark === 'muted' ? 'micOff' : 'mic'} size={12} tint={talking ? color.night : mark === 'muted' ? color.muted : color.marigold} /></View> : null;
}
export function Seat({ player, seat, turn, deadline, offset, compact, mark }) {
  const out = player.dropped || player.eliminated || player.sitOut;
  return <View accessible accessibilityLabel={`${player.name}, ${seatState(player)}${turn ? ', playing now' : ''}${mark ? `, in voice${mark === 'in' ? '' : `, ${mark}`}` : ''}`} style={[styles.seat, turn && styles.turn, out && { opacity: 0.55 }]}>
    <View style={styles.picture}><Avatar person={player} seat={seat} size={30} />{turn && <TurnRing deadline={deadline} offset={offset} size={38} />}<VoiceMark mark={mark} /></View>
    {!(compact && !turn) && <View style={{ flexShrink: 1 }}><Text strong numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 13 }}>{player.name}</Text>
      {turn ? <Clock deadline={deadline} offset={offset} style={{ fontSize: 12 }} /> : <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ fontSize: 11.5, color: color.muted }}>{seatState(player)}</Text>}</View>}
  </View>;
}
/** Your joined tables, when there is more than one. A table waiting for you is lit. */
export function TableTabs({ tables, code, onOpen }) {
  if (tables.length < 2) return null;
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 5 }}>{tables.map((table, i) => <Pressable key={table.code} accessibilityRole="tab" accessibilityLabel={`Table ${i + 1}${table.yourTurn ? ', your turn' : ''}`} accessibilityState={{ selected: table.code === code }} onPress={() => table.code !== code && onOpen(table.code)} hitSlop={4}
    style={[styles.tab, table.code === code && { backgroundColor: color.text }, table.yourTurn && table.code !== code && { borderColor: color.marigold }]}><Text strong maxFontSizeMultiplier={1} style={table.code === code && { color: color.night }}>{i + 1}</Text></Pressable>)}</View>;
}
const labels = { pure: 'Pure sequence', sequence: 'Sequence', set: 'Set' };
/** Over each group in your hand: what it is, and the points it would cost you now. Tap a group's to break it up. */
export function GroupLabels({ sections, costs, top, onUngroup }) {
  return sections.map((section, i) => {
    const { type, points } = costs[i], loose = section.key === 'loose' || section.ids.length < 2;
    if (section.ids.length < 2 && !points) return null;
    const name = type === 'pure' && section.width < 100 ? 'Pure' : type === 'sequence' && section.width < 130 ? 'Seq.' : labels[type] || '', cost = points ? `${points} pts` : '';
    const words = <Text strong numberOfLines={1} maxFontSizeMultiplier={1} style={{ fontSize: 11.5, color: type && !points ? color.good : color.muted }}>{[name, cost].filter(Boolean).join(' ') || 'Group'}{loose ? '' : '  ×'}</Text>;
    const place = { position: 'absolute', left: section.x, top, width: section.width, height: 18, alignItems: 'center' };
    return loose ? <View key={section.key} pointerEvents="none" style={place}>{words}</View> : <Pressable key={section.key} accessibilityRole="button" accessibilityLabel={`${labels[type] || 'Group'}, ${points} points. Ungroup`} hitSlop={{ top: 4, bottom: 6 }} onPress={() => onUngroup(section.key)} style={place}>{words}</Pressable>;
  });
}
const styles = StyleSheet.create({
  mark: { position: 'absolute', right: -5, bottom: -5, padding: 3, borderRadius: 9, backgroundColor: color.night },
  zone: { flex: 1, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(244,243,250,.35)', alignItems: 'center', justifyContent: 'center', padding: 6, overflow: 'hidden' },
  ready: { borderColor: color.marigold, borderStyle: 'solid', backgroundColor: 'rgba(11,84,64,.7)' }, lit: { backgroundColor: 'rgba(240,162,26,.45)' },
  hint: { fontSize: 12, textAlign: 'center', color: '#cfe6dc' },
  glow: { position: 'absolute', left: -5, right: -5, top: -5, bottom: -5, borderWidth: 3, borderColor: color.marigold },
  empty: { flex: 1, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(244,243,250,.4)' },
  pileLabel: { position: 'absolute', top: '100%', marginTop: 3, left: -20, right: -20, textAlign: 'center', fontSize: 11.5, color: '#dcefe6' },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1, maxWidth: 150, minWidth: 46, height: 44, paddingLeft: 4, paddingRight: 9, borderRadius: 12, backgroundColor: color.surface, borderWidth: 1.5, borderColor: 'transparent' },
  turn: { borderColor: color.marigold }, picture: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  tab: { width: 34, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface, borderWidth: 1.5, borderColor: 'transparent' },
});
