import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { mafiaActions, mafiaClock, mafiaNews, mafiaPrompt, mafiaRoles, mafiaTown } from '../../../public/ui/games/mafia.js';
import { Clock } from '../table/Places.js';
import { Button, Text } from '../ui.js';
import { color } from '../theme.js';

/** The town list takes the place of the seats while you play. */
export const ownSeats = true;
/** The whole stage goes dark at night. */
export const stageColor = room => room.status === 'playing' && room.phase === 'night' ? '#20275a' : null;
export const Badge = () => null;
function Folded({ title, open: first = false, style, children }) {
  const [open, setOpen] = useState(first);
  return <View style={style}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.fold}><Text strong style={{ fontSize: 14 }}>{title}{open ? ', tap to hide' : ', tap to show'}</Text></Pressable>{open && children}</View>;
}
function Person({ one, busy, onMove }) {
  const ink = one.chosen ? color.onMarigold : '#fff', votes = one.votes.length ? `${one.votes.length} ${one.votes.length === 1 ? 'vote' : 'votes'}: ${one.votes.join(', ')}` : '';
  const inside = <><Text strong numberOfLines={1} style={[{ color: ink }, one.out && styles.out]}>{one.name}</Text>{!!one.tag && <Text style={[styles.tag, { color: one.chosen ? ink : one.role === 'mafia' ? '#ffc9bf' : '#dfe3f5' }]}>{one.tag}</Text>}{!!votes && <Text strong style={[styles.tag, { color: one.chosen ? ink : color.marigold }]}>{votes}</Text>}</>;
  return one.move ? <Pressable testID={`pick-${one.id}`} accessibilityRole="button" accessibilityLabel={[one.name, one.tag, votes].filter(Boolean).join('. ')} accessibilityState={{ selected: one.chosen, disabled: busy }} disabled={busy} onPress={() => onMove(one.move)} style={({ pressed }) => [styles.person, { borderColor: '#ffffff73' }, one.chosen && styles.chosen, pressed && { opacity: 0.8 }]}>{inside}</Pressable>
    : <View accessible style={[styles.person, one.chosen && styles.chosen, one.out && { opacity: 0.65 }]}>{inside}</View>;
}
export function Board({ room, busy, onMove, offset }) {
  const play = room.play, role = mafiaRoles[play.role], playing = room.status === 'playing', prompt = mafiaPrompt(room);
  return <View style={{ gap: 12 }}>
    <Folded key={room.round} title="Your role" open style={styles.role}><View accessible style={{ alignItems: 'center', gap: 2, paddingBottom: 12 }}><Text strong style={{ fontSize: 24, lineHeight: 31, color: color.marigold }}>{role.name}</Text><Text style={{ textAlign: 'center' }}>{role.help}</Text></View></Folded>
    {playing && <View style={{ flexDirection: 'row', justifyContent: 'center' }}><Text>{mafiaClock(room)} </Text><Clock calm deadline={room.deadline} offset={offset} style={{ color: '#fff' }} /></View>}
    {!!prompt && <Text strong accessibilityLiveRegion="polite" style={{ textAlign: 'center', fontSize: 17 }}>{prompt}</Text>}
    {mafiaActions(room).map(one => <Button key={one.label} kind={room.phase === 'day' && !one.on ? 'primary' : 'secondary'} title={one.label} disabled={busy} onPress={() => onMove(one.move)} style={one.on && { borderWidth: 2, borderColor: color.marigold }} />)}
    <View style={styles.town}>{mafiaTown(room).map(one => <Person key={one.id} one={one} busy={busy} onMove={onMove} />)}</View>
    {play.news.length > 1 && <Folded title="What happened so far">{play.news.map((item, i) => <Text key={i} style={{ paddingVertical: 3 }}>{mafiaNews(room, item)}</Text>)}</Folded>}
  </View>;
}
const styles = StyleSheet.create({
  fold: { minHeight: 44, alignItems: 'center', justifyContent: 'center' }, role: { paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#00000033' },
  town: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, person: { flexGrow: 1, flexBasis: '46%', minHeight: 56, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000033' },
  chosen: { backgroundColor: color.marigold, borderColor: color.marigold }, out: { textDecorationLine: 'line-through' }, tag: { fontSize: 12.5, textAlign: 'center' },
});
