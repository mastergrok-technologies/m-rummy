import { AppState } from 'react-native';
import { registerGlobals } from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';
import { createVoice } from '../../public/voice.js';
import { LevelMeter, measured } from './talking.js';

// Voice runs the website's own call code (public/voice.js). The phone plays each caller's audio by itself, so all that
// code needs in place of a web page is something to call "visible", stand-ins for its <audio> elements, and a way to
// hear who is talking (talking.js).
const watching = new Map();
const page = {
  get visibilityState() { return AppState.currentState === 'active' ? 'visible' : 'hidden'; },
  addEventListener: (_, tell) => watching.set(tell, AppState.addEventListener('change', tell)),
  removeEventListener: (_, tell) => { watching.get(tell)?.remove(); watching.delete(tell); },
  createElement: () => ({ dataset: {}, paused: false, setAttribute() {}, play() {}, remove() {} }),
};
const none = () => {};

/** `request(path, body)` posts to the server; `onChange` hears every change to the call. */
export function openVoice({ request, myId, onChange }) {
  if (!globalThis.AudioContext) { registerGlobals(); globalThis.RTCPeerConnection = measured(globalThis.RTCPeerConnection); globalThis.AudioContext = LevelMeter; }
  let live = false;
  return createVoice({ request, myId, document: page, addEventListener: none, removeEventListener: none, audioRoot: () => ({ appendChild: none }),
    onChange: call => {
      // "video" is this library's word for the loudspeaker; "audio" would play through the earpiece.
      if (call.inCall !== live) { live = call.inCall; if (live) InCallManager.start({ media: 'video' }); else InCallManager.stop(); }
      onChange(call);
    } });
}
const problems = { 'mic-denied': 'Allow the microphone for M Rummy in your phone’s settings to talk.', 'mic-unavailable': 'The microphone is not available. Close other apps that use it.' };
export const voiceProblem = error => problems[error?.message] || (error?.status && error.message) || 'Couldn’t join voice. Try again.';
export const voiceNotices = { moved: 'Voice moved to another device.', 'mic-lost': 'The microphone stopped. Join voice again to reconnect.' };
