import { StyleSheet, View } from 'react-native';
import { number, Sheet, Text } from '../ui.js';
import { color } from '../theme.js';
import { Icon } from '../icons.js';
import { Loaded, useLoaded } from './Loaded.js';

const day = time => new Date(time).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
export function Stats({ game, onClose }) {
  const page = useLoaded('stats', () => game.read.profile());
  return <Sheet title="Stats and badges" onClose={onClose}><Loaded page={page}>{({ stats }) => {
    const figures = [['Rounds played', number(stats.played)], ['Wins', number(stats.won)], ['Win rate', `${stats.winRate}%`], ['Best win streak', number(stats.bestStreak)], ['Streak now', number(stats.streak)], ['Wins by declaring', number(stats.declared)],
      ['Biggest win', stats.biggestWin ? `+${number(stats.biggestWin)}` : '–'], ['Lowest losing hand', stats.lowestPenalty ?? '–'], ['Drops', number(stats.dropped)], ['Pool and Deals games won', number(stats.gamesWon)]];
    return <View style={{ gap: 22 }}>
      <View style={styles.figures}>{figures.map(([name, value]) => <View key={name} accessible style={styles.figure}><Text strong style={{ fontSize: 22 }}>{value}</Text><Text soft style={{ fontSize: 13 }}>{name}</Text></View>)}</View>
      <View style={{ gap: 6 }}><Text strong style={styles.heading}>By game</Text>{[['points', 'Points'], ['pool', 'Pool'], ['deals', 'Deals']].map(([key, name]) => <View key={key} style={{ flexDirection: 'row' }}><Text style={{ flex: 1 }}>{name}</Text><Text soft>{number(stats.modes[key].won)} won of {number(stats.modes[key].played)}</Text></View>)}</View>
      <View style={{ gap: 12 }}><Text strong style={styles.heading}>Badges, {stats.badges.filter(badge => badge.earnedAt).length} of {stats.badges.length}</Text>
        {stats.badges.map(badge => <View key={badge.key} accessible style={[styles.badge, !badge.earnedAt && { opacity: 0.6 }]}><Icon name="badge" size={30} tint={badge.earnedAt ? color.marigold : color.muted} />
          <View style={{ flex: 1 }}><Text strong>{badge.title}</Text><Text soft style={{ fontSize: 13 }}>{badge.detail}</Text></View><Text soft style={{ fontSize: 13 }}>{badge.earnedAt ? day(badge.earnedAt) : 'Not yet'}</Text></View>)}</View>
      <Text soft>Every finished round counts, practice too. Counting since {day(stats.since)}.</Text></View>;
  }}</Loaded></Sheet>;
}
const styles = StyleSheet.create({
  heading: { fontSize: 18 }, figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }, figure: { width: '50%', paddingRight: 8 }, badge: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
