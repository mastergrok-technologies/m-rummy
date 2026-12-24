import { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { roundOutcome } from '../../../public/board-state.js';
import { modeProgress } from '../../../public/ui/game-modes.js';
import { pointsLine } from '../../../public/ui/round-results.js';
import { Button, number, Text } from '../ui.js';
import { modeLabel } from '../modes.js';
import { color } from '../theme.js';
import { cardName } from './CardFace.js';
import { Countdown } from './WaitingRoom.js';

function Panel({ insets, children, actions }) {
  return <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.shade}>
    <View style={[styles.panel, { marginTop: insets.top + 10, marginBottom: insets.bottom + 10, marginLeft: insets.left + 16, marginRight: insets.right + 16 }]}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 10 }}>{children}</ScrollView><View style={styles.actions}>{actions}</View></View></Animated.View>;
}
export function Confirm({ insets, title, detail, yes, onYes, onNo }) {
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { onNo(); return true; }); return () => back.remove(); }, [onNo]);
  return <Panel insets={insets} actions={<><Button kind="secondary" title="Keep playing" onPress={onNo} /><Button title={yes} onPress={onYes} /></>}>
    <Text display style={styles.title}>{title}</Text><Text>{detail}</Text></Panel>;
}
function Cards({ cards }) {
  return <View style={styles.cards}>{cards.map(card => <View key={card.id} style={styles.mini}><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 13, color: card.suit === 'H' || card.suit === 'D' ? color.sindoor : color.black }}>{cardName(card)}</Text></View>)}</View>;
}
const groupNames = { pure: 'Pure sequence', sequence: 'Sequence', set: 'Set' };
export function Results({ game, insets, onChat, onMenu }) {
  const { room, busy, unread } = game, { result } = room, outcome = roundOutcome(room), host = room.host === room.me, over = room.mode !== 'points' && room.game?.over;
  const scores = [...result.scores].sort((a, b) => (b.id === result.winner) - (a.id === result.winner) || a.penalty - b.penalty), deltas = result.pointsAward?.deltas || {};
  // The website's own sentence about play points, without its markup.
  const points = pointsLine(room, text => text, number).replace(/<[^>]+>/g, '');
  const title = over ? room.game.winner ? `${room.game.winner === room.me ? 'You' : room.game.winnerName} won the game` : 'Game over' : outcome?.won ? 'You won the round' : `${result.winnerName} won the round`;
  return <Panel insets={insets} actions={<><Countdown room={room} offset={game.clockOffset} style={{ flex: 1 }} /><Button kind="plain" title="Leave" disabled={busy} onPress={game.leave} /><Button kind="plain" title="Scores" onPress={onMenu} /><Button kind="secondary" title={unread ? `Chat (${unread})` : 'Chat'} onPress={onChat} />
    {host ? <Button title={over ? 'New game' : 'Deal next round'} busy={busy} onPress={() => game.act(over ? 'newGame' : 'start')} /> : !room.quick && <Text soft>Your host deals next.</Text>}</>}>
    <Text display style={styles.title}>{title}</Text>
    <Text>{result.reason === 'last-player' ? 'Everyone else dropped.' : 'The declaration was valid.'}{room.mode !== 'points' ? ` ${modeLabel(room.mode, room.target)}: ${modeProgress(room)}.` : ''}</Text>
    {scores.map(score => {
      const cards = new Map((score.hand || []).map(card => [card.id, card])), won = score.id === result.winner, delta = Number(deltas[score.id]) || 0;
      const groups = won ? (result.groups || []).map(group => ({ name: groupNames[group.type], cards: group.ids.map(id => cards.get(id)).filter(Boolean) })) : [];
      return <View key={score.id} style={styles.row}><View style={{ width: 124 }}><Text strong numberOfLines={1}>{score.id === room.me ? 'You' : score.name}</Text><Text soft style={{ fontSize: 13 }}>{score.dropped ? 'Dropped, ' : ''}+{score.penalty}, total {score.total}</Text>{!!delta && <Text strong style={{ fontSize: 13, color: delta > 0 ? '#7fd9b4' : color.danger }}>{delta > 0 ? '+' : '−'}{number(Math.abs(delta))} play points</Text>}</View>
        <View style={styles.groups}>{(groups.length ? groups : [{ cards: [...cards.values()].sort((a, b) => a.suit.localeCompare(b.suit) || a.rank - b.rank) }]).map((group, i) => <View key={i} style={{ gap: 2 }}>{group.name && <Text soft style={{ fontSize: 11.5 }}>{group.name}</Text>}<Cards cards={group.cards} /></View>)}</View></View>;
    })}
    {!!points && <Text soft>{points}</Text>}</Panel>;
}
const styles = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, backgroundColor: 'rgba(13,16,38,.72)', alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 700, flexShrink: 1, alignSelf: 'center', borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  title: { fontSize: 28, lineHeight: 38 }, actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }, groups: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 }, mini: { minWidth: 28, height: 28, paddingHorizontal: 4, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
});
