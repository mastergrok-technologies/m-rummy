/** Shared state, formatting, toasts, requests, preferences, sound and full screen. Every other app module builds on this. */
import { createSound, vibrate } from '../sound.js';
import { feedbackPreferences } from '../board-state.js';
import { gameKinds } from '../ui/games/catalog.js';
import { action } from './sync.js';
import { accept } from './home.js';

export const app = document.querySelector('#app');
export const suits = { S: '♠', H: '♥', D: '♦', C: '♣', J: '✦' };
export const ranks = { 0: 'JK', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
/** Shared, changing app state. Modules read and write it as S.name. */
export const S = {
  voice: null,
  voiceMe: '',
  // The friends table whose call was joined by itself, so it happens once per visit.
  autoVoice: '',
  // The friend whose cards you see after you are out of the round.
  watching: '',
  session: undefined,
  state: undefined,
  busy: false,
  polling: false,
  failures: 0,
  mode: 'create',
  groups: [],
  looseOrder: [],
  selected: new Set(),
  chatDraft: '',
  clockOffset: 0,
  confirmIntent: null,
  inviteEpoch: 0,
  lastCode: '',
  confirmAction: undefined,
  cardDrag: null,
  cardDragEndedAt: -Infinity,
  connection: 'connected',
  tables: [],
  tableLimit: 3,
  tableEpoch: 0,
  homeTab: 'points',
  // The game chosen on the home page (ui/games/catalog.js).
  homeGame: 'rummy',
  homeFilter: 'all',
  pendingHomeInvite: '',
  presenceSequence: 0,
  handFilter: 'all',
  handFilterKey: '',
  openGamePanel: null,
  declarationError: '',
  chatComposerMode: 'replies',
  // The table and round of your last rejected declaration, for the "Wrong declare" bubble.
  wrongDeclare: '',
  tutorialIndex: 0,
  lastDealRound: null,
  preferences: {},
  preferenceSaveMessage: 'Changes are saved automatically on this browser.',
  panelFromSettings: false,
  lastTick: '',
  // Full screen during play is on unless this device opted out. fullscreenOffered limits the
  // table-tap fallback to one request per table entry, so an exit stays an exit. fullscreenWanted
  // is cleared on exit, so a request the browser grants after you left is undone, not locked.
  fullScreenDuringPlay: true,
  fullscreenOffered: false,
  fullscreenWanted: false,
  // The host's level for the next practice bot, remembered on this device.
  botLevel: 'medium',
  botCount: 1,
  authMode: 'register',
  account: null,
  profileOffset: 0,
  authBusy: false,
  profileFilter: 'all',
  profileBusy: false,
  profileEpoch: 0,
  profileData: null,
  profileRefreshKey: '',
  profileView: 'account',
  accountPageOrigin: 'profile',
  accountPage: null,
  accountPageEpoch: 0,
  feedbackDraft: { category: 'idea', message: '', id: null },
};
export const tableUi = new Map(), turnWarnings = new Map(), chatAttention = new Map();
export const presenceClient = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
export const chatReplies = ['Hello everyone!', 'Good luck!', 'Nice hand!', 'Well played!', 'Thanks!', 'One moment, please.'];
export const chatEmojis = [['😀', 'Grinning face'], ['😄', 'Smiling face'], ['😂', 'Laughing with tears'], ['🙂', 'Slight smile'], ['👍', 'Thumbs up'], ['👏', 'Applause'], ['🎉', 'Celebration'], ['❤️', 'Heart']];
export const tutorialAnswers = new Map();
export function applyPreferences() {
  document.documentElement.classList.toggle('roomy-cards', S.preferences.roomyCards === true);
  document.documentElement.classList.toggle('quiet-motion', S.preferences.quietMotion === true);
}
// Sound and vibration cues. The audio context starts on your first tap or key press (autoplay rules).
export const sound = createSound();
export const vibrations = { turn: [40, 60, 40], hurry: [90] };
export function feedback(cue) {
  const { sound: audible, vibration } = feedbackPreferences(S.preferences);
  if (audible && cue !== 'hurry') sound.play(cue);
  if (vibration && vibrations[cue]) vibrate(vibrations[cue]);
}
// Call only from a tap handler, before any await: browsers require the user's gesture.
export function enterTableFullscreen() {
  if (!S.fullScreenDuringPlay) return;
  S.fullscreenOffered = true;
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  S.fullscreenWanted = true;
  try {
    root.requestFullscreen().then(() => {
      if (!S.fullscreenWanted) return document.exitFullscreen?.();
      return screen.orientation?.lock?.('landscape');
    }).catch(() => { /* Play continues in the page. */ });
  } catch { /* Unsupported here. */ }
}
export function exitTableFullscreen() {
  S.fullscreenOffered = false; S.fullscreenWanted = false;
  try { screen.orientation?.unlock?.(); } catch { /* Nothing was locked. */ }
  if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => { /* The browser already left. */ });
}
export const groupKey = room => `mr-groups-${room.code}-${room.round}`;
// The manual order of your ungrouped cards, kept beside the groups (drag reordering).
export const looseKey = room => `mr-loose-${room.code}-${room.round}`;
export const commandSelector = '[data-draw], [data-remove], [data-action="start"], [data-game-move], [data-action="newGame"], [data-room-mode], [data-room-deals], [data-action="addBot"], [data-action="drop"], [data-action="discard"], [data-action="declare"], [data-action="submit"], [data-action="show"], [data-action="discard-zone"], [data-action="leave"], #chat-form button';
export const authIdentity = { name: '', username: '' };
export const feedbackKey = () => `mr-feedback-${S.account?.id || ''}`;
export const number = value => Number(value || 0).toLocaleString('en-IN');
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const label = c => `${ranks[c.rank] || c.rank} ${c.suit === 'J' ? 'printed joker' : ({ S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' })[c.suit]}`;
export const card = (c, interactive = false, large = false, wildRank = S.state?.wildRank) => `<${interactive ? 'button' : 'div'} class="card ${['H', 'D'].includes(c.suit) ? 'red' : ''} ${c.rank === 0 ? 'joker' : ''} ${large ? 'large-card' : ''} ${S.selected.has(c.id) && interactive ? 'selected' : ''}" ${interactive ? `type="button" data-card="${esc(c.id)}" aria-pressed="${S.selected.has(c.id)}" aria-label="${label(c)}${c.rank === wildRank ? ', wild joker' : ''}"` : `aria-label="${label(c)}"`}><span class="card-corner">${ranks[c.rank] || c.rank}<small>${suits[c.suit]}</small></span><span class="card-suit" aria-hidden="true">${suits[c.suit]}</span><span class="card-corner bottom" aria-hidden="true">${ranks[c.rank] || c.rank}<small>${suits[c.suit]}</small></span>${c.rank === wildRank && c.rank > 0 ? '<span class="wild-badge">WILD</span>' : ''}</${interactive ? 'button' : 'div'}>`;

