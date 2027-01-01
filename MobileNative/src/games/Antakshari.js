import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { songClock, songLetters, songNews, songPart, songPrompt, songRound, songScore } from '../../../public/ui/games/antakshari.js';
import { Clock } from '../table/Places.js';
import { Button, Text } from '../ui.js';
import { color } from '../theme.js';

export const badgeBelow = true;
/** Songs that counted, who is singing, and how each player votes. */
export function Badge({ room, player }) {
  const score = songScore(room, player), playing = room.status === 'playing', singing = playing && room.play.singer === player.id, vote = playing && room.phase === 'vote' ? room.play.votes[player.id] : undefined, ink = singing ? color.onMarigold : '#fff';
  return score ? <View accessible accessibilityLabel={`${singing ? 'Singing, ' : ''}${score}${vote === undefined ? '' : vote ? ', voted yes' : ', voted no'}`} style={[styles.badge, singing && { backgroundColor: color.marigold }]}><Text strong numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 12.5, color: ink }}>{singing ? '♪ ' : ''}{score}{vote === undefined ? '' : vote ? ' · yes' : ' · no'}</Text></View> : null;
}
export function Board({ room, busy, onMove, offset }) {
  const play = room.play, playing = room.status === 'playing', part = songPart(room), vote = play.votes[room.me], [all, setAll] = useState(false), picked = { borderWidth: 2.5, borderColor: '#fff' };
  return <View style={{ gap: 12 }}>
    {playing && <><View accessible accessibilityLabel={`Sing from ${play.letter}`} style={styles.letter}><Text strong maxFontSizeMultiplier={1} style={{ fontSize: 52, lineHeight: 64, color: color.sindoor }}>{play.letter}</Text></View>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}><Text>{songRound(room)}, {songClock(room).toLowerCase()} </Text><Clock calm deadline={room.deadline} offset={offset} style={{ color: '#fff' }} /></View>
      <Text strong accessibilityLiveRegion="polite" style={{ textAlign: 'center', fontSize: 17 }}>{songPrompt(room)}</Text></>}
    {part === 'sing' && <><View style={styles.keys}>{songLetters.map(letter => <Pressable key={letter} testID={`letter-${letter}`} accessibilityRole="button" accessibilityLabel={`Ended on ${letter}`} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => onMove({ letter })} style={({ pressed }) => [styles.key, pressed && { backgroundColor: color.marigold }]}><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 20, color: color.black }}>{letter}</Text></Pressable>)}</View>
      <Button kind="secondary" title="Pass" disabled={busy} onPress={() => onMove({ pass: true })} /></>}
    {part === 'vote' && <View style={{ flexDirection: 'row', gap: 10 }}><Button kind="secondary" title="No" disabled={busy} onPress={() => onMove({ vote: false })} style={[{ flex: 1 }, vote === false && picked]} /><Button title="Yes, it counts" disabled={busy} onPress={() => onMove({ vote: true })} style={[{ flex: 1 }, vote === true && picked]} /></View>}
    {play.news.length > 1 && <View><Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text strong>{all ? 'Hide the songs so far' : 'Show the songs so far'}</Text></Pressable>{all && play.news.map((item, i) => <Text key={i} style={{ paddingVertical: 3 }}>{songNews(room, item)}</Text>)}</View>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 99, backgroundColor: '#ffffff26' },
  letter: { alignSelf: 'center', width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card, borderWidth: 5, borderColor: color.marigold },
  keys: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, key: { flexGrow: 1, flexBasis: '14%', height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
});
