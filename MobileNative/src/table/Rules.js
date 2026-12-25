import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { tutorialQuestions, tutorialSteps } from '../../../public/tutorial.js';
import { Button, Sheet, Text } from '../ui.js';
import { color } from '../theme.js';
import { CardFace } from './CardFace.js';

/** One question on the step you just read. You can try again until it is right. */
function Practice({ question, answer, onAnswer }) {
  const right = answer === question.correct;
  return <View style={styles.practice}><Text strong style={{ fontSize: 16 }}>{question.prompt}</Text>
    <View style={{ flexDirection: 'row', gap: 10 }}>{question.choices.map((choice, i) => {
      const picked = answer === i;
      return <Pressable key={choice} accessibilityRole="button" accessibilityState={{ selected: picked }} onPress={() => onAnswer(i)} style={({ pressed }) => [styles.choice, picked && { borderColor: right ? color.good : color.danger }, pressed && { opacity: 0.8 }]}><Text strong style={{ textAlign: 'center' }}>{choice.replace(/[♠♥♦♣]/gu, '$&\uFE0E')}</Text></Pressable>;
    })}</View>
    {answer !== undefined && <Text accessibilityLiveRegion="polite" style={{ lineHeight: 21 }}><Text strong style={{ color: right ? color.good : color.danger }}>{right ? 'Correct. ' : 'Not quite. '}</Text>{right ? question.explanation : 'Try the other answer.'}</Text>}
  </View>;
}
/** The website's lessons, one at a time, each with a practice question. `live` when a round is waiting behind it. */
export function Rules({ onClose, live }) {
  const [at, setAt] = useState(0), [answers, setAnswers] = useState({}), step = tutorialSteps[at], last = at === tutorialSteps.length - 1;
  return <Sheet title="How to play" onClose={onClose} wide page={at} footer={<>
    <Text soft style={{ flex: 1 }}>Step {at + 1} of {tutorialSteps.length}</Text>
    {at > 0 && <Button small kind="secondary" title="Back" onPress={() => setAt(at - 1)} />}
    <Button small title={last ? 'Finish' : 'Next'} onPress={() => last ? onClose() : setAt(at + 1)} /></>}>
    <View style={{ gap: 12 }}>
      {live && <Text soft>Your game is still running, and so is the turn clock.</Text>}
      <Text strong accessibilityRole="header" style={{ fontSize: 19 }}>{step.title}</Text>
      <Text style={{ lineHeight: 22 }}>{step.text}</Text>
      {!!step.cards.length && <View accessible={false} style={{ flexDirection: 'row', gap: 7 }}>{step.cards.map((card, i) => <CardFace key={i} card={card} width={56} height={80} />)}</View>}
      <Text soft style={{ lineHeight: 20 }}>{step.note}</Text>
      {last && <Text soft style={{ lineHeight: 20 }}>If your time runs out, the table draws and discards for you. The last player left wins the round.</Text>}
      <Practice question={tutorialQuestions[at]} answer={answers[at]} onAnswer={i => setAnswers({ ...answers, [at]: i })} />
    </View>
  </Sheet>;
}
const styles = StyleSheet.create({
  practice: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: color.raised },
  choice: { flex: 1, minHeight: 48, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, borderWidth: 2, borderColor: color.line, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center' },
});
