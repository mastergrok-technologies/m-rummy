import { StyleSheet, View } from 'react-native';
import { Text } from '../ui.js';
import { color } from '../theme.js';
import { cardName } from './CardFace.js';

export function Cards({ cards }) {
  return <View style={styles.cards}>{cards.map(card => <View key={card.id} style={styles.mini}><Text strong maxFontSizeMultiplier={1.1} style={{ fontSize: 13, color: card.suit === 'H' || card.suit === 'D' ? color.sindoor : color.black }}>{cardName(card)}</Text></View>)}</View>;
}
const names = { pure: 'Pure sequence', sequence: 'Sequence', set: 'Set' };
/** A finished hand: the winner's in its declared groups, any other sorted by suit. */
export function HandGroups({ hand = [], groups = [] }) {
  const cards = new Map(hand.map(card => [card.id, card])), declared = groups.map(group => ({ name: names[group.type], cards: group.ids.map(id => cards.get(id)).filter(Boolean) }));
  const shown = declared.length ? declared : [{ cards: [...hand].sort((a, b) => a.suit.localeCompare(b.suit) || a.rank - b.rank) }];
  return <View style={styles.groups}>{shown.map((group, i) => <View key={i} style={{ gap: 2 }}>{group.name && <Text soft style={{ fontSize: 11.5 }}>{group.name}</Text>}<Cards cards={group.cards} /></View>)}</View>;
}
const styles = StyleSheet.create({
  groups: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 }, cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  mini: { minWidth: 28, height: 28, paddingHorizontal: 4, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.card },
});
