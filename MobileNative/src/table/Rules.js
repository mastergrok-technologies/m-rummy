import { View } from 'react-native';
import { tutorialSteps } from '../../../public/tutorial.js';
import { Sheet, Text } from '../ui.js';
import { CardFace } from './CardFace.js';
/** The website's teaching steps and house rules, on one page. */
export function Rules({ onClose }) {
  return <Sheet title="How to play" onClose={onClose} wide>{tutorialSteps.map(step => <View key={step.title} style={{ gap: 8, paddingBottom: 10 }}><Text strong style={{ fontSize: 17 }}>{step.title}</Text><Text style={{ lineHeight: 22 }}>{step.text}</Text>
    {!!step.cards.length && <View accessible={false} style={{ flexDirection: 'row', gap: 6 }}>{step.cards.map((card, i) => <CardFace key={i} card={card} width={46} height={66} />)}</View>}<Text soft style={{ lineHeight: 20 }}>{step.note}</Text></View>)}
    <View style={{ gap: 8 }}><Text strong style={{ fontSize: 17 }}>Turns and drops</Text><Text style={{ lineHeight: 22 }}>You have 60 seconds a turn. If time runs out, the table draws and discards for you. Dropping before your first turn costs 20 points, later 40. The last player left wins the round.</Text></View>
  </Sheet>;
}
