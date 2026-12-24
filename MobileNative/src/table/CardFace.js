import { StyleSheet, View } from 'react-native';
import { Text } from '../ui.js';
import { color } from '../theme.js';

// \uFE0E asks for the plain symbol: some phones would draw a colour emoji instead.
export const suitSymbol = { S: '♠\uFE0E', H: '♥\uFE0E', D: '♦\uFE0E', C: '♣\uFE0E', J: '★\uFE0E' };
const rankName = { 0: 'JK', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const cardName = card => `${rankName[card.rank] || card.rank}${card.rank ? suitSymbol[card.suit] : ''}`;

export function CardFace({ card, width, height, wild, selected, drawn }) {
  const ink = card.suit === 'H' || card.suit === 'D' ? color.sindoor : card.rank ? color.black : '#7a4fb5', size = width * 0.34;
  return <View style={[styles.card, { width, height, borderRadius: width * 0.12 }, drawn && styles.drawn, selected && styles.selected]}>
    <View style={{ position: 'absolute', left: width * 0.06, top: height * 0.03, minWidth: size, alignItems: 'center' }}>
      <Text strong maxFontSizeMultiplier={1} style={{ color: ink, fontSize: size, lineHeight: size * 1.12, letterSpacing: card.rank === 10 ? -size * 0.12 : 0 }}>{rankName[card.rank] || card.rank}</Text>
      <Text maxFontSizeMultiplier={1} style={{ color: ink, fontSize: size * 0.8, lineHeight: size }}>{suitSymbol[card.suit]}</Text>
    </View>
    <Text maxFontSizeMultiplier={1} style={{ position: 'absolute', right: width * 0.08, bottom: height * 0.04, color: ink, fontSize: width * 0.52, lineHeight: width * 0.62 }}>{suitSymbol[card.suit]}</Text>
    {wild && <View style={[styles.wild, { left: width * 0.08, bottom: height * 0.05, width: width * 0.2, height: width * 0.2 }]} />}
  </View>;
}
export function CardBack({ width, height }) {
  return <View style={[styles.card, { width, height, borderRadius: width * 0.12, backgroundColor: color.sindoor, padding: width * 0.08 }]}>
    <View style={{ flex: 1, borderRadius: width * 0.07, borderWidth: 1.5, borderColor: '#f3c9bd', alignItems: 'center', justifyContent: 'center' }}><Text maxFontSizeMultiplier={1} style={{ color: '#f3c9bd', fontSize: width * 0.42, lineHeight: width * 0.52 }}>{suitSymbol.C}</Text></View>
  </View>;
}
const styles = StyleSheet.create({
  card: { backgroundColor: color.card, borderWidth: 1, borderColor: color.cardEdge, overflow: 'hidden' },
  drawn: { borderWidth: 2, borderColor: '#3cb68b' }, selected: { borderWidth: 2.5, borderColor: color.marigold },
  wild: { position: 'absolute', borderRadius: 99, backgroundColor: color.marigold },
});
