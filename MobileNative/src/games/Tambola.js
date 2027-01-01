import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { markedNumbers, prizeStates, spokenCall, ticketNumbers } from '../../../public/ui/games/tambola.js';
import { saveSettings, useSettings } from '../settings.js';
import { Clock } from '../table/Places.js';
import { Text } from '../ui.js';
import { feel } from '../feel.js';
import { color } from '../theme.js';

const KEY = 'm-rummy-marks', quiet = () => { /* Marked again by hand. */ };
const say = text => { try { Speech.stop(); Speech.speak(text, { language: 'en-IN' }); } catch { /* The number is on screen. */ } };
/** The numbers you marked, for one round of one table, on this phone only. */
function useMarks(round) {
  const [kept, setKept] = useState({ round, marks: [] }), marks = kept.round === round ? kept.marks : [];
  useEffect(() => { let here = true; AsyncStorage.getItem(KEY).then(saved => { const old = saved && JSON.parse(saved); if (here && old?.round === round) setKept(now => now.round === round && now.marks.length ? now : old); }).catch(quiet); return () => { here = false; }; }, [round]);
  const save = next => { const value = { round, marks: next }; setKept(value); AsyncStorage.setItem(KEY, JSON.stringify(value)).catch(quiet); };
  return [marks, save];
}
/** How many prizes a player has won this game. */
export function Badge({ room, player }) {
  const count = Object.values(room.play?.wins || {}).filter(win => win.ids.includes(player.id)).length;
  return count ? <View accessible accessibilityLabel={`${count} ${count === 1 ? 'prize' : 'prizes'} this game`} style={styles.won}><Text strong style={{ fontSize: 13, color: color.onMarigold }}>★ {count}</Text></View> : null;
}
function Toggle({ title, value, onPress }) {
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={onPress} style={[styles.toggle, value && { backgroundColor: '#fff' }]}><Text strong style={[{ fontSize: 14 }, value && { color: color.black }]}>{title}</Text></Pressable>;
}
export function Board({ room, busy, onMove, offset, say: tell }) {
  const { tambolaAuto: auto, tambolaAloud: aloud } = useSettings(), [marks, setMarks] = useMarks(`${room.code}:${room.round}`), [all, setAll] = useState(false);
  const { ticket, called } = room.play, playing = room.status === 'playing', now = called.at(-1), marked = markedNumbers(room, { marks: new Set(marks), auto }), heard = useRef({ round: room.round, count: called.length });
  useEffect(() => {
    const old = heard.current; heard.current = { round: room.round, count: called.length };
    // Only a number called while you look on is read out, not the ones you missed.
    if (aloud && playing && old.round === room.round && called.length > old.count) say(spokenCall(called.at(-1)));
  }, [called.length, room.round]);
  useEffect(() => () => { Speech.stop(); }, []);
  const mark = number => {
    if (!called.includes(number)) { feel.refuse(); tell(`${number} has not been called yet.`, true); return; }
    feel.tick(); setMarks(marks.includes(number) ? marks.filter(one => one !== number) : [...marks, number]);
  };
  // Numbers marked for you stay marked when you take over.
  const toggleAuto = () => { if (auto) setMarks([...new Set([...marks, ...ticketNumbers(room).filter(number => called.includes(number))])]); saveSettings({ tambolaAuto: !auto }); };
  return <View style={{ gap: 12 }}>
    {playing && <View style={styles.caller}><View accessible={false} style={styles.ball}><Text strong maxFontSizeMultiplier={1} style={{ fontSize: 32, color: color.onMarigold }}>{now || '…'}</Text></View>
      <View style={{ flexShrink: 1, gap: 7 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap' }}><Text style={styles.onFelt}>{called.length} of 90 called, next in </Text><Clock calm deadline={room.deadline} offset={offset} style={{ color: '#fff' }} /></View>
        <View accessible accessibilityLabel={`Before that: ${called.slice(-6, -1).reverse().join(', ') || 'none'}`} style={{ flexDirection: 'row', gap: 6, minHeight: 30 }}>{called.slice(-6, -1).reverse().map(number => <View key={number} style={styles.recent}><Text strong maxFontSizeMultiplier={1} style={{ fontSize: 13 }}>{number}</Text></View>)}</View></View></View>}
    <View accessibilityLabel="Your ticket" style={styles.ticket}>{ticket.map((row, r) => <View key={r} style={{ flexDirection: 'row', gap: 3 }}>{row.map((number, c) => number
      ? <Pressable key={c} testID={`number-${number}`} accessibilityRole="checkbox" accessibilityLabel={`${number}`} accessibilityState={{ checked: marked.has(number), disabled: !playing || auto }} disabled={!playing || auto} onPress={() => mark(number)} style={[styles.number, marked.has(number) && { backgroundColor: color.sindoor }]}><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 17, color: marked.has(number) ? '#fff' : color.black }}>{number}</Text></Pressable>
      : <View key={c} style={[styles.number, { backgroundColor: '#fbe3b1' }]} />)}</View>)}</View>
    {playing && <View style={styles.toggles}><Toggle title="Mark for me" value={auto} onPress={toggleAuto} /><Toggle title="Read aloud" value={aloud} onPress={() => { if (aloud) Speech.stop(); else say('Reading the numbers'); saveSettings({ tambolaAloud: !aloud }); }} /></View>}
    <View style={styles.prizes}>{prizeStates(room).map(one => {
      const gone = one.taken && !one.share;
      return <Pressable key={one.key} testID={`claim-${one.key}`} accessibilityRole="button" accessibilityLabel={`${one.name}. ${one.taken ? `${one.share ? 'Share with ' : 'Won by '}${one.names.join(', ')}` : one.help}`} accessibilityState={{ disabled: !one.canClaim }} disabled={!one.canClaim || busy} onPress={() => onMove({ claim: one.key })}
        style={({ pressed }) => [styles.prize, one.key === 'house' && { flexBasis: '100%' }, gone ? styles.gone : !one.canClaim && { opacity: 0.6 }, one.mine && { borderColor: color.marigold }, pressed && { opacity: 0.8 }]}>
        <Text strong numberOfLines={1} style={{ fontSize: 16, color: gone ? '#fff' : color.onMarigold }}>{one.name}</Text><Text numberOfLines={1} style={{ fontSize: 12.5, color: gone ? '#dcefe6' : color.onMarigold }}>{one.taken ? `${one.share ? 'Share with ' : ''}${one.names.join(', ')}` : one.help}</Text></Pressable>;
    })}</View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text strong>{all ? 'Hide all numbers' : 'Show all numbers'}</Text></Pressable>
    {all && <View style={{ gap: 3 }}>{Array.from({ length: 9 }, (_, r) => <View key={r} style={{ flexDirection: 'row', gap: 3 }}>{Array.from({ length: 10 }, (_, c) => { const number = r * 10 + c + 1, on = called.includes(number); return <View key={c} style={[styles.small, on && { backgroundColor: number === now ? color.marigold : color.card }]}><Text strong={on} maxFontSizeMultiplier={1} style={{ fontSize: 12.5, color: on ? color.black : '#cfe6dc' }}>{number}</Text></View>; })}</View>)}</View>}
  </View>;
}
const styles = StyleSheet.create({
  won: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, backgroundColor: color.marigold }, onFelt: { color: '#dcefe6' },
  caller: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }, ball: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: color.marigold, borderWidth: 4, borderColor: '#ffe2a3' },
  recent: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff26' },
  ticket: { gap: 3, padding: 6, borderRadius: 12, backgroundColor: '#d98c00' }, number: { flex: 1, height: 46, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
  toggles: { flexDirection: 'row', justifyContent: 'center', gap: 10 }, toggle: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: '#ffffff66', alignItems: 'center', justifyContent: 'center' },
  prizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, prize: { flexGrow: 1, flexBasis: '46%', minHeight: 56, paddingHorizontal: 8, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: color.marigold }, gone: { backgroundColor: '#00000033' },
  small: { flex: 1, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000033' },
});
