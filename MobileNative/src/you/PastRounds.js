import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { roundDelta, roundTitle, roundWhen } from '../../../public/ui/round-history.js';
import { Button, number, Sheet, Text } from '../ui.js';
import { color } from '../theme.js';
import { Cards, HandGroups } from '../table/HandGroups.js';
import { Amount, Loaded, Pager, useLoaded } from './Loaded.js';

const outcome = round => round.wonGame ? 'You won the game' : round.won ? 'You won' : `${round.winnerName} won. You ${round.dropped ? 'dropped for' : 'had'} ${round.penalty ?? 0} points`;
function List({ game, offset, onMove, onOpen }) {
  const page = useLoaded(offset, () => game.read.rounds(offset));
  return <Loaded page={page}>{({ rounds, total }) => <View style={{ gap: 10 }}>
    <Text soft>Your last 50 rounds. Tap one to see everyone’s cards.</Text>
    {rounds.map(round => <Pressable key={round.id} accessibilityRole="button" onPress={() => onOpen(round.id)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
      <View style={{ flex: 1, gap: 1 }}><Text strong>{roundTitle(round, number)}{round.practice ? ', practice' : ''}</Text><Text style={{ fontSize: 14, color: round.won ? color.marigold : color.text }}>{outcome(round)}</Text><Text soft style={{ fontSize: 13 }}>{roundWhen(round.time)}</Text></View>
      {roundDelta(round) ? <Amount value={roundDelta(round)} /> : null}</Pressable>)}
    {!rounds.length && <Text>No rounds yet. Finish a round at any table and it will appear here.</Text>}
    <Pager offset={offset} shown={rounds.length} total={total} onMove={onMove} /></View>}</Loaded>;
}
function Round({ game, id }) {
  const page = useLoaded(id, () => game.read.round(id));
  return <Loaded page={page}>{round => <View style={{ gap: 14 }}>
    <View style={{ gap: 2 }}><Text strong style={{ fontSize: 18 }}>{roundTitle(round, number)}</Text><Text>{outcome(round)}</Text><Text soft>{roundWhen(round.time)}, table {round.room}</Text></View>
    {round.indicator && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text soft>Joker</Text><Cards cards={[round.indicator]} /></View>}
    {[...round.scores].sort((a, b) => b.winner - a.winner || a.penalty - b.penalty).map((score, index) => <View key={index} style={styles.player}>
      <View style={{ flexDirection: 'row', gap: 8 }}><Text strong numberOfLines={1} style={{ flex: 1 }}>{score.you ? 'You' : score.name}</Text><Text soft>{score.dropped ? 'Dropped, ' : ''}+{score.penalty}, total {score.total}</Text></View>
      <HandGroups hand={score.hand} groups={score.winner ? round.groups : []} /></View>)}
  </View>}</Loaded>;
}
export function PastRounds({ game, onClose }) {
  const [offset, setOffset] = useState(0), [open, setOpen] = useState(null);
  // Back goes from a round to the list, then out.
  return <Sheet title={open ? 'Round' : 'Past rounds'} onClose={open ? () => setOpen(null) : onClose} footer={open && <Button kind="secondary" title="All rounds" onPress={() => setOpen(null)} />}>
    {open ? <Round game={game} id={open} /> : <List game={game} offset={offset} onMove={setOffset} onOpen={setOpen} />}</Sheet>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: color.line }, player: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: color.line },
});
