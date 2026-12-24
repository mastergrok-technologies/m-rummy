import * as Haptics from 'expo-haptics';
const quiet = promise => { promise?.catch?.(() => { /* This phone has no vibration. */ }); };
/** Small vibrations that answer a touch; the phone's own vibration setting still decides. */
export const feel = {
  tick: () => quiet(Haptics.selectionAsync()),
  lift: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  land: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  turn: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  refuse: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
export const spring = { damping: 24, stiffness: 320, mass: 0.7 };
