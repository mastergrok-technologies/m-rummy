import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { color } from '../theme.js';

const tints = { X: color.sindoor, O: color.felt };
function Mark({ mark, size, tint = tints[mark] }) {
  return <Svg width={size} height={size} viewBox="0 0 40 40" accessible={false}>{mark === 'X' ? <Path d="M9 9l22 22M31 9L9 31" stroke={tint} strokeWidth={6} strokeLinecap="round" /> : <Circle cx={20} cy={20} r={12} fill="none" stroke={tint} strokeWidth={6} />}</Svg>;
}
/** The mark beside a player's name. */
export function Badge({ room, player }) {
  const mark = room.play?.marks?.[player.id];
  return tints[mark] ? <View accessible accessibilityLabel={`Plays ${mark}`} style={styles.badge}><Mark mark={mark} size={20} /></View> : null;
}
export function Board({ room, busy, onMove }) {
  const { width, height } = useWindowDimensions(), side = Math.min(width - 60, height * 0.52, 420), cell = (side - 32) / 3;
  const mine = room.status === 'playing' && room.turn === room.me, line = room.result?.line || [];
  return <View style={[styles.board, { width: side, height: side }]}>{room.play.cells.map((mark, i) => {
    const won = line.includes(i), known = tints[mark] ? mark : '';
    return <Pressable key={i} testID={`cell-${i}`} accessibilityRole="button" accessibilityLabel={`Row ${Math.floor(i / 3) + 1}, column ${i % 3 + 1}: ${known || 'empty'}`} accessibilityState={{ disabled: !!known || !mine }} disabled={!!known || !mine || busy} onPress={() => onMove({ cell: i })}
      style={({ pressed }) => [styles.cell, { width: cell, height: cell }, pressed && { backgroundColor: '#ffefcb' }, room.play.last === i && styles.last, won && styles.won]}>
      {!!known && <Animated.View entering={ZoomIn.duration(160)}><Mark mark={known} size={cell * 0.74} tint={won ? (known === 'X' ? '#8f1f14' : '#064532') : undefined} /></Animated.View>}</Pressable>;
  })}</View>;
}
const styles = StyleSheet.create({
  badge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
  board: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', gap: 8, padding: 8, borderRadius: 18, backgroundColor: 'rgba(0,0,0,.2)' },
  cell: { alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: color.card }, last: { borderWidth: 3, borderColor: color.brass }, won: { backgroundColor: color.marigold, borderWidth: 0 },
});
