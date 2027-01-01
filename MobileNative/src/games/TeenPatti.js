import { StyleSheet, View } from 'react-native';
import { cardWords, pattiActions, pattiChange, pattiHands, pattiSeat, pattiUnit } from '../../../public/ui/games/teenpatti.js';
import { CardBack, CardFace } from '../table/CardFace.js';
import { Button, number, Text } from '../ui.js';
import { color } from '../theme.js';

/** Who has looked and who has packed matters all the time, so it stands under each name. */
export const badgeBelow = true;
export function Badge({ room, player }) {
  const seat = pattiSeat(room, player);
  return seat ? <View style={[styles.badge, seat.out && { opacity: 0.7 }]}><Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 12.5 }}><Text strong style={{ fontSize: 12.5 }}>{seat.word}</Text> {seat.put}</Text></View> : null;
}
function Cards({ cards, width, label }) {
  const height = width * 1.4;
  return <View accessible accessibilityLabel={label || cards.map(cardWords).join(', ')} style={{ flexDirection: 'row', gap: width * 0.09 }}>{cards ? cards.map(card => <CardFace key={`${card.suit}${card.rank}`} card={card} width={width} height={height} />) : [0, 1, 2].map(i => <CardBack key={i} width={width} height={height} />)}</View>;
}
export function Board({ room, busy, onMove }) {
  const play = room.play, playing = room.status === 'playing', packed = !!play.packed[room.me], hands = pattiHands(room), change = pattiChange(room), actions = pattiActions(room), unit = pattiUnit(room);
  const mine = play.dealt && (playing || !hands.some(hand => hand.id === room.me));
  return <View style={{ gap: 12 }}>
    <View accessible style={{ alignItems: 'center' }}><Text strong style={{ fontSize: 14 }}>Pot</Text><Text strong style={styles.pot}>{number(play.pot)}</Text><Text style={styles.onFelt}>{unit}{playing ? `, everyone shows at ${number(play.limit)}` : ''}</Text></View>
    {!!change && <Text strong style={{ textAlign: 'center', fontSize: 17 }}>{change}</Text>}
    {hands.map(hand => <View key={hand.id} style={[styles.hand, hand.won && styles.won]}><View style={{ flex: 1 }}><Text strong numberOfLines={1}>{hand.name}</Text><Text style={styles.onFelt}>{hand.rank}{hand.won ? ', wins' : ''}</Text></View><Cards cards={hand.cards} width={42} /></View>)}
    {mine ? <View style={{ alignItems: 'center', gap: 8 }}><View style={packed && { opacity: 0.5 }}><Cards cards={play.hand} width={84} label={play.hand ? undefined : 'Your cards, face down'} /></View>
      {(!!play.hand || packed) && <Text strong>{[play.hand && play.handName, packed && playing && 'You packed'].filter(Boolean).join(', ')}</Text>}
      {playing && !play.hand && !packed && <Button small kind="secondary" title="See my cards" disabled={busy} onPress={() => onMove({ move: 'see' })} />}</View>
      : playing && !play.dealt && <Text strong style={{ textAlign: 'center' }}>You sit this round out: you need 10 play points.</Text>}
    {actions.length > 0 && <View style={styles.actions}>{actions.map(one => <Button key={one.move} kind={one.main ? 'primary' : 'secondary'} title={one.label} disabled={busy} onPress={() => onMove({ move: one.move })} style={{ flexGrow: 1, flexBasis: one.main && actions.length % 2 ? '100%' : '46%' }} />)}</View>}
    {playing && play.dealt && !packed && <Text style={[styles.onFelt, { textAlign: 'center' }]}>You have {number(play.left)} {unit} left</Text>}
  </View>;
}
const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 99, backgroundColor: '#ffffff26' },
  pot: { fontSize: 36, lineHeight: 44, color: color.marigold }, onFelt: { fontSize: 13.5, color: '#dcefe6' },
  hand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 2, borderColor: 'transparent', backgroundColor: '#00000033' }, won: { borderColor: color.marigold, backgroundColor: '#f0a21a33' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
