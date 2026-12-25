import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { leaderboardPeriods } from '../../../public/ui/leaderboard.js';
import { Avatar, Choice, number, Sheet, Text } from '../ui.js';
import { color } from '../theme.js';
import { Loaded, useLoaded } from './Loaded.js';

function Row({ entry }) {
  return <View style={[styles.row, entry.you && { backgroundColor: color.raised }]}>
    <Text strong style={{ width: 30, fontSize: 17, color: entry.rank && entry.rank <= 3 ? color.marigold : color.text }}>{entry.rank ?? '–'}</Text><Avatar person={entry} size={38} />
    <View style={{ flex: 1 }}><Text strong numberOfLines={1}>{entry.you ? 'You' : entry.name}</Text><Text soft style={{ fontSize: 13 }}>{entry.rank ? `${number(entry.wins)} ${entry.wins === 1 ? 'win' : 'wins'}` : 'Not ranked yet'}</Text></View>
    <Text strong style={{ fontSize: 16, fontVariant: ['tabular-nums'] }}>{number(entry.earned)}</Text></View>;
}
export function Leaderboard({ game, onClose }) {
  const [period, setPeriod] = useState('week'), [who, setWho] = useState('all'), page = useLoaded(`${period} ${who}`, () => game.read.leaderboard(period, who === 'friends'));
  return <Sheet title="Leaderboard" onClose={onClose}>
    <Choice label="Players" choices={[['all', 'Everyone'], ['friends', 'Friends']]} value={who} onChange={setWho} />
    <Choice label="Period" choices={leaderboardPeriods} value={period} onChange={setPeriod} />
    <Text soft>{period === 'week' ? 'Play points won in the last 7 days.' : 'Play points won since the tables opened.'} Bonuses don’t count.</Text>
    <Loaded page={page}>{({ entries, me }) => <View style={{ gap: 4 }}>
      {entries.map((entry, index) => <Row key={index} entry={entry} />)}
      {!entries.length && <Text>{who === 'friends' ? 'You and your friends have no wins here yet.' : 'No wins yet. Win a round against friends to be the first.'}</Text>}
      {me && !entries.some(entry => entry.you) && <Row entry={me} />}</View>}</Loaded>
  </Sheet>;
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 10, borderRadius: 12 } });
