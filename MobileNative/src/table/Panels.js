import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { roundOutcome } from '../../../public/board-state.js';
import { Button, Text } from '../ui.js';
import { color } from '../theme.js';
import { cardName } from './CardFace.js';

function Panel({ insets, children, actions }) {
  return <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.shade}>
    <View style={[styles.panel, { marginTop: insets.top + 10, marginBottom: insets.bottom + 10, marginLeft: insets.left + 16, marginRight: insets.right + 16 }]}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 10 }}>{children}</ScrollView><View style={styles.actions}>{actions}</View></View></Animated.View>;
}
export function Confirm({ insets, title, detail, yes, onYes, onNo }) {
  return <Panel insets={insets} actions={<><Button kind="secondary" title="Keep playing" onPress={onNo} /><Button title={yes} onPress={onYes} /></>}>
    <Text display style={styles.title}>{title}</Text><Text>{detail}</Text></Panel>;
}
export function Lobby({ game, insets }) {
  const { room, busy, act } = game, host = room.host === room.me;
  return <Panel insets={insets} actions={<><Button kind="plain" title="Leave" disabled={busy} onPress={game.leave} />{host && <Button kind="secondary" title="Add a bot" disabled={busy || room.players.length >= 6} onPress={() => act('addBot', { level: 'medium' })} />}{host && <Button title="Deal the cards" busy={busy} disabled={room.players.length < 2} onPress={() => act('start')} />}</>}>
    <Text display style={styles.title}>{host ? 'Waiting for players' : 'Waiting for the host to deal'}</Text>
    <Text selectable>Table code: <Text strong style={{ fontSize: 18, letterSpacing: 1.5 }}>{room.code}</Text></Text>
    <Text>At the table: {room.players.map(player => player.id === room.me ? 'You' : player.name).join(', ')}</Text></Panel>;
}
function Cards({ cards }) {
  return <View style={styles.cards}>{cards.map(card => <View key={card.id} style={styles.mini}><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 13, color: card.suit === 'H' || card.suit === 'D' ? color.sindoor : color.black }}>{cardName(card)}</Text></View>)}</View>;
}
export function Results({ game, insets }) {
  const { room, busy } = game, { result } = room, outcome = roundOutcome(room), host = room.host === room.me, over = room.mode !== 'points' && room.game?.over;
  const scores = [...result.scores].sort((a, b) => (b.id === result.winner) - (a.id === result.winner) || a.penalty - b.penalty);
  const reward = outcome?.reward ? ` You ${outcome.reward > 0 ? 'win' : 'pay'} ${Math.abs(outcome.reward)} play points.` : '';
  return <Panel insets={insets} actions={<><Button kind="plain" title="Leave" disabled={busy} onPress={game.leave} />{host ? <Button title={over ? 'New game' : 'Deal the next round'} busy={busy} onPress={() => game.act(over ? 'newGame' : 'start')} /> : <Text style={{ color: color.muted }}>Your host deals the next round.</Text>}</>}>
    <Text display style={styles.title}>{outcome?.won ? 'You won the round' : `${result.winnerName} won the round`}</Text>
    <Text>{result.reason === 'last-player' ? 'Everyone else dropped.' : 'The declaration was valid.'}{reward}</Text>
    {scores.map(score => {
      const cards = new Map((score.hand || []).map(card => [card.id, card])), groups = score.id === result.winner ? (result.groups || []).map(group => group.ids.map(id => cards.get(id)).filter(Boolean)) : [];
      return <View key={score.id} style={styles.row}><View style={{ width: 118 }}><Text strong numberOfLines={1}>{score.id === room.me ? 'You' : score.name}</Text><Text style={{ fontSize: 13, color: color.muted }}>+{score.penalty}, total {score.total}</Text></View>
        <View style={styles.groups}>{(groups.length ? groups : [[...cards.values()].sort((a, b) => a.suit.localeCompare(b.suit) || a.rank - b.rank)]).map((group, i) => <Cards key={i} cards={group} />)}</View></View>;
    })}</Panel>;
}
const styles = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, backgroundColor: 'rgba(13,16,38,.72)', alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 660, flexShrink: 1, alignSelf: 'center', borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  title: { fontSize: 28, lineHeight: 38 }, actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }, groups: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 }, mini: { minWidth: 28, height: 28, paddingHorizontal: 4, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
});
