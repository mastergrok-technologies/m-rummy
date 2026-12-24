import { memo, useEffect } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { cardDescription } from '../../../public/board-state.js';
import { CardFace } from './CardFace.js';
import { spring } from '../feel.js';

export const FLIGHT = 190, REACH = 24, RAISED = 14;
/** 1 over Declare, 2 over Discard, 0 anywhere else. The places are bigger than they look. */
function placeAt(x, y, declare, discard) {
  'worklet';
  const over = box => x > box.x - REACH && x < box.x + box.width + REACH && y > box.y - REACH && y < box.y + box.height + REACH;
  return over(declare) ? 1 : over(discard) ? 2 : 0;
}

/**
 * One card of your hand. It follows the finger on the phone's own animation thread, so a busy app or a slow network
 * never makes it stutter; the app hears only about lifting, crossing into a new place, and the drop.
 * mode: 'rest' sits in its slot, 'held' follows the finger, 'flying' glides to the open pile.
 */
export const HandCard = memo(function HandCard({ card, table, slot, order, mode, drops, selected, wild, drawn, from, hover, on }) {
  const { cardWidth: width, cardHeight: height, declare, discard, open, hand } = table;
  const restY = hand.y - (selected ? RAISED : 0);
  const at = box => ({ x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, scale: box.width / width });
  const start = from ? at(from.box) : { x: slot, y: restY, scale: 1 };
  const x = useSharedValue(start.x), y = useSharedValue(start.y), scale = useSharedValue(start.scale), origin = useSharedValue({ x: 0, y: 0 }), told = useSharedValue(0);

  useEffect(() => {
    if (mode === 'held') return;
    if (mode === 'flying') {
      const end = at(open), glide = { duration: FLIGHT, easing: Easing.out(Easing.cubic) };
      x.value = withTiming(end.x, glide); y.value = withTiming(end.y, glide); scale.value = withTiming(end.scale, glide);
      return;
    }
    const wait = from?.delay && x.value === start.x && y.value === start.y ? from.delay : 0;
    x.value = withDelay(wait, withSpring(slot, spring)); y.value = withDelay(wait, withSpring(restY, spring)); scale.value = withDelay(wait, withSpring(1, spring));
  }, [mode, slot, restY, drops, width]);

  const pan = usePanGesture({
    minDistance: 5, maxPointers: 1, enabled: mode !== 'flying',
    onActivate: () => {
      'worklet';
      origin.value = { x: x.value, y: y.value }; told.value = -1000; scale.value = withSpring(1.12, spring);
      scheduleOnRN(on.lift, card.id);
    },
    onUpdate: event => {
      'worklet';
      x.value = origin.value.x + event.translationX; y.value = origin.value.y + event.translationY;
      const place = placeAt(event.absoluteX, event.absoluteY, declare, discard);
      if (place !== hover.value) { hover.value = place; if (place) scheduleOnRN(on.reach); }
      const middle = x.value + width / 2;
      if (!place && Math.abs(middle - told.value) > 5) { told.value = middle; scheduleOnRN(on.hover, card.id, middle); }
    },
    onDeactivate: event => {
      'worklet';
      const place = event.canceled ? 0 : hover.value; hover.value = 0;
      scheduleOnRN(on.drop, card.id, place, x.value + width / 2, !!event.canceled);
    },
  });
  const tap = useTapGesture({ maxDistance: 5, enabled: mode !== 'flying', onActivate: () => { 'worklet'; scheduleOnRN(on.tap, card.id); } });
  const gesture = useExclusiveGestures(pan, tap);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));
  return <GestureDetector gesture={gesture}>
    <Animated.View testID={`card-${card.id}`} accessible accessibilityRole="button" accessibilityLabel={`${cardDescription(card)}${wild ? ', joker' : ''}${drawn ? ', just drawn' : ''}`} accessibilityState={{ selected }}
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => on.tap(card.id)}
      style={[{ position: 'absolute', left: 0, top: 0, zIndex: mode === 'rest' ? order : 1000 }, style]}>
      <CardFace card={card} width={width} height={height} wild={wild} selected={selected} drawn={drawn} />
    </Animated.View>
  </GestureDetector>;
});