/** Errors are red; `success` is the green Figma snackbar. Both can be dismissed with ×. */
export function toast(text, error = false, success = false) {
  const el = document.querySelector('#toast');
  raiseToast(el);
  el.querySelector('.toast-text').textContent = text; el.className = `show ${error ? 'error' : success ? 'success' : ''}`;
  el.querySelector('.toast-close').hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(hideToast, 5500);
}
/** The toast is a manual popover in the top layer; re-showing it puts it above any open dialog. */
export function raiseToast(el = document.querySelector('#toast')) {
  if (!el.showPopover) return;
  try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch { /* Older browsers keep the page-level toast. */ }
}
export function hideToast() {
  const el = document.querySelector('#toast'); el.className = ''; el.querySelector('.toast-close').hidden = true;
}
export async function request(path, data) {
  if (path === '/api/tables' || path.startsWith('/api/tables?')) {
    const url = new URL(path, location.origin);
    url.searchParams.set('client', presenceClient);
    url.searchParams.set('visible', document.hidden ? '0' : '1');
    url.searchParams.set('sequence', String(++S.presenceSequence));
    path = url.pathname + url.search;
  }
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
    // The games this page can draw; the server leaves out tables of any other.
    headers: data === undefined ? { 'X-Games': gameKinds.join() } : { 'X-Games': gameKinds.join(), 'Content-Type': 'application/json', 'X-CSRF-Token': S.session?.csrf || '' },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok) {
    if (result.state) accept(result.state);
    const e = new Error(result.error || 'Could not reach the table.'); e.status = response.status; throw e;
  }
  return result;
}
export function saveGroups() {
  try { sessionStorage.setItem(groupKey(S.state), JSON.stringify(S.groups)); sessionStorage.setItem(looseKey(S.state), JSON.stringify(S.looseOrder)); } catch { /* Private browsing may disable storage. */ }
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  try { S.preferences = JSON.parse(localStorage.getItem('mr-preferences') || '{}') || {}; if (typeof S.preferences !== 'object' || Array.isArray(S.preferences)) S.preferences = {}; } catch { /* Optional preferences. */ }
  applyPreferences();
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => sound.unlock(), { capture: true, passive: true });
  try { S.fullScreenDuringPlay = localStorage.getItem('mr-fullscreen') !== 'off'; } catch { /* Optional preference. */ }
  try { const saved = localStorage.getItem('mr-bot-level'); if (['easy', 'medium', 'hard'].includes(saved)) S.botLevel = saved; } catch { /* Optional preference. */ }
  raiseToast();
  document.querySelector('#toast .toast-close').addEventListener('click', () => { clearTimeout(toast.timer); hideToast(); });
}
