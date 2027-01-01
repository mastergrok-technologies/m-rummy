import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { dieFace, ludoBoard, ludoColors, ludoMotion, ludoTokens } from '../../../public/ui/games/ludo.js';
import { Text } from '../ui.js';
import { color } from '../theme.js';

const STEP = 110;
const mark = one => `<svg viewBox="0 0 24 24" fill="#fff">${one.mark}</svg>`;
function Die({ value, size }) { const face = dieFace(value); return face ? <SvgXml xml={face} width={size} height={size} /> : null; }
/** A player's colour and latest roll. */
export function Badge({ room, player }) {
  const own = ludoColors[room.play?.colors?.[player.id]], roll = room.play?.rolls?.[player.id];
  if (!own) return null;
  // The colour sits on the corner of the player's picture, so the name keeps its room.
  return <><View accessible accessibilityLabel={own.name} style={[styles.badge, { backgroundColor: own.fill }]}><SvgXml xml={mark(own)} width={12} height={12} /></View>
    {!!roll && <View accessible accessibilityLabel={`Last roll ${roll}`} style={styles.roll}><Die value={roll} size={22} /></View>}</>;
}
/** One token. It walks square by square to where the server put it; one that is sent back waits for the token that landed on it. */
function Token({ one, unit, walk, mine, busy, onMove }) {
  const x = useSharedValue(one.point[0] * unit), y = useSharedValue(one.point[1] * unit), size = unit * (one.crowded ? 0.72 : 0.86), ring = one.movable && mine, own = ludoColors[one.color];
  useEffect(() => {
    const steps = walk?.sentBack ? [] : (walk?.points || []).slice(1, -1), go = (axis, last) => withSequence(...steps.map(point => withTiming(point[axis] * unit, { duration: STEP })), withTiming(last, { duration: walk?.sentBack ? 300 : STEP }));
    x.value = withDelay(walk?.wait || 0, go(0, one.point[0] * unit)); y.value = withDelay(walk?.wait || 0, go(1, one.point[1] * unit));
  }, [one.point[0], one.point[1], unit]);
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - size / 2 }, { translateY: y.value - size / 2 }] }), [size]);
  const where = one.place < 0 ? 'in the yard' : one.place >= 56 ? 'home' : `${56 - one.place} squares from home`;
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, zIndex: ring ? 2 : 1 }, place]}>
    <Pressable testID={`token-${one.key}`} accessible accessibilityRole={ring ? 'button' : 'image'} accessibilityLabel={`${ring ? 'Move ' : ''}${own.name} token ${one.token + 1}${mine ? ', yours' : `, ${one.name}`}: ${where}`} disabled={!ring || busy} hitSlop={12} onPress={() => onMove({ token: one.token })}
      style={[styles.token, { width: size, height: size, borderRadius: size / 2, backgroundColor: own.fill }, ring && { borderColor: color.black, borderWidth: 3 }]}><SvgXml xml={mark(own)} width={size * 0.66} height={size * 0.66} /></Pressable></Animated.View>;
}
export function Board({ room, busy, onMove }) {
  const { width, height } = useWindowDimensions(), side = Math.min(width - 56, height * 0.62, 560), unit = side / 15;
  const mine = room.status === 'playing' && room.turn === room.me, roll = mine && room.phase === 'roll', shown = room.play.dice || room.play.last?.dice;
  // The walks belong to the newest picture; drawing the same picture again keeps them.
  const seen = useRef({ room, walks: new Map() });
  if (seen.current.room !== room) {
    const before = seen.current.room, same = before.round === room.round && before.code === room.code, moves = same ? ludoMotion(before, room) : [];
    const wait = Math.max(0, ...moves.filter(move => !move.sentBack).map(move => (move.points.length - 1) * STEP));
    seen.current = { room, walks: new Map(moves.map(move => [move.key, { ...move, wait: move.sentBack ? wait : 0 }])) };
  }
  return <View style={{ alignItems: 'center', gap: 12 }}>
    <View style={{ width: side, height: side, borderRadius: 10, overflow: 'hidden' }}><SvgXml xml={ludoBoard} width={side} height={side} />
      {ludoTokens(room).map(one => <Token key={one.key} one={one} unit={unit} walk={seen.current.walks.get(one.key)} mine={one.id === room.me} busy={busy} onMove={onMove} />)}</View>
    {room.status === 'playing' && <Pressable testID="die" accessibilityRole="button" accessibilityLabel={roll ? 'Roll the dice' : shown ? `Dice: ${shown}` : 'Dice'} accessibilityState={{ disabled: !roll }} disabled={!roll || busy} onPress={() => onMove({ roll: true })} style={({ pressed }) => [styles.dice, pressed && { transform: [{ scale: 0.95 }] }]}>
      <View style={[styles.die, roll && { borderColor: color.marigold }]}>{dieFace(shown) ? <Die value={shown} size={52} /> : <Text strong style={{ fontSize: 28, color: color.black }}>?</Text>}</View>{roll && <Text strong style={{ fontSize: 17 }}>Tap to roll</Text>}</Pressable>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { position: 'absolute', left: 5, bottom: 5, width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }, roll: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
  token: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  dice: { flexDirection: 'row', alignItems: 'center', gap: 12 }, die: { width: 66, height: 66, borderRadius: 15, borderWidth: 4, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
});
