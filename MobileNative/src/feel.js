import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { settings } from './settings.js';

const quiet = promise => { promise?.catch?.(() => { /* This phone cannot do it. */ }); };
// Table sounds mix with the player's own music and stay silent when an iPhone is on silent.
quiet(setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }));
const files = {
  turn: require('../assets/sounds/turn.wav'), draw: require('../assets/sounds/draw.wav'), discard: require('../assets/sounds/discard.wav'), error: require('../assets/sounds/error.wav'),
  win: require('../assets/sounds/win.wav'), tick: require('../assets/sounds/tick.wav'), chat: require('../assets/sounds/chat.wav'),
};
const players = {};
function play(name) {
  if (!settings().sound) return;
  try { const player = players[name] ??= createAudioPlayer(files[name]); player.seekTo(0); player.play(); } catch { /* Sound is a nicety. */ }
}
const buzz = make => { if (settings().vibration) quiet(make()); };
const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;
/** What a touch or a table event feels and sounds like. Both can be turned off in settings. */
export const feel = {
  tick: () => buzz(() => Haptics.selectionAsync()),
  lift: () => buzz(() => Haptics.impactAsync(Impact.Light)),
  draw: () => { play('draw'); buzz(() => Haptics.selectionAsync()); },
  land: () => { play('discard'); buzz(() => Haptics.impactAsync(Impact.Medium)); },
  turn: () => { play('turn'); buzz(() => Haptics.notificationAsync(Notice.Success)); },
  win: () => { play('win'); buzz(() => Haptics.notificationAsync(Notice.Success)); },
  refuse: () => { play('error'); buzz(() => Haptics.notificationAsync(Notice.Error)); },
  hurry: () => { play('tick'); buzz(() => Haptics.notificationAsync(Notice.Warning)); },
  second: () => play('tick'),
  chat: () => play('chat'),
};
export const spring = { damping: 24, stiffness: 320, mass: 0.7 };
