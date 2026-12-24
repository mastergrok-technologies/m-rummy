import { accountPageMarkup } from './ui/account-pages.js';
import { avatarSource } from './ui/avatars.js';
import { homeMarkup, homeTablesMarkup, homeAttentionMarkup, homeAvatarMarkup, dailyBonusMarkup } from './ui/home.js';
import { menuMarkup } from './ui/menu.js';
import { learnMarkup } from './ui/learn.js';
import { lastDealPanelMarkup } from './ui/panels/last-deal.js';
import { bestDeclarationPanelMarkup, declarationPanelMarkup, declarationStatus } from './ui/panels/declaration.js';
import { standingsPanelMarkup } from './ui/panels/standings.js';
import { handPanelMarkup } from './ui/panels/hand.js';
import { settingsPanelMarkup } from './ui/panels/settings.js';
import { informationPanelMarkup } from './ui/panels/information.js';
import { chatPanelMarkup } from './ui/panels/chat.js';
import { gameplayMarkup } from './ui/gameplay.js';
import { waitingRoomMarkup } from './ui/waiting-room.js';
import { profileMarkup, avatarSheetMarkup } from './ui/profile.js';
import { setupSummary, inviteMarkup, confirmationIntent, confirmationProblem, confirmationDetails } from './ui/table-flows.js';
import { inviteCode } from './ui/invite.js';
import { accountFormMarkup, accountValidation } from './ui/account.js';
import { joinedTablesMarkup, tablePickerMarkup } from './ui/tables.js';
import { tutorialTopicsMarkup, tutorialPracticeMarkup } from './ui/tutorial.js';
import { tutorialSteps } from './tutorial.js';
import { voiceBarMarkup, seatVoiceState } from './ui/voice.js';
import { createVoice } from './voice.js';
import { remainingSeconds, reconcileGroups, tableStandings, presencePresentation, gameplayGuidance, recentChatState, arrangedGroups, dropConsequence, looseCardIds, moveCardInHand, insertionIndex, feedbackPreferences, feedbackCues } from './board-state.js';
import { createSound, canVibrate, vibrate } from './sound.js';
import { modePickerMarkup, modeFromKey, normalizeMode, modeBadgeMarkup } from './ui/game-modes.js';
import { leaderboardMarkup } from './ui/leaderboard.js';
import { roundHistoryMarkup } from './ui/round-history.js';
import { friendsPageMarkup, homeInvitesMarkup, inviteFriendsMarkup } from './ui/friends.js';
const app = document.querySelector('#app');
const suits = { S: '♠', H: '♥', D: '♦', C: '♣', J: '✦' };
const ranks = { 0: 'JK', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
let voice = null, voiceMe = '';
let session, state, busy = false, polling = false, failures = 0, mode = 'create', groups = [], looseOrder = [], selected = new Set(), chatDraft = '', clockOffset = 0;
let confirmIntent = null, inviteEpoch = 0;
let lastCode = '', confirmAction, cardDrag = null, cardDragEndedAt = -Infinity;
let connection = 'connected';
let tables = [], tableLimit = 3, tableEpoch = 0, homeTab = 'points', homeFilter = 'all', pendingHomeInvite = '';
const tableUi = new Map(), turnWarnings = new Map(), chatAttention = new Map();
const presenceClient = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
let presenceSequence = 0;
let handFilter = 'all', handFilterKey = '';
let openGamePanel = null, declarationError = '', chatComposerMode = 'replies';
// The table and round of your last rejected declaration, for the "Wrong declare" bubble.
let wrongDeclare = '';
const chatReplies = ['Hello everyone!', 'Good luck!', 'Nice hand!', 'Well played!', 'Thanks!', 'One moment, please.'];
const chatEmojis = [['😀', 'Grinning face'], ['😄', 'Smiling face'], ['😂', 'Laughing with tears'], ['🙂', 'Slight smile'], ['👍', 'Thumbs up'], ['👏', 'Applause'], ['🎉', 'Celebration'], ['❤️', 'Heart']];
let tutorialIndex = 0, lastDealRound = null;
const tutorialAnswers = new Map();
let preferences = {};
let preferenceSaveMessage = 'Changes are saved automatically on this browser.', panelFromSettings = false;
try { preferences = JSON.parse(localStorage.getItem('mr-preferences') || '{}') || {}; if (typeof preferences !== 'object' || Array.isArray(preferences)) preferences = {}; } catch { /* Optional preferences. */ }
function applyPreferences() {
  document.documentElement.classList.toggle('roomy-cards', preferences.roomyCards === true);
  document.documentElement.classList.toggle('quiet-motion', preferences.quietMotion === true);
}
applyPreferences();
// Sound and vibration cues. The audio context starts on your first tap or key press (autoplay rules).
const sound = createSound();
let lastTick = '';
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => sound.unlock(), { capture: true, passive: true });
const vibrations = { turn: [40, 60, 40], hurry: [90] };
function feedback(cue) {
  const { sound: audible, vibration } = feedbackPreferences(preferences);
  if (audible && cue !== 'hurry') sound.play(cue);
  if (vibration && vibrations[cue]) vibrate(vibrations[cue]);
}
// Full screen during play is on unless this device opted out. fullscreenOffered limits the
// table-tap fallback to one request per table entry, so an exit stays an exit. fullscreenWanted
// is cleared on exit, so a request the browser grants after you left is undone, not locked.
let fullScreenDuringPlay = true, fullscreenOffered = false, fullscreenWanted = false;
try { fullScreenDuringPlay = localStorage.getItem('mr-fullscreen') !== 'off'; } catch { /* Optional preference. */ }
// The host's level for the next practice bot, remembered on this device.
let botLevel = 'medium';
try { const saved = localStorage.getItem('mr-bot-level'); if (['easy', 'medium', 'hard'].includes(saved)) botLevel = saved; } catch { /* Optional preference. */ }
// Call only from a tap handler, before any await: browsers require the user's gesture.
function enterTableFullscreen() {
  if (!fullScreenDuringPlay) return;
  fullscreenOffered = true;
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  fullscreenWanted = true;
  try {
    root.requestFullscreen().then(() => {
      if (!fullscreenWanted) return document.exitFullscreen?.();
      return screen.orientation?.lock?.('landscape');
    }).catch(() => { /* Play continues in the page. */ });
  } catch { /* Unsupported here. */ }
}
function exitTableFullscreen() {
  fullscreenOffered = false; fullscreenWanted = false;
  try { screen.orientation?.unlock?.(); } catch { /* Nothing was locked. */ }
  if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => { /* The browser already left. */ });
}
const groupKey = room => `mr-groups-${room.code}-${room.round}`;
// The manual order of your ungrouped cards, kept beside the groups (drag reordering).
const looseKey = room => `mr-loose-${room.code}-${room.round}`;
const commandSelector = '[data-draw], [data-remove], [data-action="start"], [data-action="newGame"], [data-room-mode], [data-room-deals], [data-action="addBot"], [data-action="drop"], [data-action="discard"], [data-action="declare"], [data-action="show"], [data-action="leave"], #chat-form button';
const authIdentity = { name: '', username: '' };
let authMode = 'register', account = null, profileOffset = 0, authBusy = false;
let profileFilter = 'all', profileBusy = false, profileEpoch = 0, profileData = null, profileRefreshKey = '';
let profileView = 'account', accountPageOrigin = 'profile';
let accountPage = null, accountPageEpoch = 0, feedbackDraft = { category: 'idea', message: '', id: null };
const feedbackKey = () => `mr-feedback-${account?.id || ''}`;
const number = value => Number(value || 0).toLocaleString('en-IN');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const label = c => `${ranks[c.rank] || c.rank} ${c.suit === 'J' ? 'printed joker' : ({ S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' })[c.suit]}`;
const card = (c, interactive = false, large = false, wildRank = state?.wildRank) => `<${interactive ? 'button' : 'div'} class="card ${['H', 'D'].includes(c.suit) ? 'red' : ''} ${c.rank === 0 ? 'joker' : ''} ${large ? 'large-card' : ''} ${selected.has(c.id) && interactive ? 'selected' : ''}" ${interactive ? `type="button" data-card="${esc(c.id)}" aria-pressed="${selected.has(c.id)}" aria-label="${label(c)}${c.rank === wildRank ? ', wild joker' : ''}"` : `aria-label="${label(c)}"`}><span class="card-corner">${ranks[c.rank] || c.rank}<small>${suits[c.suit]}</small></span><span class="card-suit" aria-hidden="true">${suits[c.suit]}</span><span class="card-corner bottom" aria-hidden="true">${ranks[c.rank] || c.rank}<small>${suits[c.suit]}</small></span>${c.rank === wildRank && c.rank > 0 ? '<span class="wild-badge">WILD</span>' : ''}</${interactive ? 'button' : 'div'}>`;

/** Errors are red; `success` is the green Figma snackbar. Both can be dismissed with ×. */
function toast(text, error = false, success = false) {
  const el = document.querySelector('#toast');
  raiseToast(el);
  el.querySelector('.toast-text').textContent = text; el.className = `show ${error ? 'error' : success ? 'success' : ''}`;
  el.querySelector('.toast-close').hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(hideToast, 5500);
}
/** The toast is a manual popover in the top layer; re-showing it puts it above any open dialog. */
function raiseToast(el = document.querySelector('#toast')) {
  if (!el.showPopover) return;
  try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch { /* Older browsers keep the page-level toast. */ }
}
raiseToast();
function hideToast() {
  const el = document.querySelector('#toast'); el.className = ''; el.querySelector('.toast-close').hidden = true;
}
document.querySelector('#toast .toast-close').addEventListener('click', () => { clearTimeout(toast.timer); hideToast(); });
async function request(path, data) {
  if (path === '/api/tables' || path.startsWith('/api/tables?')) {
    const url = new URL(path, location.origin);
    url.searchParams.set('client', presenceClient);
    url.searchParams.set('visible', document.hidden ? '0' : '1');
    url.searchParams.set('sequence', String(++presenceSequence));
    path = url.pathname + url.search;
  }
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': session?.csrf || '' },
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
function saveGroups() {
  try { sessionStorage.setItem(groupKey(state), JSON.stringify(groups)); sessionStorage.setItem(looseKey(state), JSON.stringify(looseOrder)); } catch { /* Private browsing may disable storage. */ }
}
function accept(next) {
  if (state && next.code === state.code && next.version < state.version) return;
  if (state && (next.code !== state.code || next.round !== state.round)) stashTableUi();
  const changed = !state || next.version !== state.version || next.code !== state.code;
  if (!state || next.code !== state.code || next.round !== state.round) {
    try { groups = JSON.parse(sessionStorage.getItem(groupKey(next)) || '[]'); } catch { groups = []; }
    try { looseOrder = JSON.parse(sessionStorage.getItem(looseKey(next)) || '[]'); } catch { looseOrder = []; }
    const saved = tableUi.get(next.code);
    selected = new Set(saved?.round === next.round ? saved.selected : []);
    chatDraft = saved?.chatDraft || ''; lastCode = next.code;
  }
  const cues = feedbackCues(state, next);
  chatAttention.set(next.code, recentChatState(chatAttention.get(next.code), next.messages, next.me, state?.code === next.code && chatIsRead()));
  state = next; rememberTable(next); clockOffset = next.serverTime - Date.now();
  setAccount(next.account || null); refreshOpenProfile();
  selected = new Set([...selected].filter(id => next.hand.some(c => c.id === id)));
  groups = reconcileGroups(groups, next.hand); looseOrder = looseCardIds(next.hand, groups, looseOrder);
  for (const cue of cues) feedback(cue);
  // Showing another table (switching, creating or joining one) ends the call at the old one.
  // Polls only ever accept the table already shown, so they never trigger this.
  const call = voice?.snapshot().code;
  if (call && call !== next.code) voice.leave();
  voiceMe = String(next.me ?? '');
  if (changed) renderRoom();
  updateClock(); renderTableSwitcher(); syncControls(); if (changed) renderGamePanel();
  syncVoice();
}
function landing() {
  if (account) {
    const invite = new URLSearchParams(location.search).get('room') || '';
    if (/^[a-fA-F0-9]{12}$/.test(invite) && !tables.some(t => t.code === invite.toUpperCase())) pendingHomeInvite = invite;
    showHome('points');
    return;
  }
  state = null; selected.clear(); groups = []; looseOrder = [];
  document.querySelector('#game-dialog')?.close();
  app.className = 'landing';
  const invite = new URLSearchParams(location.search).get('room') || '';
  if (invite) mode = 'join';
  app.innerHTML = `<section class="hero-copy"><div class="eyebrow"><span class="tiny-club">♣</span> The best seat is with friends</div><h1>Good cards.<br><em>Better company.</em></h1><p class="hero-sub">Your people. Your table. Bring everyone together for a little rummy, wherever the evening finds you.</p><div class="hero-details"><span><b>13</b> cards</span><i></i><span><b>2–6</b> players</span><i></i><span><b>∞</b> good times</span></div><div class="hero-note"><span>✦</span> Private rooms. Friendly points. Always free.</div></section>
    <section class="entry-section"><div class="card-art" aria-hidden="true"><div class="art-ring"></div><div class="art-card art-one">${card({ id: 'hero1', rank: 11, suit: 'S' })}</div><div class="art-card art-two">${card({ id: 'hero2', rank: 12, suit: 'H' })}</div><div class="art-card art-three">${card({ id: 'hero3', rank: 13, suit: 'C' })}</div><span class="art-star">✧</span><span class="art-caption">A little luck. A little skill.</span></div>
    <div class="entry-card"><div class="tabs" role="tablist" aria-label="Table options"><button role="tab" aria-selected="${mode === 'create'}" data-mode="create">Create a table</button><button role="tab" aria-selected="${mode === 'join'}" data-mode="join">Join friends</button></div><form id="entry-form"><label for="player-name">What should we call you?</label><input id="player-name" name="name" placeholder="Your name" minlength="2" maxlength="24" autocomplete="nickname" required value="${esc(localStorage.getItem('mr-name') || '')}">${mode === 'join' ? `<label for="room-code">Your invite code</label><input id="room-code" name="code" class="code-input" placeholder="e.g. A1B2C3D4E5F6" maxlength="12" pattern="[a-fA-F0-9]{12}" required value="${esc(invite)}">` : ''}<label for="room-password">Room password <span>${mode === 'create' ? '(optional)' : '(if your host set one)'}</span></label><input id="room-password" name="password" type="password" maxlength="100" placeholder="${mode === 'create' ? 'A little extra privacy' : 'Ask your host'}" autocomplete="off">${mode === 'create' ? '<details class="access-details"><summary>Have a host access code?</summary><label for="access-key">Server access code</label><input id="access-key" name="accessKey" type="password" autocomplete="off" maxlength="200" placeholder="Only if configured on your server"></details>' : ''}<button class="button primary full" type="submit">${mode === 'create' ? 'Create your table' : 'Take your seat'} <span aria-hidden="true">↗</span></button><p class="entry-note">${mode === 'create' ? 'Invite friends with a link, or warm up with a bot.' : 'One invite link. A whole evening of possibilities.'}</p></form></div></section>
    <section class="bottom-strip"><span class="mini-suits">♠ <span>♥</span> ♣ <span>♦</span></span><p>Same favourite game.<br><strong>A table that’s all yours.</strong></p><div><span>1. Make a table</span><span>2. Invite your people</span><span>3. Let the cards talk</span></div></section>`;
  if (!account) renderAuth();
  else {
    const input = document.querySelector('#player-name'); input.value = account.name; input.readOnly = true;
    const badge = document.createElement('div'); badge.className = 'account-welcome';
    badge.innerHTML = `<span>Welcome back, ${esc(account.name)}</span><strong>♣ ${number(account.points)} play points</strong>`;
    document.querySelector('.entry-card').prepend(badge);
  }
}
function showHome(tab = homeTab) {
  if (!account) return;
  const focusHeading = document.activeElement?.closest('[data-home], [data-results-home], .brand');
  stashTableUi(); tableEpoch++; exitTableFullscreen();
  state = null; selected.clear(); groups = []; looseOrder = []; chatDraft = ''; homeTab = tab;
  voice?.leave(); // Home ends the call: nobody stays on a call at a table they can't see.
  document.querySelector('#game-dialog').close();
  history.replaceState({}, '', '/'); app.className = 'home-page';
  app.innerHTML = homeMarkup(account, tables, tableLimit, homeTab, esc, number, homeFilter) + connectionNotice();
  refreshHomeTables(); syncControls();
  if (focusHeading) document.querySelector('.home-heading h1')?.focus();
}
function refreshHomeTables() {
  const root = document.querySelector('#home-table-list');
  if (!root) return;
  const markup = homeTablesMarkup(tables, esc, homeTab === 'joined' ? homeFilter : 'all');
  const attention = document.querySelector('#home-turn-attention');
  if (attention) {
    const html = homeAttentionMarkup(tables, esc);
    if (attention.innerHTML !== html) attention.innerHTML = html;
  }
  for (const button of document.querySelectorAll('.home-filters [data-home-filter]')) button.setAttribute('aria-current', button.dataset.homeFilter === homeFilter ? 'page' : 'false');
  if (root.dataset.markup !== markup) {
    const focusedCode = document.activeElement?.dataset.switchTable;
    root.innerHTML = markup; root.dataset.markup = markup;
    if (focusedCode) (root.querySelector(`[data-switch-table="${CSS.escape(focusedCode)}"]`) || document.querySelector('[data-home-tab="joined"]'))?.focus();
  }
  const count = document.querySelector('.home-section-heading>span');
  if (count) count.textContent = `${tables.length} / ${tableLimit} joined`;
  const badge = document.querySelector('[data-home-tab="joined"] span');
  if (badge) { badge.textContent = tables.length; badge.hidden = !tables.length; }
  document.querySelector('#home-limit-note').hidden = tables.length < tableLimit;
  updateTableClocks();
}
/** The Create table sheet's game mode; sent with the create request, validated by the server. */
let createChoice = { mode: 'points', target: 0 };
function renderCreateMode(focusKey = '') {
  const row = document.querySelector('#new-table-mode-row');
  row.innerHTML = modePickerMarkup(createChoice, 'create');
  if (focusKey) row.querySelector(`[data-game-mode="${focusKey}"], [data-game-deals="${focusKey}"]`)?.focus();
}
function openTableEntry(entryMode = 'create', code = '') {
  if (busy || connection !== 'connected' || !account || tables.length >= tableLimit) return;
  createChoice = { mode: 'points', target: 0 }; renderCreateMode();
  document.querySelector('#table-entry-form').reset(); setTableEntryMode(entryMode);
  document.querySelector('#new-table-code').value = code.toUpperCase();
  document.querySelector('#table-entry-error').textContent = '';
  document.querySelector('#new-table-code').removeAttribute('aria-invalid');
  updateInvitePreview();
  document.querySelector('#new-table-password').type = 'password';
  document.querySelector('#table-password-toggle').textContent = 'Show password'; document.querySelector('#table-password-toggle').setAttribute('aria-pressed','false');
  document.querySelector('#tables-dialog').showModal();
  document.querySelector(entryMode === 'join' ? '#new-table-code' : '#new-table-password').focus();
}
function setAccount(next) {
  account = next;
  // The table header renders from the room snapshot; keep it on the newest balance.
  if (state && account) state.account = account;
  const button = document.querySelector('#profile-button');
  button.hidden = !account && !state;
  // Polls call this every 1.2 s: rewrite the button only when what it shows changes.
  const markup = account ? `<span class="profile-initial">${avatarSource(account.avatar) ? `<img src="${avatarSource(account.avatar)}" alt="" width="32" height="32">` : esc(account.name.slice(0, 1).toUpperCase())}</span><span><small>Your profile</small><strong>${number(account.points)} pts</strong></span>` : 'Create your profile';
  if (button.dataset.markup !== markup) { button.innerHTML = markup; button.dataset.markup = markup; }
  const homeAvatar = account && document.querySelector('.home-avatar');
  if (homeAvatar) { const portrait = homeAvatarMarkup(account, esc); if (homeAvatar.innerHTML !== portrait) homeAvatar.innerHTML = portrait; }
  syncAccountFigures(); syncHomeBonus(); syncSocial();
}
/** The home Daily bonus card follows the account summary from every poll; rewritten only when it changes. */
function syncHomeBonus() {
  const root = document.querySelector('#home-bonus'); if (!root || !account) return;
  const markup = dailyBonusMarkup(account.bonus, number);
  if (root.dataset.markup === markup) return;
  const hadFocus = root.contains(document.activeElement);
  root.innerHTML = markup; root.dataset.markup = markup;
  if (hadFocus) (root.querySelector('[data-claim-bonus]') || root.querySelector('#home-bonus-title'))?.focus();
}
let bonusBusy = false;
async function claimBonus(button) {
  if (bonusBusy || !account || connection !== 'connected') return;
  bonusBusy = true; button.disabled = true; button.textContent = 'Claiming…';
  try {
    const result = await request('/api/bonus', { claim: true });
    setAccount(result.account);
    feedback('win');
    toast(`+${number(result.claimed)} play points added · ${number(result.streak)}-day streak`, false, true);
  } catch (e) {
    toast(e.message, true);
    // Refused (already claimed on another device): the next poll shows the true state.
    const root = document.querySelector('#home-bonus'); if (root) root.dataset.markup = '';
    syncHomeBonus();
  } finally { bonusBusy = false; const again = document.querySelector('[data-claim-bonus]'); if (again && again !== button) again.disabled = false; }
}
/** Patch every visible balance/stat in place (home badge, table header, open profile). */
function syncAccountFigures() {
  if (!account) return;
  const figures = { points: account.points, wins: account.wins, roundsPlayed: account.roundsPlayed, earned: account.points - 10000 };
  for (const el of document.querySelectorAll('[data-account-figure]')) {
    const value = figures[el.dataset.accountFigure];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const text = number(value) + (el.dataset.figureSuffix || '');
    if (el.textContent !== text) el.textContent = text;
  }
}
/** A win or round settled while the profile is open: reload its history once, keeping the page and filter. */
function refreshOpenProfile() {
  const dialog = document.querySelector('#profile-dialog');
  if (!account || !profileData || !dialog.open || profileBusy || busy) return;
  const key = `${account.points}:${account.wins}:${account.roundsPlayed}`;
  if (key === `${profileData.points}:${profileData.wins}:${profileData.roundsPlayed}` || key === profileRefreshKey) return;
  // Never throw away an avatar choice in progress; the figures above are already patched.
  if (document.querySelector('#avatar-dialog').open) return;
  // Nor collapse a history entry someone is reading; the reload waits until it is closed.
  if (dialog.querySelector('.profile-event[open]')) return;
  profileRefreshKey = key;
  loadProfile(profileOffset, profileFilter);
}
function renderAuth() {
  document.querySelector('.entry-card').innerHTML = accountFormMarkup(authMode === 'register');
  for (const key of ['name','username']) { const input = document.querySelector(`#account-${key}`); if (input) input.value = authIdentity[key]; }
  syncAuthControls();
}
function syncAuthControls() {
  const form = document.querySelector('#auth-form'); if (!form) return;
  form.setAttribute('aria-busy', String(authBusy));
  for (const control of document.querySelectorAll('#auth-form input, #auth-form button, [data-auth-mode]')) control.disabled = authBusy;
}
function authError(message, field) {
  const status = document.querySelector('#auth-error'); if (!status) return;
  status.textContent = message;
  const input = field && document.getElementById(field);
  if (input) { input.setAttribute('aria-invalid','true'); input.focus(); }
  else status.focus();
}
function changeAuthMode(next) {
  if (authBusy || !['register','login'].includes(next) || next === authMode) return;
  for (const key of ['name','username']) { const input = document.querySelector(`#account-${key}`); if (input) authIdentity[key] = input.value; }
  authMode = next; renderAuth(); document.querySelector(`[data-auth-mode="${next}"]`).focus();
}
function syncProfileControls() {
  const root = document.querySelector('#profile-content');
  root.setAttribute('aria-busy', String(profileBusy));
  for (const control of root.querySelectorAll('button,input')) {
    control.dataset.profileLegal ??= control.disabled ? 'no' : 'yes';
    control.disabled = profileBusy || busy || control.dataset.profileLegal === 'no';
  }
  syncAvatarControls();
}
function syncAvatarControls() {
  const form = document.querySelector('#avatar-form'); if (!form) return;
  form.setAttribute('aria-busy', String(profileBusy));
  for (const control of form.querySelectorAll('button,input')) control.disabled = profileBusy || busy || (control.type === 'submit' && connection !== 'connected');
}
/** The profile dialog holds two pages: My Account and the Passbook (points history). */
function openProfile(view = 'account') {
  profileView = view;
  loadProfile(view === 'history' ? 0 : profileOffset, profileFilter);
}
function syncProfileHead() {
  const dialog = document.querySelector('#profile-dialog');
  dialog.dataset.view = profileView;
  document.querySelector('#profile-page-title').textContent = profileView === 'history' ? 'Points history' : 'My Account';
}
function openAvatarSheet() {
  const profile = profileData || account; if (!profile || profileBusy || busy) return;
  document.querySelector('#avatar-content').innerHTML = avatarSheetMarkup(profile);
  document.querySelector('#avatar-dialog').showModal();
  syncAvatarControls();
}
async function loadProfile(offset = 0, filter = profileFilter, view = profileView) {
  if (!account || profileBusy || busy) return;
  profileView = view;
  const epoch = ++profileEpoch;
  const dialog = document.querySelector('#profile-dialog'), root = document.querySelector('#profile-content');
  const focus = document.activeElement;
  const focusFilter = focus?.dataset.historyFilter, focusPage = focus?.dataset.profilePage, focusInProfile = root.contains(focus);
  if (!dialog.open) {
    root.innerHTML = '<p role="status">Loading your account…</p>';
    syncProfileHead(); dialog.showModal();
  }
  profileBusy = true; syncProfileControls();
  try {
    const profile = await request(`/api/profile?offset=${offset}&filter=${encodeURIComponent(filter)}`);
    if (epoch !== profileEpoch || !dialog.open || !account) return;
    profileData = profile; profileOffset = offset; profileFilter = filter; setAccount(profile);
    syncProfileHead();
    root.innerHTML = profileMarkup(profile, offset, esc, number, filter, profileView);
    if (focusFilter) root.querySelector(`[data-history-filter="${CSS.escape(focusFilter)}"]`)?.focus();
    else if (focusPage) root.querySelector(`[data-profile-page="${CSS.escape(focusPage)}"]`)?.focus();
    // A background refresh replaced the focused control: keep focus inside the dialog.
    if (focusInProfile && !dialog.contains(document.activeElement)) dialog.querySelector('[data-close="profile-dialog"]')?.focus();
  } catch (e) {
    if (epoch !== profileEpoch || !dialog.open) return;
    if (!profileData) root.innerHTML = `<p role="alert">${esc(e.message)}</p><button type="button" class="button secondary" data-profile-retry>Try again</button>`;
    toast(e.message, true);
  } finally {
    if (epoch === profileEpoch) { profileBusy = false; syncProfileControls(); }
  }
}
function confirm(title, text, action, kind, cardId) {
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-text').textContent = text;
  confirmAction = action; confirmIntent = confirmationIntent(state,kind,cardId);
  document.querySelector('#confirm-details').innerHTML = confirmationDetails(state,kind,cardId,esc);
  document.querySelector('#confirm-yes').textContent = kind === 'drop' ? 'Drop this round' : kind === 'leave' ? 'Leave table' : 'Submit declaration';
  document.querySelector('#confirm-dialog').showModal(); syncFlowControls();
}
function syncFlowControls() {
  if (document.querySelector('#confirm-dialog').open) {
    const problem = confirmationProblem(confirmIntent,state);
    const status = problem || (connection !== 'connected' ? 'Refreshing your table. Wait for a fresh snapshot before confirming.' : busy ? 'Wait for the current action to finish.' : '');
    const output = document.querySelector('#confirm-status'); if (output.textContent !== status) output.textContent = status;
    document.querySelector('#confirm-yes').disabled = !!status;
  }
  if (document.querySelector('#invite-dialog').open && (!state || state.code !== document.querySelector('#invite-room-code').textContent)) {
    document.querySelector('#invite-status').textContent = 'This table is no longer selected. Close the invite and check your joined tables.';
    for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = true;
  } else if (document.querySelector('#invite-dialog').open && state) {
    document.querySelector('#invite-seat-summary').textContent = state.players.length >= 6 ? '6 / 6 seated · Table full' : `${6-state.players.length} open ${state.players.length===5?'seat':'seats'}`;
    document.querySelector('#invite-access-note').textContent = state.hasPassword ? 'Password protected. Send the room password separately; it is never included in this link.' : 'No room password. Share this private link only with people you want to invite.';
  }
}
function turnText() {
  if (state.status === 'lobby') return 'The table is yours. Invite your people.';
  if (state.status === 'finished') return `${state.result.winnerName} takes the round.`;
  const p = state.players.find(p => p.id === state.turn);
  return state.turn === state.me ? state.phase === 'draw' ? 'Your turn. Pick a card.' : 'Select a discard. Make your move.' : `${p.name} is ${state.phase === 'draw' ? 'drawing' : 'choosing a discard'}…`;
}
function connectionNotice() {
  return `<section id="connection-banner" class="connection-banner connection-notice" role="status" aria-live="polite" aria-atomic="true" hidden><div class="connection-notice-heading"><img src="/assets/figma/connection-lost.svg" alt="" width="86" height="86"><div><span class="connection-kicker">Network status · your table is safe</span><h2 id="connection-title">Connection interrupted</h2><p id="connection-detail"></p></div></div><div class="connection-notice-footer"><span class="connection-progress"><img src="/assets/figma/connection-loading.svg" alt="" width="56" height="56"><span id="connection-progress">Connecting…</span></span><button type="button" class="button" id="connection-retry">Reconnect now</button></div></section>`;
}
function updateConnectionNotice() {
  const notice = document.querySelector('#connection-banner');
  if (!notice) return;
  const returningFocus = document.activeElement?.id === 'connection-retry';
  notice.setAttribute('aria-busy', connection === 'syncing' ? 'true' : 'false');
  notice.hidden = connection === 'connected';
  if (notice.hidden) {
    if (returningFocus) (document.querySelector('#connection') || document.querySelector('[data-switch-table]'))?.focus();
    return;
  }
  notice.dataset.connection = connection;
  const texts = {
    'connection-title': connection === 'syncing' ? 'Refreshing your table' : 'Internet connection lost',
    'connection-detail': state ? 'Reconnecting automatically. Your hand and groups stay here. Server timers keep running; game actions resume after the table is refreshed.' : 'Reconnecting to your tables automatically. Server timers keep running; no game actions will be replayed.',
    'connection-progress': connection === 'syncing' ? 'Verifying the latest table snapshot…' : 'Waiting for network · retrying automatically…',
  };
  for (const [id, text] of Object.entries(texts)) {
    const element = document.getElementById(id);
    if (element.textContent !== text) element.textContent = text;
  }
  const retry = document.querySelector('#connection-retry');
  retry.disabled = busy || polling;
  retry.textContent = polling ? 'Checking…' : 'Reconnect now';
}
// Small inline icons for the Figma table chrome (decorative; each button keeps its text label).
const svgIcon = body => `<svg class="tool-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const toolIcon = {
  home: svgIcon('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  refresh: svgIcon('<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>'),
  settings: svgIcon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  chat: svgIcon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" stroke-width="3"/>'),
  view: svgIcon('<path d="M6 7l5 5-5 5M13 7l5 5-5 5"/>'),
  standings: svgIcon('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  info: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>'),
  invite: svgIcon('<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>'),
  learn: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>'),
};
/** Table chrome. During play the Figma table keeps only Home, Refresh, View cards, Settings and Chat on screen:
 * Invite, Leave, Standings, How to play and Learn rummy live in the Settings sheet (ui/panels/settings.js), and the
 * joined tables and the call bar's slot move into the gameplay markup (control bar and hand panel). */
function roomChrome(playing = false) {
  return `<div class="room-heading"><div><div class="eyebrow">Your private club <span class="connection" id="connection" tabindex="-1">● Connected</span></div><h1>The friends’ table<span class="round-badge">${state.round ? `Round ${state.round}` : 'Waiting room'}</span></h1><div class="mode-badges" data-room-game-mode>${modeBadgeMarkup(state, esc)}</div></div>${playing ? '' : `<div class="button-row"><button class="button secondary small" data-action="invite">${toolIcon.invite}<span class="tool-label">Invite friends</span> <span class="tool-arrow">↗</span></button><button class="icon-button leave-button" data-action="leave" aria-label="Leave table" title="Leave table">${state.status === 'lobby' ? '<img src="/assets/figma/arrow-left.svg" alt="" width="24" height="24">' : '⇥'}</button></div>`}</div>
  ${playing ? '' : '<div id="table-switcher"></div>'}<nav class="board-toolbar" aria-label="Table tools"><button type="button" class="button secondary small" data-home>${toolIcon.home}<span class="tool-label">Home</span></button>${playing ? '' : `<button class="button secondary small tool-learn" data-action="tutorial">${toolIcon.learn}<span class="tool-label">Learn rummy</span></button>`}<button class="button secondary small side-button" data-panel="chat" aria-label="Chat" aria-describedby="chat-unread-description">${toolIcon.chat}<span class="tool-label">Chat</span> <span id="chat-unread-count" class="chat-unread-count" aria-hidden="true" hidden></span></button><span id="chat-unread-description" class="sr-only" role="status" aria-live="polite"></span><button class="button secondary small tool-view-cards" data-panel="hand" ${!state.hand.length ? 'disabled' : ''}>${toolIcon.view}<span class="tool-label">View cards</span></button>${playing ? '' : `<button class="button secondary small tool-standings" data-panel="standings">${toolIcon.standings}<span class="tool-label">Standings</span></button><button class="button secondary small tool-info" data-panel="information">${toolIcon.info}<span class="tool-label">Table info</span></button>`}<button class="button secondary small side-button" data-panel="settings">${toolIcon.settings}<span class="tool-label">Settings</span></button><button type="button" class="button secondary small tool-refresh" data-action="refresh"><span class="tool-label">Refresh</span>${toolIcon.refresh}</button></nav>${playing ? '' : '<div id="voice-slot" class="voice-slot"></div>'}
  ${connectionNotice()}<div id="command-status" class="sr-only" role="status"></div>
`;
}
// Use each player's stable seat index across waiting and active boards.
function seatAvatar(player) {
  const i = state.players.findIndex(p => p.id === player.id);
  return player.bot ? '<span aria-hidden="true">✦</span>' : `<img data-avatar-player="${esc(player.id)}" src="${avatarSource(player.avatar) || `/assets/figma/avatar-${i + 1}.${[1, 2, 3].includes(i) ? 'svg' : 'png'}`}" alt="" width="96" height="96">`;
}
function sidebarChatPosition() {
  const messages = document.querySelector('#messages');
  return messages ? { code: messages.dataset.table, top: messages.scrollTop, follow: messages.scrollHeight - messages.clientHeight - messages.scrollTop <= 24 } : null;
}
function restoreSidebarChat(position) {
  const messages = document.querySelector('#messages'); if (!messages) return;
  messages.dataset.table = state.code;
  messages.scrollTop = position?.code === state.code && !position.follow ? position.top : messages.scrollHeight;
}
function chatIsRead() {
  if (document.hidden) return false;
  const dialog = document.querySelector('#game-dialog');
  const inChat = dialog.open && openGamePanel === 'chat';
  if (!inChat && document.querySelector('dialog[open]')) return false;
  const messages = document.querySelector(inChat ? '#dialog-messages' : '#messages');
  // A sidebar hidden by the layout (phones, landscape play) has no boxes: nobody can be reading it.
  if (!inChat && !messages?.getClientRects().length) return false;
  if (!messages || messages.scrollHeight - messages.clientHeight - messages.scrollTop > 24) return false;
  const box = messages.getBoundingClientRect();
  return inChat || (box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth);
}
function markChatRead() {
  const entry = state && chatAttention.get(state.code); if (entry) entry.unread = [];
}
function syncChatIndicators() {
  if (!state) return;
  if (chatIsRead()) markChatRead();
  const count = chatAttention.get(state.code)?.unread.length || 0;
  const badge = document.querySelector('#chat-unread-count');
  if (badge) { badge.hidden = count === 0; badge.textContent = String(count); }
  const description = document.querySelector('#chat-unread-description'), text = count ? `${count} new messages at this table.` : 'No new messages at this table.';
  if (description && description.textContent !== text) description.textContent = text;
  for (const [listId,buttonId] of [['messages','sidebar-chat-latest'],['dialog-messages','dialog-chat-latest']]) {
    const list = document.getElementById(listId), button = document.getElementById(buttonId);
    if (!list || !button) continue;
    button.hidden = list.scrollHeight - list.clientHeight - list.scrollTop <= 24;
    button.textContent = count ? `Latest messages (${count} new) ↓` : 'Latest messages ↓';
  }
}
document.addEventListener('scroll', event => {
  if (['messages','dialog-messages'].includes(event.target.id)) syncChatIndicators();
}, true);
// The call bar is rebuilt by syncVoice after a room re-render, so its focus is put back afterwards.
const focusedVoiceControl = el => (el?.closest?.('#voice-slot') && ['join', 'mute', 'leave'].includes(el.dataset.voice) ? el.dataset.voice : null);
function restoreVoiceFocus(control) {
  if (!control) return;
  const slot = document.querySelector('#voice-slot');
  (slot?.querySelector(`[data-voice="${CSS.escape(control)}"]:not(:disabled)`) || slot?.querySelector('[data-voice]:not(:disabled)'))?.focus({ preventScroll: true });
}
function renderWaitingRoom() {
  const focused = document.activeElement;
  const focusKey = focused?.dataset.remove || focused?.dataset.action;
  const cursor = focused?.selectionStart, cursorEnd = focused?.selectionEnd, chatPosition = sidebarChatPosition(), pageY = scrollY;
  const voiceControl = focusedVoiceControl(focused);
  app.className = 'room-page waiting-page';
  app.innerHTML = waitingRoomMarkup(state, chatDraft, roomChrome(), esc, seatAvatar, botLevel);
  restoreSidebarChat(chatPosition);
  if (focused?.id === 'chat-input') { const input = document.querySelector('#chat-input'); input.focus({preventScroll:true}); input.setSelectionRange(cursor, cursorEnd ?? cursor); }
  else if (focused?.id === 'messages') document.querySelector('#messages').focus({preventScroll:true});
  else if (focusKey) [...app.querySelectorAll('[data-remove], [data-action]')].find(el => (el.dataset.remove || el.dataset.action) === focusKey && !el.disabled)?.focus();
  if (chatPosition?.code === state.code && ['messages','chat-input'].includes(focused?.id)) window.scrollTo(0,pageY);
  renderTableSwitcher(); syncControls(true); syncVoice();
  restoreVoiceFocus(voiceControl);
}
function renderRoom() {
  // A held or dragged card keeps its hand panel through a re-render, so a poll never takes the card from under
  // the finger; the fresh hand is drawn when the drag ends. A new table, round or screen cancels the drag instead.
  const keepHand = cardDrag && cardDrag.mode !== 'scroll' && state.status === 'playing' && app.dataset.gameView === `${state.code}:${state.round}` ? document.querySelector('#player-hand-panel') : null;
  if (cardDrag && !keepHand) endCardDrag(false);
  if (state.status === 'lobby') { renderWaitingRoom(); return; }
  const focused = document.activeElement;
  const focus = focused?.id, focusedCard = focused?.dataset.card, focusedAction = focused?.dataset.action;
  const selectionStart = focused?.selectionStart, selectionEnd = focused?.selectionEnd;
  const sameView = app.dataset.gameView === `${state.code}:${state.round}`;
  const handScroll = sameView ? document.querySelector('.hand-scroll')?.scrollLeft || 0 : 0;
  const pageY = window.scrollY, focusInApp = app.contains(focused);
  const handFocused = focused?.classList.contains('hand-scroll');
  const voiceControl = sameView && focusInApp ? focusedVoiceControl(focused) : null;
  const chatPosition = sidebarChatPosition();
  app.className = `room-page ${state.status === 'playing' ? 'gameplay-page' : ''}`;
  app.innerHTML = gameplayMarkup(state, groups, selected, chatDraft, roomChrome(state.status === 'playing'), { esc, number, card, seatAvatar, botLevel, turnText, ranks, looseOrder, wrongDeclare: wrongDeclare === `${state.code}:${state.round}` ? state.me : '' });
  const freshHand = keepHand && app.querySelector('#player-hand-panel');
  if (freshHand) {
    freshHand.replaceWith(keepHand); cardDrag.stale = true;
    if (cardDrag.mode === 'drag') { cardDrag.discard = dragDiscardLegal(cardDrag.cardId); app.querySelector('.open-pile')?.classList.toggle('discard-ready', cardDrag.discard); scheduleDragFrame(); }
  } else if (keepHand) endCardDrag(false);
  restoreSidebarChat(chatPosition);
  app.dataset.gameView = `${state.code}:${state.round}`;
  if (sameView && focusInApp) {
    const target = focusedCard ? app.querySelector(`[data-card="${CSS.escape(focusedCard)}"]`) : focusedAction ? app.querySelector(`[data-action="${CSS.escape(focusedAction)}"]`) : handFocused ? app.querySelector('.hand-scroll') : focus ? document.getElementById(focus) : null;
    (target && !target.disabled ? target : document.querySelector('#player-hand-title'))?.focus({ preventScroll: true });
    if (focus === 'chat-input') document.querySelector('#chat-input').setSelectionRange(selectionStart, selectionEnd ?? selectionStart);
  }
  const hand = document.querySelector('.hand-scroll'); if (hand) hand.scrollLeft = handScroll;
  renderTableSwitcher(); updateClock(); syncControls(true); syncVoice();
  restoreVoiceFocus(voiceControl);
  // Restore the page position only after the table switcher has its height back.
  if (sameView && focusInApp) window.scrollTo(0, pageY);
}
function updateClock() {
  updateTableClocks();
  if (!state) return;
  for (const clock of document.querySelectorAll('[data-declaration-clock]')) clock.textContent = `${remainingSeconds(state.deadline, clockOffset)}s left on your turn`;
  const seconds = remainingSeconds(state.deadline, clockOffset);
  // Player pills: only the current player's ring counts down.
  for (const ring of document.querySelectorAll('[data-timer]')) {
    const current = state.status === 'playing' && ring.dataset.timer === state.turn, text = current ? `${seconds}s` : '';
    if (ring.textContent !== text) ring.textContent = text;
    ring.style.setProperty('--progress', current ? String(Math.min(1, seconds / 60)) : '0');
    ring.classList.toggle('urgent', current && seconds <= 15);
  }
  const el = document.querySelector('#turn-clock'); if (!el) return;
  el.textContent = `${seconds}s`; el.classList.toggle('urgent', seconds <= 15);
  const timing = document.querySelector('#hand-turn-timing');
  if (timing && !timing.hidden) {
    document.querySelector('#hand-turn-clock').textContent = seconds ? `${seconds}s left to play` : 'Waiting for the table update…';
    document.querySelector('#turn-progress').value = Math.min(60, seconds);
    timing.classList.toggle('urgent', seconds <= 15);
    const key = `${state.code}:${state.round}:${state.deadline}`;
    // The last ten seconds of your own turn tick once a second; the first of them also vibrates.
    if (seconds >= 1 && seconds <= 10 && lastTick !== `${key}:${seconds}`) { lastTick = `${key}:${seconds}`; feedback('tick'); }
    if (seconds <= 10 && turnWarnings.get(state.code) !== key) {
      turnWarnings.set(state.code, key); if (seconds) feedback('hurry'); const live = document.querySelector('#turn-live');
      if (live) live.textContent = seconds ? `Your turn has ${seconds} seconds remaining.` : 'Your turn time has elapsed. Waiting for a fresh table update.';
    }
  }
}
function stashTableUi() {
  if (!state) return;
  saveGroups(); tableUi.set(state.code, { round: state.round, selected: [...selected], chatDraft });
}
function rememberTable(room) {
  const me = room.players.find(p => p.id === room.me);
  const summary = { code: room.code, version: room.version, round: room.round, status: room.status, phase: room.phase, deadline: room.deadline,
    yourTurn: room.status === 'playing' && room.turn === room.me && !me.dropped, dropped: !!me.dropped, playerCount: room.players.length };
  const index = tables.findIndex(t => t.code === room.code);
  if (index < 0) tables.push(summary); else tables[index] = summary;
  try { sessionStorage.setItem('mr-active-table', room.code); } catch { /* Optional recovery hint. */ }
}
function renderTableSwitcher() {
  const root = document.querySelector('#table-switcher');
  if (!root) return;
  const focused = document.activeElement?.dataset.switchTable;
  const markup = joinedTablesMarkup(tables, state?.code, tableLimit, esc);
  // Preserve focus and horizontal scroll when a poll changes only deadlines.
  if (root.dataset.markup !== markup) {
    const scroll = root.querySelector('nav')?.scrollLeft || 0;
    root.innerHTML = markup; root.dataset.markup = markup;
    root.querySelector('nav').scrollLeft = scroll;
    if (focused) root.querySelector(`[data-switch-table="${CSS.escape(focused)}"]`)?.focus();
  }
  updateTableClocks();
}
function updateTableClocks() {
  for (const progress of document.querySelectorAll('[data-table-progress]')) {
    const table = tables.find(t => t.code === progress.dataset.tableProgress);
    progress.hidden = !table || table.status !== 'playing' || !table.yourTurn;
    if (table) progress.value = Math.min(60, remainingSeconds(table.deadline, clockOffset));
  }
  // Control-bar chips: a mini ring and the seconds while a table is playing; gold on your turn, red when short.
  for (const ring of document.querySelectorAll('[data-table-ring]')) {
    const table = tables.find(t => t.code === ring.dataset.tableRing), live = table?.status === 'playing';
    const seconds = live ? remainingSeconds(table.deadline, clockOffset) : 0, text = live ? `${seconds}s` : '';
    if (ring.textContent !== text) ring.textContent = text;
    ring.style.setProperty('--progress', String(Math.min(1, seconds / 60)));
    ring.classList.toggle('urgent', live && seconds <= 15);
  }
  for (const label of document.querySelectorAll('[data-table-clock]')) {
    const table = tables.find(t => t.code === label.dataset.tableClock);
    if (!table) continue;
    label.textContent = table.status === 'lobby' ? `Waiting · ${table.playerCount}/6 seated` : table.status === 'finished' ? 'Round ended' : `${table.dropped ? 'Watching' : table.yourTurn ? 'Your turn' : 'Playing'} · ${remainingSeconds(table.deadline, clockOffset)}s`;
  }
}
function acceptTableList(result) {
  tables = result.tables; tableLimit = result.tableLimit; clockOffset = result.serverTime - Date.now();
  for (const code of turnWarnings.keys()) if (!tables.some(table => table.code === code)) turnWarnings.delete(code);
  for (const code of chatAttention.keys()) if (!tables.some(table => table.code === code)) chatAttention.delete(code);
  // Every page polls this, so it keeps the balance current after wins at any table.
  if (result.account) { setAccount(result.account); refreshOpenProfile(); }
  renderTableSwitcher(); refreshHomeTables();
}
function tablePicker() {
  if (account) { showHome('joined'); return; }
  exitTableFullscreen();
  state = null; selected.clear(); groups = []; looseOrder = []; chatDraft = '';
  document.querySelector('#game-dialog').close();
  if (!tables.length) { history.replaceState({}, '', '/'); landing(); return; }
  history.replaceState({}, '', '/'); app.className = 'room-page';
  app.innerHTML = tablePickerMarkup(tables.length, tableLimit, connectionNotice());
  renderTableSwitcher(); syncControls();
}
async function switchTable(code) {
  if (busy || connection !== 'connected' || code === state?.code) return;
  if (tables.find(t => t.code === code)?.status === 'playing') enterTableFullscreen();
  else fullscreenOffered = false;
  stashTableUi(); tableEpoch++; busy = true; setConnection('syncing');
  document.querySelector('#game-dialog').close();
  try {
    const result = await request(`/api/tables?code=${encodeURIComponent(code)}`); acceptTableList(result);
    if (!result.active) { tablePicker(); toast('That table is no longer available. Choose another table.', true); }
    else { accept(result.active); history.replaceState({}, '', `/?room=${state.code}`); }
    setConnection('connected');
  } catch (e) { setConnection('reconnecting'); toast(e.message, true); }
  finally { busy = false; syncControls(); }
}
async function restoreTables() {
  const invite = new URLSearchParams(location.search).get('room')?.toUpperCase();
  let preferred = invite;
  try { preferred ||= sessionStorage.getItem('mr-active-table'); } catch { /* Optional recovery hint. */ }
  const memberships = session.rooms || (session.room ? [session.room] : []);
  const code = memberships.includes(preferred) ? preferred : memberships[0];
  const result = await request(`/api/tables${code ? `?code=${encodeURIComponent(code)}` : ''}`); acceptTableList(result);
  if (account && /^[A-F0-9]{12}$/.test(invite || '') && !memberships.includes(invite)) { landing(); return; }
  if (result.active) { accept(result.active); history.replaceState({}, '', `/?room=${state.code}`); }
  else if (!tables.length) landing();
  else tablePicker();
}
function showTutorial(start = 0) {
  tutorialIndex = Number.isInteger(start) && tutorialSteps[start] ? start : 0; tutorialAnswers.clear(); renderTutorial();
  document.querySelector('#rules-dialog').close();
  document.querySelector('#tutorial-dialog').showModal();
}
function renderTutorial() {
  const step = tutorialSteps[tutorialIndex];
  document.querySelector('#tutorial-topics').innerHTML = tutorialTopicsMarkup(tutorialIndex, esc);
  document.querySelector('#tutorial-practice').innerHTML = tutorialPracticeMarkup(tutorialIndex, tutorialAnswers.get(tutorialIndex), esc);
  document.querySelector('#tutorial-live-note').textContent = tables.some(table => table.status === 'playing') ? 'Your game stays live. Turn timers keep running while you learn.' : 'Practice examples use teaching cards, separate from your hand.';
  document.querySelector('#tutorial-title').textContent = step.title;
  document.querySelector('#tutorial-progress').textContent = `Step ${tutorialIndex + 1} of ${tutorialSteps.length}`;
  document.querySelector('#tutorial-dialog').dataset.step = String(tutorialIndex + 1);
  document.querySelector('#tutorial-content').innerHTML = `${tutorialIndex === 5 ? '<section class="tutorial-declare-intro" aria-label="Declaration checklist"><span class="tutorial-declare-kicker">Final step · declare with confidence</span><strong>Your declaration checklist</strong><ol><li>Draw one card and choose your final discard.</li><li>Arrange the remaining 13 cards into valid groups.</li><li>Include at least two sequences, with one pure sequence.</li><li>Submit your declaration for server validation.</li></ol><p>An invalid declaration leaves your hand and turn open without a penalty.</p></section>' : ''}${tutorialIndex === 4 ? '<section class="tutorial-scoring-intro" aria-label="Penalty scoring example"><span class="tutorial-scoring-kicker">Rule 4 · count unmatched cards</span><strong>King + Queen + Five = 25 points</strong><div class="tutorial-scoring-breakdown"><span><b>10</b><small>King</small></span><span aria-hidden="true">+</span><span><b>10</b><small>Queen</small></span><span aria-hidden="true">+</span><span><b>5</b><small>Five</small></span><span aria-hidden="true">=</span><span class="tutorial-scoring-total"><b>25</b><small>Penalty points</small></span></div><p>Aces and face cards count 10, number cards count their rank, and jokers count 0. Round penalties are capped at 80.</p></section>' : ''}${tutorialIndex === 3 ? '<section class="tutorial-set-intro" aria-label="Valid set rule"><span class="tutorial-set-kicker">Rule 3 · complete a set</span><strong>Same rank. Different suits.</strong><span>9♥ + 9♠ + 9♣ = valid set</span><p>A set has three or four cards. Repeating the same suit does not make a valid set, even with two decks.</p></section>' : ''}${tutorialIndex === 2 ? '<section class="tutorial-joker-intro" aria-label="Impure sequence rule"><span class="tutorial-joker-kicker">Rule 2 · a joker as a substitute</span><strong>Use a joker to complete a sequence.</strong><span>7♠ → 8♠ → Joker (as 9♠)</span><p>Unlike a pure sequence, this example uses a printed joker to fill the missing rank.</p></section>' : ''}${tutorialIndex === 1 ? '<section class="tutorial-pure-intro" aria-label="Pure sequence rule"><span class="tutorial-pure-kicker">Rule 1 · required for a valid declaration</span><strong>Same suit. Consecutive ranks. No substitute joker.</strong><span>Example: 3♥ → 4♥ → 5♥</span></section>' : ''}${tutorialIndex === 0 ? '<div class="tutorial-welcome" aria-label="How a turn works"><span class="tutorial-welcome-label">Your first hand</span><div class="tutorial-welcome-flow"><span><strong>13</strong><small>Start with cards</small></span><span class="tutorial-flow-arrow" aria-hidden="true">→</span><span><strong>+1</strong><small>Draw a card</small></span><span class="tutorial-flow-arrow" aria-hidden="true">→</span><span><strong>−1</strong><small>Discard a card</small></span></div></div>' : ''}<p>${esc(step.text)}</p>${step.cards.length ? `<div class="tutorial-cards cards${tutorialIndex === 1 ? ' tutorial-pure-cards' : tutorialIndex === 2 ? ' tutorial-joker-cards' : tutorialIndex === 3 ? ' tutorial-set-cards' : tutorialIndex === 4 ? ' tutorial-scoring-cards' : ''}" aria-label="Example cards">${step.cards.map((c, i) => card({ ...c, id: `tutorial-${tutorialIndex}-${i}` }, false, false, null)).join('')}</div>` : ''}<p class="tutorial-note">${esc(step.note)}</p>`;
  document.querySelector('#tutorial-back').disabled = tutorialIndex === 0;
  document.querySelector('#tutorial-next').textContent = tutorialIndex === tutorialSteps.length - 1 ? 'Finish tutorial' : 'Next →';
}
function showGamePanel(panel, fromSettings = false) {
  if (!state) return;
  openGamePanel = panel; panelFromSettings = fromSettings;
  if (panel === 'hand') { handFilter = 'all'; handFilterKey = `${state.code}:${state.round}`; }
  if (panel === 'chat') chatComposerMode = 'replies';
  if (panel === 'lastDeal') lastDealRound = state.history?.[0]?.round ?? null;
  document.querySelector('#game-panel-content').innerHTML = ''; renderGamePanel();
  const dialog = document.querySelector('#game-dialog');
  if (dialog.open && (fromSettings || panel === 'settings')) {
    const heading = document.querySelector('#game-panel-title'); heading.tabIndex = -1; heading.focus();
  }
  if (!dialog.open) dialog.showModal();
  if (panel === 'chat') { const messages = document.querySelector('#dialog-messages'); messages.scrollTop = messages.scrollHeight; markChatRead(); syncChatIndicators(); }
}
function renderGamePanel() {
  if (!openGamePanel || !state) return;
  const titles = { chat: 'Table talk', hand: 'Your cards', standings: 'Table standings', information: 'Game information', settings: 'Your display settings', lastDeal: 'Last completed deal', declaration: 'Declaration · Try again', bestDeclaration: 'Best Possible Declaration' };
  const content = document.querySelector('#game-panel-content');
  const lastDeal = state.history?.[0];
  const hasLastDeal = Array.isArray(lastDeal?.scores) && lastDeal.scores.length > 0;
  if (openGamePanel === 'settings' && content.querySelector('[data-preference]')) {
    content.querySelector('[data-settings-panel=lastDeal]').disabled = !hasLastDeal;
    content.querySelector('#settings-last-deal-help').textContent = hasLastDeal ? 'Browse completed rounds at this table.' : 'Available after the first completed round.';
    return;
  }
  const focused = document.activeElement?.id;
  const cursor = document.activeElement?.selectionStart;
  const cursorEnd = document.activeElement?.selectionEnd;
  const oldMessages = content.querySelector('.messages');
  const scroll = oldMessages?.scrollTop || 0;
  const nearBottom = !oldMessages || oldMessages.scrollHeight - oldMessages.clientHeight - scroll < 32;
  const dialog = document.querySelector('#game-dialog');
  const panelScroll = dialog.scrollTop;
  dialog.dataset.panel = openGamePanel;
  dialog.classList.toggle('declaration-notice', openGamePanel === 'declaration');
  dialog.querySelector('.dialog-head [data-close]').textContent = '×';
  document.querySelector('#game-panel-title').textContent = titles[openGamePanel];
  if (openGamePanel === 'chat') {
    content.innerHTML = chatPanelMarkup(state, chatDraft, chatComposerMode, busy, connection, { esc, chatEmojis, chatReplies, unreadCount: chatAttention.get(state.code)?.unread.length || 0 });
    const messages = content.querySelector('.messages');
    messages.scrollTop = nearBottom ? messages.scrollHeight : scroll;
  } else if (openGamePanel === 'hand') {
    const key = `${state.code}:${state.round}`;
    if (handFilterKey !== key) { handFilter = 'all'; handFilterKey = key; }
    content.innerHTML = handPanelMarkup(state, groups, { esc, number, card, ranks, looseOrder }, handFilter);
  } else if (openGamePanel === 'standings') {
    const revealedOpen = content.querySelector('.standings-revealed')?.open || false;
    content.innerHTML = standingsPanelMarkup(state, revealedOpen, { esc, number, card, seatAvatar, ranks });
  } else if (openGamePanel === 'information') {
    content.innerHTML = informationPanelMarkup(state, { esc, number });
  } else if (openGamePanel === 'settings') {
    content.innerHTML = settingsPanelMarkup(state, hasLastDeal, { ...preferences, ...feedbackPreferences(preferences), vibrationSupported: canVibrate(), fullScreen: fullScreenDuringPlay }, preferenceSaveMessage, { esc });
  } else if (openGamePanel === 'lastDeal') {
    const deals = state.history || [];
    const index = Math.max(0, deals.findIndex(deal => deal.round === lastDealRound));
    lastDealRound = deals[index]?.round ?? null;
    content.innerHTML = lastDealPanelMarkup(deals[index], { esc, number }, deals);
  } else if (openGamePanel === 'bestDeclaration') {
    content.innerHTML = bestDeclarationPanelMarkup(busy, connection, state, selected, esc);
  } else if (openGamePanel === 'declaration') {
    content.innerHTML = declarationPanelMarkup(declarationError, busy, connection, esc, state, selected);
  }
  if (panelFromSettings && ['information', 'lastDeal', 'standings'].includes(openGamePanel)) content.insertAdjacentHTML('beforeend', '<button type="button" class="button secondary settings-back" data-settings-panel="settings">Back to settings</button>');
  if (focused === 'dialog-chat-input') {
    const input = content.querySelector('#dialog-chat-input');
    input?.focus({ preventScroll: true }); input?.setSelectionRange(cursor, cursorEnd ?? cursor);
  } else if (openGamePanel === 'chat' && focused && (focused.startsWith('chat-') || focused === 'dialog-chat-send' || focused === 'dialog-messages' || focused === 'dialog-chat-latest')) {
    document.getElementById(focused)?.focus({ preventScroll: true });
  } else if (openGamePanel === 'hand') {
    dialog.scrollTop = panelScroll;
    if (focused === 'hand-view-back' || focused?.startsWith('hand-filter-')) document.getElementById(focused)?.focus({ preventScroll: true });
  } else if (openGamePanel === 'standings' && ['standings-reveal-toggle', 'standings-back'].includes(focused)) {
    const control = document.getElementById(focused) || dialog.querySelector('[data-close]');
    control?.focus({ preventScroll: true });
  }
  if (['lastDeal','declaration','bestDeclaration','information'].includes(openGamePanel)) {
    dialog.scrollTop = panelScroll;
    if (focused) (document.getElementById(focused) || dialog.querySelector('[data-close]'))?.focus({preventScroll:true});
  }
  updateClock(); syncChatIndicators();
}
function updatePresence() {
  if (!state) return;
  for (const image of document.querySelectorAll('[data-avatar-player]')) {
    const i = state.players.findIndex(p => p.id === image.dataset.avatarPlayer);
    if (i < 0) continue;
    const source = avatarSource(state.players[i].avatar) || `/assets/figma/avatar-${i + 1}.${[1, 2, 3].includes(i) ? 'svg' : 'png'}`;
    if (image.getAttribute('src') !== source) image.src = source;
  }
  for (const badge of document.querySelectorAll('[data-presence-player]')) {
    const player = state.players.find(p => p.id === badge.dataset.presencePlayer);
    if (!player) continue;
    const value = player.bot ? 'bot' : connection !== 'connected' ? player.id === state.me ? 'reconnecting' : 'unknown' : player.presence;
    const { status, label } = presencePresentation(value);
    // A heartbeat changes these nodes only, preserving hand and chat focus.
    if (badge.textContent !== label) badge.textContent = label;
    badge.dataset.presence = status;
    badge.setAttribute('aria-label', `${player.name}: ${label}`);
    const seat = badge.closest('[data-player-seat]');
    if (seat) seat.dataset.playerPresence = status;
  }
  // Pill bubbles follow presence too; your own "Wrong declare" keeps priority.
  const declaredWrong = wrongDeclare === `${state.code}:${state.round}`;
  for (const pill of app.querySelectorAll('.bubble-host[data-player-seat]')) {
    const player = state.players.find(p => p.id === pill.dataset.playerSeat);
    if (!player) continue;
    const text = declaredWrong && player.id === state.me ? 'Wrong declare' : ['away', 'offline'].includes(player.presence) ? 'Player away' : '';
    let bubble = pill.querySelector('.pill-bubble');
    if (!text) { bubble?.remove(); continue; }
    if (!bubble) { bubble = document.createElement('span'); bubble.className = 'pill-bubble'; pill.append(bubble); }
    if (bubble.textContent !== text) bubble.textContent = text;
  }
}
function syncControls(fresh = false) {
  for (const control of document.querySelectorAll('#table-entry-form input, #table-password-toggle, [data-table-mode]')) control.disabled = busy;
  document.querySelector('#table-entry-submit').textContent = busy ? (tableEntryMode === 'create' ? 'Creating table…' : 'Joining table…') : tableEntryMode === 'create' ? 'Create table' : 'Join table';
  syncFlowControls(); syncAuthControls(); updateConnectionNotice(); syncProfileControls(); syncAccountPageControls(); syncChatIndicators();
  for (const button of document.querySelectorAll('[data-switch-table], [data-attention-table], [data-add-table], [data-home-entry], #table-entry-form button[type="submit"]')) button.disabled = busy || connection !== 'connected' || ((button.hasAttribute('data-add-table') || button.hasAttribute('data-home-entry')) && tables.length >= tableLimit);
  for (const button of document.querySelectorAll('[data-home], [data-results-home], [data-home-tab], [data-home-filter]')) button.disabled = busy;
  if (!state) {
    if (pendingHomeInvite && !busy && connection === 'connected') {
      const invite = pendingHomeInvite; pendingHomeInvite = '';
      if (tables.length < tableLimit) openTableEntry('join', invite);
      else toast('All your table seats are in use. Leave a table between rounds before joining this invite.', true);
    }
    app.setAttribute('aria-busy', String(busy));
    return;
  }
  const blocked = busy || connection !== 'connected';
  app.querySelectorAll(commandSelector).forEach(button => {
    if (fresh || !button.dataset.legal) button.dataset.legal = button.disabled ? 'no' : 'yes';
    button.disabled = blocked || button.dataset.legal === 'no';
  });
  app.querySelectorAll('[data-card], [data-ungroup], [data-action="sort"], [data-action="group"]').forEach(button => {
    if (fresh || !button.dataset.legal) button.dataset.legal = button.disabled ? 'no' : 'yes';
    button.disabled = busy || button.dataset.legal === 'no';
  });
  updatePresence();
  const guideTitle = document.querySelector('#turn-guide-title'), guideDetail = document.querySelector('#turn-guide-detail');
  if (guideTitle) {
    const guide = gameplayGuidance(state, selected);
    guideTitle.textContent = busy ? 'Sending your action…' : connection !== 'connected' ? 'Refreshing your table…' : guide.title;
    const detail = connection !== 'connected' ? 'Your hand is kept here. Server timers continue; actions resume after a fresh snapshot.' : busy ? 'Wait for confirmation before choosing another action.' : guide.detail;
    guideDetail.textContent = detail;
    const handHint = document.querySelector('#hand-action-hint'); if (handHint) handHint.textContent = detail;
  }
  app.setAttribute('aria-busy', String(busy));
  const indicator = document.querySelector('#connection');
  if (indicator) {
    indicator.textContent = connection === 'connected' ? '● Connected' : connection === 'syncing' ? '● Syncing' : '● Reconnecting';
    indicator.classList.toggle('offline', connection !== 'connected');
  }
  const arrangeButtons = document.querySelectorAll('[data-panel-action="arrange"], [data-action="arrange"]');
  const declarationStatusEl = document.querySelector('#declaration-turn-status');
  if (declarationStatusEl) {
    const text = declarationStatus(state, selected, busy, connection);
    if (declarationStatusEl.textContent !== text) declarationStatusEl.textContent = text;
  }
  for (const arrange of arrangeButtons) arrange.disabled = blocked || state.status !== 'playing' || !state.hand.length;
  const dialogSend = document.querySelector('#dialog-chat-send');
  if (dialogSend) dialogSend.disabled = blocked || !chatDraft.trim();
  const counter = document.querySelector('#dialog-chat-count');
  if (counter) { counter.textContent = `${chatDraft.length}/240`; counter.classList.toggle('chat-count-warning', chatDraft.length >= 220); }
  const dialogStatus = document.querySelector('#dialog-chat-status');
  if (dialogStatus) dialogStatus.textContent = connection !== 'connected' ? 'Reconnecting. Your draft is kept until you can send.' : busy ? 'Sending your action…' : 'Only players at this table can read these messages.';
  const status = document.querySelector('#command-status');
  if (status) status.textContent = busy ? 'Sending your action…' : '';
}
function setConnection(next) { connection = next; syncControls(); }
async function action(actionName, extra = {}) {
  if (busy || !state || connection !== 'connected') return false;
  tableEpoch++; busy = true; syncControls();
  try {
    const result = await request('/api/action', { code: state.code, version: state.version, action: actionName, ...extra });
    if (actionName === 'arrange') {
      const arranged = arrangedGroups(result, state.hand, state.wildRank);
      groups = arranged.groups; saveGroups(); selected.clear(); renderRoom();
      toast(arranged.message, false, true);
    } else if (result.left) {
      const departed = state.code; state = null;
      if (voice?.snapshot().code === departed) voice.leave({ silent: true }); // the server dropped us from its call with the seat
      tableUi.delete(departed); chatAttention.delete(departed); tables = tables.filter(t => t.code !== departed); tablePicker();
    }
    else { if (['discard', 'declare'].includes(actionName)) selected.clear(); accept(result); if (['draw', 'discard'].includes(actionName)) feedback(actionName); if (actionName === 'chat') { markChatRead(); syncChatIndicators(); } saveGroups(); }
    return true;
  } catch (e) {
    if (!e.status || e.status >= 500) setConnection('reconnecting');
    feedback('error');
    if (actionName === 'declare' && e.status === 400) { declarationError = e.message; wrongDeclare = `${state.code}:${state.round}`; renderRoom(); showGamePanel('declaration'); }
    toast(e.message, true); return false;
  }
  finally { busy = false; syncControls(); }
}
const voiceNotices = { moved: 'Voice moved to another device.', 'mic-lost': 'The microphone stopped. Tap Join voice to reconnect.' };
/** Voice snapshots: toast why a call ended by itself, then redraw the call bar. */
function voiceChanged(snap) {
  if (snap?.notice && voiceNotices[snap.notice]) toast(voiceNotices[snap.notice], true);
  syncVoice();
}
const voiceErrors = { 'mic-denied': 'Microphone access is off. Allow it in your browser settings to talk.', 'mic-unavailable': 'No microphone found on this device.' };
/** Call bar for the shown table, plus in-place seat indicators. Safe to call at any time. */
function syncVoice() {
  if (!voice || !state) return;
  const snap = voice.snapshot(), here = snap.code === state.code, live = here && snap.inCall;
  const slot = document.querySelector('#voice-slot');
  if (slot) {
    const bar = { enabled: state.voiceEnabled === true, inCall: live, joining: here && snap.joining, muted: snap.muted,
      members: snap.members.size, talking: snap.talking.size, failed: snap.failed.size };
    const markup = voiceBarMarkup(bar, esc);
    // Rebuild only when the bar's structure changes. Talking counts change every 200 ms, so text and
    // pressed state are patched in place: replacing the buttons mid-click would lose a Mute tap.
    const key = `${bar.enabled}:${bar.inCall}:${bar.joining}:${bar.failed > 0}`;
    if (slot.dataset.key !== key) {
      const focused = slot.contains(document.activeElement) ? document.activeElement.dataset.voice : null;
      slot.innerHTML = markup; slot.dataset.key = key; slot.hidden = !markup;
      if (focused) (slot.querySelector(`[data-voice="${CSS.escape(focused)}"]`) || slot.querySelector('[data-voice]'))?.focus({ preventScroll: true });
    } else if (markup) {
      const next = document.createElement('template'); next.innerHTML = markup;
      for (const selector of ['.voice-count', '.voice-badge', '.voice-warning', '[data-voice="mute"] .voice-label']) {
        const from = next.content.querySelector(selector), to = slot.querySelector(selector);
        if (from && to && to.textContent !== from.textContent) to.textContent = from.textContent;
      }
      const pressed = next.content.querySelector('[data-voice="mute"]')?.getAttribute('aria-pressed'), mute = slot.querySelector('[data-voice="mute"]');
      if (pressed && mute && mute.getAttribute('aria-pressed') !== pressed) mute.setAttribute('aria-pressed', pressed);
    }
  }
  // My own call has the freshest roster; otherwise the room view shows who is talking already.
  const roster = Array.isArray(state.voice) ? state.voice : [];
  const memberIds = live ? snap.members : roster.map(m => String(m.id));
  const mutedIds = live ? snap.mutedIds : roster.filter(m => m.muted).map(m => String(m.id));
  const talking = live ? snap.talking : [];
  for (const seat of document.querySelectorAll('[data-player-seat]:not(.player-pill)')) {
    const value = seatVoiceState(memberIds, mutedIds, talking, seat.dataset.playerSeat);
    if (value) { if (seat.dataset.voice !== value) seat.dataset.voice = value; } else seat.removeAttribute('data-voice');
  }
}
function voiceCommand(kind) {
  if (!voice || !state) return;
  // join() must start inside the tap so phones allow the microphone and audio playback.
  if (kind === 'join') voice.join(state.code).catch(e => {
    if (e?.message === 'voice-busy') return;
    toast(voiceErrors[e?.message] || (e?.status && e.message) || "Couldn't join voice. Try again.", true);
  });
  else if (kind === 'mute') voice.setMuted(!voice.snapshot().muted);
  else if (kind === 'leave') voice.leave();
}
async function poll() {
  if ((!account && !state && !tables.length) || polling || busy) return;
  polling = true; const code = state?.code, epoch = tableEpoch;
  if (connection !== 'connected') setConnection('syncing');
  // Voice signalling rides this poll only; the payload is fed back only when this URL asked for it.
  const voiceParams = voice?.pollParams() || '';
  try {
    const query = `${code ? `&code=${encodeURIComponent(code)}` : ''}${voiceParams}`;
    const result = await request(`/api/tables${query ? `?${query.slice(1)}` : ''}`);
    if (voiceParams) voice.accept(result.voice ?? null);
    if (busy || epoch !== tableEpoch || code !== state?.code) return;
    failures = 0; acceptTableList(result);
    if (result.active) accept(result.active);
    else if (state) { stashTableUi(); tableUi.delete(code); tablePicker(); toast('Your selected table closed. Choose another table.', true); }
    else if (!tables.length && !document.querySelector('.home-page')) tablePicker();
    setConnection('connected');
  } catch (e) {
    if (busy || epoch !== tableEpoch || code !== state?.code) return;
    if (++failures === 2) toast('Connection interrupted. Reconnecting automatically…', true);
    setConnection('reconnecting');
  } finally { polling = false; syncControls(); }
}
app.addEventListener('click', async event => {
  // Guests never tap Deal (polling turns their table to play), so their first table tap asks instead.
  if (!fullscreenOffered && app.classList.contains('gameplay-page') && !event.target.closest('[data-home], [data-results-home], [data-switch-table], [data-action="leave"], [data-voice]')) enterTableFullscreen();
  const target = event.target.closest('button'); if (!target || target.disabled) return;
  if (target.id === 'connection-retry') { if (!busy && !polling && connection !== 'connected') poll(); return; }
  if (target.dataset.panel) { showGamePanel(target.dataset.panel); return; }
  if (target.dataset.voice) { voiceCommand(target.dataset.voice); return; }
  if (target.dataset.botLevel) {
    botLevel = ['easy', 'medium', 'hard'].includes(target.dataset.botLevel) ? target.dataset.botLevel : 'medium';
    try { localStorage.setItem('mr-bot-level', botLevel); } catch { /* Optional preference. */ }
    for (const button of app.querySelectorAll('[data-bot-level]')) button.setAttribute('aria-pressed', String(button.dataset.botLevel === botLevel));
    return;
  }
  if (target.dataset.authMode) { changeAuthMode(target.dataset.authMode); return; }
  if (target.dataset.passwordToggle) {
    const input = document.getElementById(target.dataset.passwordToggle), visible = input.type === 'password';
    input.type = visible ? 'text' : 'password'; target.setAttribute('aria-pressed',String(visible));
    target.textContent = visible ? 'Hide' : 'Show'; target.setAttribute('aria-label',`${visible?'Hide':'Show'} ${input.id==='account-confirm'?'confirmation password':'password'}`); return;
  }
  if (target.dataset.mode) { mode = target.dataset.mode; landing(); return; }
  if (target.dataset.card) {
    const id = target.dataset.card; selected.has(id) ? selected.delete(id) : selected.add(id);
    renderRoom(); document.querySelector(`[data-card="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); return;
  }
  if (target.dataset.ungroup !== undefined) { groups.splice(Number(target.dataset.ungroup), 1); saveGroups(); renderRoom(); return; }
  if (target.dataset.remove) return action('removeBot', { playerId: target.dataset.remove });
  if (target.dataset.roomMode) return action('setMode', modeFromKey(target.dataset.roomMode, { mode: state.mode, target: state.target }));
  if (target.dataset.roomDeals) return action('setMode', normalizeMode('deals', target.dataset.roomDeals));
  if (target.dataset.draw) return action('draw', { source: target.dataset.draw });
  switch (target.dataset.action) {
    case 'invite': case 'rules': case 'tutorial': case 'leave': tableTool(target.dataset.action); break;
    case 'show-results': document.querySelector('.results')?.scrollIntoView({block:'start',behavior:'auto'}); document.querySelector('#round-results-title')?.focus({preventScroll:true}); break;
    case 'show-hand': document.querySelector('#player-hand-panel')?.scrollIntoView({ block: 'start', behavior: 'auto' }); document.querySelector('#player-hand-title')?.focus({ preventScroll: true }); break;
    case 'sort': {
      const sorted = [...state.hand].sort((a, b) => ['S', 'H', 'C', 'D', 'J'].indexOf(a.suit) - ['S', 'H', 'C', 'D', 'J'].indexOf(b.suit) || a.rank - b.rank);
      groups = [{ ids: sorted.map(c => c.id), title: 'Sorted by suit' }]; looseOrder = []; selected.clear(); saveGroups(); renderRoom(); break;
    }
    case 'group': {
      if (selected.size < 2) break;
      groups = groups.map(g => ({ ...g, title: 'Group', ids: g.ids.filter(id => !selected.has(id)) })).filter(g => g.ids.length);
      groups.push({ title: 'Your group', ids: [...selected] }); selected.clear(); saveGroups(); renderRoom(); break;
    }
    case 'drop': confirm('Sit this round out?', dropConsequence(state), () => action('drop'), 'drop'); break;
    case 'leave':
      if (state.status === 'playing' && !state.players.find(p => p.id === state.me)?.spectator) toast('Leave after the round ends. You can drop to sit this round out.', true);
      else confirm('Leave the table?', 'Your seat will be released. If you’re the host, another friend takes over.', () => action('leave'), 'leave');
      break;
    case 'refresh': if (!polling && !busy) poll(); break;
    case 'show':
      // SHOW HERE is inert until you can declare; tapping it then says why.
      if (target.getAttribute('aria-disabled') === 'true') { toast(target.title, true); break; }
      // falls through: the same declaration flow as the Declare button.
    case 'declare': confirmDeclare(); break;
    case 'discard': await action('discard', { cardId: [...selected][0] }); break;
    case 'arrange': await action('arrange'); break;
    case 'newGame': await action('newGame'); break;
    case 'start': enterTableFullscreen(); await action('start'); break;
    case 'addBot': await action('addBot', { level: botLevel }); break;
  }
});
// Invite, How to play, Learn rummy, My account and Leave: from the table chrome between rounds, from the Settings sheet during play.
function tableTool(name) {
  if (!state) return;
  if (name === 'invite') {
    inviteEpoch++; document.querySelector('#invite-content').innerHTML = (account ? '<section class="invite-friends" aria-labelledby="invite-friends-title"><h3 id="invite-friends-title">Invite a friend</h3><div id="invite-friends-list"></div></section>' : '') + inviteMarkup(state,location.origin,esc);
    if (account) loadInviteFriends();
    document.querySelector('#invite-dialog').showModal(); syncFlowControls();
  } else if (name === 'rules') document.querySelector('#rules-dialog').showModal();
  else if (name === 'tutorial') showTutorial();
  else if (name === 'account') { if (account) openProfile('account'); }
  else if (name === 'leave') {
    if (busy || connection !== 'connected') return;
    if (state.status === 'playing') toast('Leave after the round ends. You can drop to sit this round out.', true);
    else confirm('Leave the table?', 'Your seat will be released. If you’re the host, another friend takes over.', () => action('leave'), 'leave');
  }
}
function confirmDeclare() {
  const cardId = [...selected][0];
  confirm('Ready to show your hand?', 'Your selected card is the final discard. We’ll check the other 13 for two sequences, one pure, and valid groups throughout.', () => action('declare', { cardId }), 'declare', cardId);
}
// A card dropped on SHOW HERE becomes your one selected card, then the usual declaration confirm opens.
function showFromDrop(cardId) {
  selected = new Set([cardId]); renderRoom();
  const zone = app.querySelector('.show-zone[data-action="show"]');
  if (!zone || zone.disabled) return;
  const me = state.players.find(p => p.id === state.me);
  const ready = state.status === 'playing' && state.turn === state.me && !me?.dropped && state.phase === 'discard' && state.hand.length === 14 && gameplayGuidance(state, selected).canDiscard;
  if (ready) confirmDeclare();
  else toast(zone.title || 'Show is available on your turn.', true);
}
// Hand drag, with Pointer Events so touch, mouse and pen all work. A mouse or pen drag starts once the card has
// moved more than 8px. On touch, hold the card for 180ms first: moving sooner is an ordinary scroll (sideways
// through the hand, or up and down the page), and a quick tap still selects. While dragging, a lifted copy follows
// the pointer and a marker shows where the card will land. A drop reorders a fan, moves the card into another
// group, Ungrouped or a new group (+), discards it on the open pile when discarding is legal, or goes to SHOW HERE
// (the declaration flow). Anything else snaps the card back. Polls during a drag keep the hand panel (renderRoom).
const DRAG_SLOP = 8, TOUCH_HOLD = 180;
const calmMotion = () => document.documentElement.classList.contains('quiet-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const holdingCard = () => !!cardDrag && ['armed', 'drag'].includes(cardDrag.mode);
const preventTouchScroll = event => { if (holdingCard() && event.cancelable) event.preventDefault(); };
/** A drag discard follows the Discard button's rules for that one card, plus the pending and connection guards. */
const dragDiscardLegal = cardId => !!state && !busy && connection === 'connected' && gameplayGuidance(state, new Set([cardId])).canDiscard;
const handCard = id => app.querySelector(`.hand-scroll [data-card="${CSS.escape(id)}"]`);
/** What lies under the pointer: a hand position (with the marker's place), the open pile, or SHOW HERE. Reads only. */
function dragTarget(drag, x, y) {
  const zone = document.elementFromPoint(x, y)?.closest('#player-hand-panel [data-group], .show-zone[data-action="show"], .open-pile');
  if (!zone) return null;
  if (zone.classList.contains('open-pile')) return drag.discard ? { kind: 'discard', zone } : null;
  if (zone.dataset.action === 'show') return { kind: 'show', zone };
  const key = zone.dataset.group;
  if (key === 'new') return { kind: 'hand', zone, drop: { group: 'new' } };
  const cards = [...zone.querySelectorAll('.cards [data-card]')].filter(el => el.dataset.card !== drag.cardId);
  const rects = cards.map(el => el.getBoundingClientRect()), index = insertionIndex(rects, x);
  const fan = rects[0] || zone.querySelector('.cards')?.getBoundingClientRect();
  const marker = fan && { x: index < rects.length ? rects[index].left : rects.length ? rects[rects.length - 1].right : fan.left, top: fan.top, height: fan.height || 48 };
  return { kind: 'hand', zone, marker, drop: { group: key === 'loose' ? 'loose' : Number(key), before: cards[index]?.dataset.card ?? null, after: cards[index - 1]?.dataset.card ?? null } };
}
function dragFrame() {
  if (!cardDrag || cardDrag.mode !== 'drag') return;
  cardDrag.frame = 0;
  const { ghost, marker, x, y, offset } = cardDrag;
  // Near either end of a hand wider than the screen, keep scrolling while the card is held there.
  const hand = app.querySelector('.hand-scroll'), edge = hand?.getBoundingClientRect();
  const step = edge && hand.scrollWidth > hand.clientWidth && y >= edge.top - 24 && y <= edge.bottom + 24 ? (x < edge.left + 32 ? -10 : x > edge.right - 32 ? 10 : 0) : 0;
  if (step) hand.scrollLeft += step;
  const target = dragTarget(cardDrag, x, y);
  // Writes only from here: transforms on fixed elements, so the hand never reflows while you drag.
  ghost.style.transform = `translate3d(${x - offset.x}px, ${y - offset.y}px, 0)${cardDrag.calm ? '' : ' rotate(-4deg) scale(1.06)'}`;
  if (target?.zone !== cardDrag.target?.zone) { cardDrag.target?.zone.classList.remove('drop-target'); target?.zone.classList.add('drop-target'); }
  marker.hidden = !target?.marker;
  if (target?.marker) { marker.style.height = `${target.marker.height}px`; marker.style.transform = `translate3d(${target.marker.x - 2}px, ${target.marker.top}px, 0)`; }
  cardDrag.target = target;
  if (step) cardDrag.frame = requestAnimationFrame(dragFrame);
}
function scheduleDragFrame() { if (cardDrag?.mode === 'drag' && !cardDrag.frame) cardDrag.frame = requestAnimationFrame(dragFrame); }
function startCardDrag() {
  clearTimeout(cardDrag.timer);
  const source = handCard(cardDrag.cardId), panel = document.querySelector('#player-hand-panel');
  if (!source || !panel) { endCardDrag(false); return; }
  const rect = source.getBoundingClientRect(), ghost = source.cloneNode(true), marker = document.createElement('div');
  ghost.removeAttribute('data-card'); ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.tabIndex = -1;
  ghost.classList.remove('drag-armed'); ghost.classList.add('drag-ghost');
  ghost.style.width = `${rect.width}px`; ghost.style.height = `${rect.height}px`;
  marker.className = 'drop-marker'; marker.hidden = true; marker.setAttribute('aria-hidden', 'true');
  Object.assign(cardDrag, { mode: 'drag', ghost, marker, calm: calmMotion(), discard: dragDiscardLegal(cardDrag.cardId), offset: { x: cardDrag.x0 - rect.left, y: cardDrag.y0 - rect.top } });
  document.body.append(ghost, marker);
  source.classList.remove('drag-armed'); source.classList.add('drag-source'); panel.classList.add('dragging');
  // The open pile lights up only when this card may be discarded there now.
  if (cardDrag.discard) app.querySelector('.open-pile')?.classList.add('discard-ready');
  try { document.documentElement.setPointerCapture(cardDrag.pointerId); } catch { /* The pointer may already be gone. */ }
  dragFrame();
}
/** A drop that does nothing: the lifted card glides back to its place (or just disappears with reduced motion). */
function snapBack(ghost, calm, cardId) {
  if (!ghost) return;
  const home = handCard(cardId)?.getBoundingClientRect();
  if (calm || !home) { ghost.remove(); return; }
  ghost.classList.replace('drag-ghost', 'drag-return');
  ghost.style.transform = `translate3d(${home.left}px, ${home.top}px, 0)`;
  ghost.addEventListener('transitionend', () => ghost.remove(), { once: true });
  setTimeout(() => ghost.remove(), 260);
}
function endCardDrag(drop) {
  if (!cardDrag) return;
  const drag = cardDrag; cardDrag = null;
  const { cardId, mode, ghost, marker, pointerId, x, y } = drag;
  clearTimeout(drag.timer); cancelAnimationFrame(drag.frame);
  drag.source?.removeEventListener('touchmove', preventTouchScroll);
  // Measure the drop while the new-group zone is still shown and the lifted card is out of the way.
  const target = mode === 'drag' && drop ? dragTarget(drag, x, y) : null;
  marker?.remove();
  for (const el of document.querySelectorAll('.drop-target, .drag-source, .drag-armed, .discard-ready')) el.classList.remove('drop-target', 'drag-source', 'drag-armed', 'discard-ready');
  document.querySelector('#player-hand-panel')?.classList.remove('dragging');
  try { if (document.documentElement.hasPointerCapture(pointerId)) document.documentElement.releasePointerCapture(pointerId); } catch { /* Already released. */ }
  if (mode === 'pending' || mode === 'scroll' || !state) { ghost?.remove(); if (drag.stale && state) renderRoom(); return; }
  cardDragEndedAt = performance.now();
  // A touch hold released without moving is a tap.
  if (mode === 'armed') {
    if (drop && state.hand.some(c => c.id === cardId)) selected.has(cardId) ? selected.delete(cardId) : selected.add(cardId);
    renderRoom(); if (drop) handCard(cardId)?.focus({ preventScroll: true }); return;
  }
  if (target?.kind === 'discard' && dragDiscardLegal(cardId)) { ghost.remove(); if (drag.stale) renderRoom(); action('discard', { cardId }); return; }
  if (target?.kind === 'show') { ghost.remove(); showFromDrop(cardId); return; }
  const next = target?.kind === 'hand' && state.hand.some(c => c.id === cardId) ? moveCardInHand(groups, looseCardIds(state.hand, groups, looseOrder), cardId, target.drop) : null;
  if (next) {
    ghost.remove(); groups = reconcileGroups(next.groups, state.hand); looseOrder = looseCardIds(state.hand, groups, next.loose);
    saveGroups(); renderRoom(); return;
  }
  if (drag.stale) renderRoom();
  snapBack(ghost, drag.calm, cardId);
}
app.addEventListener('pointerdown', event => {
  // A drag whose pointer never ended (lost touch, app switch) must not linger or drop later.
  if (cardDrag && cardDrag.pointerId !== event.pointerId) endCardDrag(false);
  const source = event.target.closest?.('#player-hand-panel .hand-scroll [data-card]');
  if (!source || source.disabled || cardDrag || !state || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const touch = event.pointerType === 'touch';
  cardDragEndedAt = -Infinity; // a fresh press owns the next click
  cardDrag = { cardId: source.dataset.card, pointerId: event.pointerId, touch, source, mode: 'pending', x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY };
  if (!touch) return;
  // Touch events stay with the card touched first, so it vetoes scrolling itself once the card is held.
  source.addEventListener('touchmove', preventTouchScroll, { passive: false });
  cardDrag.timer = setTimeout(() => { if (cardDrag?.mode === 'pending') { cardDrag.mode = 'armed'; cardDrag.source.classList.add('drag-armed'); } }, TOUCH_HOLD);
});
window.addEventListener('pointermove', event => {
  if (!cardDrag || event.pointerId !== cardDrag.pointerId) return;
  cardDrag.x = event.clientX; cardDrag.y = event.clientY;
  if (Math.hypot(cardDrag.x - cardDrag.x0, cardDrag.y - cardDrag.y0) > DRAG_SLOP) {
    // An early touch move is the browser's scroll; a held touch, a mouse or a pen lifts the card.
    if (cardDrag.mode === 'pending' && cardDrag.touch) { clearTimeout(cardDrag.timer); cardDrag.mode = 'scroll'; }
    else if (['pending', 'armed'].includes(cardDrag.mode)) startCardDrag();
  }
  if (cardDrag?.mode === 'drag') { event.preventDefault(); scheduleDragFrame(); }
});
window.addEventListener('pointerup', event => { if (cardDrag && event.pointerId === cardDrag.pointerId) endCardDrag(true); });
window.addEventListener('pointercancel', event => { if (cardDrag && event.pointerId === cardDrag.pointerId) endCardDrag(false); });
// Leaving the page may swallow the end of the gesture, so abort instead of waiting for it.
document.addEventListener('visibilitychange', () => { if (document.hidden) endCardDrag(false); });
window.addEventListener('blur', () => endCardDrag(false));
window.addEventListener('pagehide', () => endCardDrag(false));
// Turning the phone moves every target, so a drag in progress is cancelled, not dropped.
window.addEventListener('orientationchange', () => endCardDrag(false));
window.addEventListener('resize', () => { if (cardDrag?.mode === 'drag') endCardDrag(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && holdingCard()) { event.preventDefault(); endCardDrag(false); } });
// Once a card is held, the page must not scroll under the finger.
app.addEventListener('touchmove', preventTouchScroll, { passive: false });
app.addEventListener('contextmenu', event => { if (cardDrag && event.target.closest?.('.hand-scroll')) event.preventDefault(); });
// The click that ends a drag or a held tap is not another tap.
app.addEventListener('click', event => {
  if (performance.now() - cardDragEndedAt < 350 && event.target.closest?.('.hand-scroll')) { event.stopImmediatePropagation(); event.preventDefault(); }
}, true);
document.addEventListener('input', event => {
  if (['chat-input', 'dialog-chat-input'].includes(event.target.id)) {
    chatDraft = event.target.value;
    for (const input of document.querySelectorAll('#chat-input, #dialog-chat-input')) if (input !== event.target) input.value = chatDraft;
    syncControls();
  }
});
document.querySelector('#game-dialog').addEventListener('close', () => { openGamePanel = null; panelFromSettings = false; document.querySelector('#game-panel-content').innerHTML = ''; });
document.querySelector('#game-dialog').addEventListener('change', event => {
  const key = event.target.dataset.preference, fullScreenToggle = event.target.id === 'fullscreen-setting';
  if (!fullScreenToggle && !['roomyCards', 'quietMotion', 'sound', 'vibration'].includes(key)) return;
  if (fullScreenToggle) { fullScreenDuringPlay = event.target.checked; if (!fullScreenDuringPlay) exitTableFullscreen(); }
  else { preferences[key] = event.target.checked; applyPreferences(); }
  try {
    if (fullScreenToggle) localStorage.setItem('mr-fullscreen', fullScreenDuringPlay ? 'on' : 'off');
    else localStorage.setItem('mr-preferences', JSON.stringify(preferences));
    preferenceSaveMessage = 'Saved on this browser.';
  } catch {
    preferenceSaveMessage = 'Applied for this visit. Browser storage is unavailable.';
    toast(preferenceSaveMessage);
  }
  const status = document.querySelector('#settings-save-status');
  if (status) status.textContent = preferenceSaveMessage;
});
document.querySelector('#game-dialog').addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  if (target.dataset.action === 'test-sound') { sound.unlock(); sound.play('turn'); return; }
  if (['information', 'lastDeal', 'settings', 'standings'].includes(target.dataset.settingsPanel)) {
    showGamePanel(target.dataset.settingsPanel, target.dataset.settingsPanel !== 'settings'); return;
  }
  // Table tools listed in Settings: close the sheet, then run the same handler as the table chrome.
  if (openGamePanel === 'settings' && ['invite', 'rules', 'tutorial', 'leave', 'account'].includes(target.dataset.action)) {
    document.querySelector('#game-dialog').close(); tableTool(target.dataset.action); return;
  }
  if (target.dataset.handFilter && ['all','H','D','C','S','jokers'].includes(target.dataset.handFilter)) {
    handFilter = target.dataset.handFilter; renderGamePanel(); document.getElementById(`hand-filter-${handFilter}`)?.focus({preventScroll:true}); return;
  }
  if (target.dataset.infoTopic) {
    const heading = document.getElementById(target.dataset.infoTopic); heading?.scrollIntoView({block:'start'}); heading?.focus({preventScroll:true}); return;
  }
  if (target.dataset.dealRound) {
    lastDealRound = Number(target.dataset.dealRound); renderGamePanel(); document.querySelector('#last-deal-round')?.focus(); return;
  }
  if (['declaration', 'bestDeclaration'].includes(target.dataset.panel)) {
    // The dialog sits outside #app, so its in-panel navigation is handled here.
    showGamePanel(target.dataset.panel);
    const heading = document.querySelector('#game-panel-title'); heading.tabIndex = -1; heading.focus(); return;
  }
  if (target.hasAttribute('data-declaration-review')) {
    document.querySelector('#game-dialog').close();
    document.querySelector('#player-hand-panel')?.scrollIntoView({block:'start'}); document.querySelector('#player-hand-title')?.focus({preventScroll:true}); return;
  }
  if (target.dataset.chatMode) {
    const input = document.querySelector('#dialog-chat-input');
    const start = input.selectionStart, end = input.selectionEnd;
    chatComposerMode = target.dataset.chatMode; renderGamePanel();
    document.querySelector('#dialog-chat-input').setSelectionRange(start, end);
    document.querySelector('#chat-emoji-toggle').focus(); return;
  }
  if (target.dataset.chatReply !== undefined || target.dataset.chatEmoji !== undefined) {
    const text = target.dataset.chatReply !== undefined ? chatReplies[Number(target.dataset.chatReply)] : chatEmojis[Number(target.dataset.chatEmoji)]?.[0];
    if (text) insertChatText(text, target.dataset.chatReply !== undefined);
    return;
  }
  if (event.target.closest('[data-panel-action="arrange"]') && !busy && connection === 'connected') { document.querySelector('#game-dialog').close(); action('arrange'); }
});
document.querySelector('#game-dialog').addEventListener('submit', async event => {
  if (event.target.id !== 'dialog-chat-form') return;
  event.preventDefault(); await sendChat('dialog-chat-input');
});
function insertChatText(text, separate = false) {
  const input = document.querySelector('#dialog-chat-input');
  if (!input) return;
  const start = input.selectionStart, end = input.selectionEnd;
  const before = input.value.slice(0, start), after = input.value.slice(end);
  const insertion = `${separate && before && !/\s$/.test(before) ? ' ' : ''}${text}${separate && after && !/^\s/.test(after) ? ' ' : ''}`;
  if (input.value.length - (end - start) + insertion.length > input.maxLength) {
    toast('Messages can contain up to 240 characters.', true); input.focus(); return;
  }
  input.setRangeText(insertion, start, end, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
}
async function sendChat(inputId) {
  if (!chatDraft.trim() || busy || connection !== 'connected') return;
  const text = chatDraft; chatDraft = '';
  const sent = await action('chat', { text });
  if (!sent && !chatDraft) chatDraft = text;
  for (const input of document.querySelectorAll('#chat-input, #dialog-chat-input')) input.value = chatDraft;
  syncControls(); document.getElementById(inputId)?.focus();
}
app.addEventListener('keydown', event => {
  if (!event.target.matches('[data-auth-mode]') || authBusy) return;
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault(); changeAuthMode(event.key === 'Home' ? 'register' : event.key === 'End' ? 'login' : authMode === 'register' ? 'login' : 'register');
});
app.addEventListener('invalid', event => {
  if (event.target.closest('#auth-form') && event.target === event.target.form.querySelector(':invalid')) authError(event.target.validationMessage,event.target.id);
}, true);
app.addEventListener('input', event => {
  if (!event.target.closest('#auth-form')) return;
  event.target.removeAttribute('aria-invalid');
  document.querySelector('#auth-error').textContent = '';
  const match = document.querySelector('#account-password-match');
  if (match) { const confirm = document.querySelector('#account-confirm').value; match.textContent = confirm ? confirm === document.querySelector('#account-password').value ? 'Passwords match.' : 'Passwords do not match yet.' : ''; }
});
app.addEventListener('submit', async event => {
  event.preventDefault();
  if (event.target.id === 'auth-form') {
    if (authBusy) return;
    const data = Object.fromEntries(new FormData(event.target));
    const validation = accountValidation(data, authMode === 'register');
    if (validation) { authError(validation.message,validation.field); return; }
    document.querySelector('#auth-error').textContent = '';
    const submittedMode = authMode;
    delete data.confirmPassword;
    tableEpoch++; authBusy = true; busy = true; syncAuthControls();
    const button = event.target.querySelector('[type="submit"]'); button.disabled = true;
    const text = button.textContent; button.textContent = authMode === 'register' ? 'Creating your profile…' : 'Signing you in…';
    try {
      session = await request(authMode === 'register' ? '/api/register' : '/api/login', data);
      authIdentity.name = ''; authIdentity.username = '';
      for (const input of event.target.querySelectorAll('[name=password], [name=confirmPassword]')) { input.value = ''; input.type = 'password'; }
      setAccount(session.account); lastCode = ''; state = null; selected.clear(); groups = []; looseOrder = [];
      tables = []; tableUi.clear(); chatAttention.clear(); await restoreTables(); setConnection('connected');
      toast(submittedMode === 'register' ? 'Welcome! 10,000 play points are saved to your profile.' : 'Welcome back. Your profile and points are restored.');
    } catch (e) {
      if (document.querySelector('#auth-form') === event.target) {
        authError(e.message);
        for (const toggle of event.target.querySelectorAll('[data-password-toggle]')) {
          const input = document.getElementById(toggle.dataset.passwordToggle); input.type = 'password'; toggle.textContent = 'Show'; toggle.setAttribute('aria-pressed','false'); toggle.setAttribute('aria-label',`Show ${input.id==='account-confirm'?'confirmation password':'password'}`);
        }
        button.textContent = text;
      }
      toast(e.message, true);
    }
    finally { authBusy = false; busy = false; syncControls(); }
    return;
  }
  if (event.target.id === 'chat-form') {
    await sendChat('chat-input');
    return;
  }
  if (event.target.id !== 'entry-form' || busy) return;
  tableEpoch++; busy = true;
  const button = event.target.querySelector('[type="submit"]'); button.disabled = true; button.textContent = 'Setting your seat…';
  const data = Object.fromEntries(new FormData(event.target));
  if (mode === 'join') enterTableFullscreen();
  else fullscreenOffered = false;
  try {
    const result = await request(mode === 'create' ? '/api/create' : '/api/join', data);
    localStorage.setItem('mr-name', data.name); history.replaceState({}, '', `/?room=${result.code}`); accept(result); setConnection('connected');
  } catch (e) { if (!state) exitTableFullscreen(); toast(e.message, true); button.disabled = false; button.textContent = mode === 'create' ? 'Create your table ↗' : 'Take your seat ↗'; }
  finally { busy = false; syncControls(); }
});
let tableEntryMode = 'create';
function setTableEntryMode(mode) {
  tableEntryMode = mode;
  document.querySelector('#table-setup-summary').hidden = mode !== 'create';
  document.querySelector('#table-setup-access').textContent = setupSummary(!!document.querySelector('#new-table-password').value);
  document.querySelector('#table-entry-error').textContent = '';
  document.querySelector('#new-table-code').removeAttribute('aria-invalid');
  document.querySelector('#new-table-code-row').hidden = mode !== 'join';
  document.querySelector('#new-table-code').required = mode === 'join';
  document.querySelector('#new-table-access-row').hidden = mode !== 'create';
  document.querySelector('#new-table-mode-row').hidden = mode !== 'create';
  document.querySelector('#table-entry-submit').textContent = mode === 'create' ? 'Create table' : 'Join table';
  document.querySelector('#tables-dialog-title').textContent = mode === 'create' ? 'Create table' : 'Join table';
  document.querySelector('#table-password-need').textContent = mode === 'create' ? '(optional)' : '(if required)';
  document.querySelector('#tables-dialog').dataset.mode = mode;
  for (const button of document.querySelectorAll('[data-table-mode]')) button.setAttribute('aria-pressed', String(button.dataset.tableMode === mode));
}
document.addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button || button.disabled) return;
  if (button.dataset.homeFilter && !busy) {
    if (!['all','your-turn','lobby','finished'].includes(button.dataset.homeFilter)) return;
    homeFilter = button.dataset.homeFilter; refreshHomeTables(); syncControls(); document.querySelector(`[data-home-filter="${homeFilter}"]`)?.focus(); return;
  }
  if (button.hasAttribute('data-review-round')) { showGamePanel('standings'); return; }
  if (button.dataset.attentionTable) { switchTable(button.dataset.attentionTable); return; }
  if (button.hasAttribute('data-chat-latest')) {
    const messages = document.querySelector(openGamePanel === 'chat' ? '#dialog-messages' : '#messages');
    if (messages) { messages.scrollTop = messages.scrollHeight; messages.focus({preventScroll:true}); markChatRead(); syncChatIndicators(); }
    return;
  }
  if (button.dataset.accountView) { showAccountPage(button.dataset.accountView); return; }
  if (button.hasAttribute('data-account-back')) {
    if (!busy) { document.querySelector('#account-pages-dialog').close(); if (accountPageOrigin === 'profile') loadProfile(); }
    return;
  }
  if (button.hasAttribute('data-feedback-new')) { if (!busy) { feedbackDraft = { category: 'idea', message: '', id: null }; showAccountPage('feedback'); } return; }
  if (button.hasAttribute('data-feedback-last')) { loadFeedbackReceipt(); return; }
  if (button.hasAttribute('data-account-home')) { if (!busy) { document.querySelector('#account-pages-dialog').close(); if (account) showHome('points'); } return; }
  if (button.dataset.switchTable) { switchTable(button.dataset.switchTable); return; }
  if ((button.hasAttribute('data-home') || button.hasAttribute('data-results-home')) && !busy) { showHome('joined'); return; }
  if (button.dataset.homeTab && !busy) { showHome(button.dataset.homeTab); document.querySelector(`[data-home-tab="${homeTab}"]`).focus(); return; }
  if (button.hasAttribute('data-home-profile')) { openProfile('account'); return; }
  if (button.hasAttribute('data-claim-bonus')) { claimBonus(button); return; }
  if (button.dataset.inviteJoin) { joinFromInvite(button.dataset.inviteJoin, button.dataset.inviteCode); return; }
  if (button.dataset.inviteDismiss) { dismissInvite(button.dataset.inviteDismiss); return; }
  if (button.hasAttribute('data-learn')) { openLearn(); return; }
  if (button.hasAttribute('data-home-menu')) { openMenu(); return; }
  // The site header (and its How to play button) is hidden on home; the "i" opens Learn Rummy, which links the rules.
  if (button.hasAttribute('data-home-rules')) { openLearn(); return; }
  if (button.dataset.homeEntry) { openTableEntry(button.dataset.homeEntry); return; }
  if (button.hasAttribute('data-add-table')) openTableEntry('create');
  if (button.dataset.tableMode) setTableEntryMode(button.dataset.tableMode);
  if (button.dataset.gameMode) { createChoice = modeFromKey(button.dataset.gameMode, createChoice); renderCreateMode(button.dataset.gameMode); }
  if (button.dataset.gameDeals) { createChoice = normalizeMode('deals', button.dataset.gameDeals); renderCreateMode(button.dataset.gameDeals); }
});
function updateInvitePreview() {
  const code = inviteCode(document.querySelector('#new-table-code').value,location.origin);
  document.querySelector('#invite-preview').textContent = code ? `Invite ready: ${code}. Enter the room password if your friend set one.` : 'Ask the host for the invite code or link and the room password, if required.';
}
document.querySelector('#new-table-code').addEventListener('input', event => {
  event.target.removeAttribute('aria-invalid'); document.querySelector('#table-entry-error').textContent = ''; updateInvitePreview();
});
document.querySelector('#tables-dialog').addEventListener('close', () => {
  document.querySelector('#new-table-password').value = ''; document.querySelector('#new-table-password').type = 'password'; document.querySelector('#new-table-access').value = '';
  document.querySelector('#table-password-toggle').textContent = 'Show password'; document.querySelector('#table-password-toggle').setAttribute('aria-pressed','false');
});
document.querySelector('#table-entry-form').addEventListener('submit', async event => {
  event.preventDefault(); if (busy || connection !== 'connected') return;
  const data = { ...Object.fromEntries(new FormData(event.target)), name: account?.name };
  if (tableEntryMode === 'join') {
    const code = inviteCode(data.code,location.origin);
    if (!code) {
      document.querySelector('#table-entry-error').textContent = 'Enter a 12-character invite code or a full invite link from this site.';
      document.querySelector('#new-table-code').setAttribute('aria-invalid','true'); document.querySelector('#new-table-code').focus(); return;
    }
    data.code = code; document.querySelector('#new-table-code').value = code;
  } else { delete data.code; data.mode = createChoice.mode; data.target = createChoice.target; }
  if (tableEntryMode === 'join') { delete data.accessKey; enterTableFullscreen(); }
  else fullscreenOffered = false;
  stashTableUi(); tableEpoch++; busy = true; syncControls();
  document.querySelector('#table-entry-error').textContent = '';
  try {
    const room = await request(tableEntryMode === 'create' ? '/api/create' : '/api/join', data);
    document.querySelector('#tables-dialog').close();
    accept(room); history.replaceState({}, '', `/?room=${room.code}`);
  } catch (e) {
    if (!e.status || e.status >= 500) setConnection('reconnecting');
    if (!state) exitTableFullscreen();
    document.querySelector('#table-entry-error').textContent = e.message;
    document.querySelector('#table-entry-error').focus();
    toast(e.message, true);
  } finally { busy = false; syncControls(); }
});
document.querySelector('#game-dialog').addEventListener('change', event => {
  if (event.target.id !== 'last-deal-round') return;
  lastDealRound = Number(event.target.value); renderGamePanel(); document.querySelector('#last-deal-round')?.focus();
});
document.querySelector('#tutorial-dialog').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.tutorialTopic !== undefined) {
    const index = Number(button.dataset.tutorialTopic); if (!Number.isInteger(index) || !tutorialSteps[index]) return;
    tutorialIndex = index; renderTutorial(); document.querySelector('#tutorial-title').focus();
  }
  if (button.dataset.tutorialAnswer !== undefined) {
    const answer = Number(button.dataset.tutorialAnswer); if (![0,1].includes(answer)) return;
    tutorialAnswers.set(tutorialIndex,answer);
    document.querySelector('#tutorial-practice').innerHTML = tutorialPracticeMarkup(tutorialIndex, answer, esc);
    document.querySelector(`[data-tutorial-answer="${answer}"]`)?.focus({preventScroll:true});
  }
});
document.querySelector('#tutorial-button').addEventListener('click', () => showTutorial());
document.querySelector('#tutorial-back').addEventListener('click', () => { tutorialIndex = Math.max(0, tutorialIndex - 1); renderTutorial(); document.querySelector('#tutorial-title').focus(); });
document.querySelector('#tutorial-next').addEventListener('click', () => {
  if (tutorialIndex < tutorialSteps.length - 1) { tutorialIndex++; renderTutorial(); document.querySelector('#tutorial-title').focus(); }
  else {
    try { localStorage.setItem('mr-tutorial-complete', 'true'); } catch { /* Completion is optional. */ }
    document.querySelector('#tutorial-dialog').close(); toast('Tutorial complete. You can revisit it from How to play.');
  }
});
document.querySelector('.brand').addEventListener('click', event => {
  if (!account) return;
  event.preventDefault(); if (!busy) showHome('points');
});
document.querySelector('#rules-button').addEventListener('click', () => document.querySelector('#rules-dialog').showModal());
document.querySelector('#mobile-button').addEventListener('click', () => document.querySelector('#mobile-dialog').showModal());
document.querySelector('#profile-button').addEventListener('click', () => { if (account) openProfile('account'); else landing(); });
document.querySelector('#profile-dialog').addEventListener('click', async event => {
  const target = event.target.closest('button'); if (!target || target.disabled) return;
  if (profileBusy) return;
  if (target.hasAttribute('data-profile-retry')) return loadProfile(profileOffset, profileFilter);
  if (target.dataset.historyFilter) return loadProfile(0, target.dataset.historyFilter);
  if (target.dataset.profileView) {
    const next = target.dataset.profileView === 'history' ? 'history' : 'account';
    await loadProfile(next === 'history' ? 0 : profileOffset, profileFilter, next);
    document.querySelector(next === 'history' ? '#profile-dialog [data-profile-view="account"]' : '#profile-content [data-profile-view="history"]')?.focus();
    return;
  }
  if (target.hasAttribute('data-avatar-sheet')) return openAvatarSheet();
  if (target.hasAttribute('data-open-rounds')) return openRounds();
  if (target.dataset.openRound) return openRounds(0, target.dataset.openRound);
  if (target.dataset.history !== undefined) return loadProfile(Number(target.dataset.history));
  if (target.id === 'sign-out') signOut(target);
});
/** Shared by the profile's Sign out button and the side menu's Sign out row. */
async function signOut(target) {
    if (busy || authBusy) return;
    tableEpoch++; busy = true; target.disabled = true;
    try {
      await voice?.leave(); // Hangs up at once locally; its leave request goes out while the session is still signed in.
      session = await request('/api/logout', { logout: true });
      for (const id of ['profile-dialog', 'menu-dialog']) document.getElementById(id).close();
      state = null; lastCode = ''; selected.clear(); groups = []; looseOrder = []; chatDraft = ''; tables = []; tableUi.clear(); chatAttention.clear();
      authIdentity.name = ''; authIdentity.username = '';
      feedbackDraft = { category: 'idea', message: '', id: null }; accountPageEpoch++;
      history.replaceState({}, '', '/'); exitTableFullscreen(); setAccount(null); authMode = 'login'; landing(); toast('Signed out. Your points are saved.');
    } catch (e) { toast(e.message, true); target.disabled = false; }
    finally { busy = false; }
}
document.querySelector('#profile-dialog').addEventListener('close', () => {
  profileEpoch++; profileBusy = false; profileData = null; profileRefreshKey = ''; profileView = 'account';
  document.querySelector('#avatar-dialog').close();
});
document.querySelector('#avatar-dialog').addEventListener('change', event => {
  if (event.target.name !== 'avatar') return;
  const source = avatarSource(Number(event.target.value)); if (source) document.querySelector('.avatar-preview').src = source;
});
document.querySelector('#avatar-dialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
document.querySelector('#avatar-dialog').addEventListener('submit', async event => {
  if (event.target.id !== 'avatar-form') return;
  event.preventDefault(); if (profileBusy || busy || !account || connection !== 'connected') return;
  const avatar = Number(new FormData(event.target).get('avatar'));
  if (!avatarSource(avatar)) return;
  const epoch = profileEpoch, accountId = account.id;
  tableEpoch++; busy = true; profileBusy = true; syncControls(); syncProfileControls();
  const status = document.querySelector('#avatar-status'); status.textContent = 'Saving your avatar…';
  try {
    const result = await request('/api/profile', { avatar });
    if (!account || account.id !== accountId) return;
    setAccount(result);
    if (state) {
      const me = state.players.find(p => p.id === state.me); if (me) me.avatar = result.avatar;
      updatePresence();
    }
    if (epoch === profileEpoch && document.querySelector('#profile-dialog').open) {
      if (profileData) profileData.avatar = result.avatar;
      const portrait = document.querySelector('.profile-portrait'); if (portrait) portrait.src = avatarSource(result.avatar);
      status.textContent = 'Avatar saved to your account.';
      document.querySelector('#avatar-dialog').close();
      document.querySelector('[data-avatar-sheet]')?.focus();
      toast('Avatar updated successfully', false, true);
    }
  } catch (e) {
    if (!e.status || e.status >= 500) setConnection('reconnecting');
    if (epoch === profileEpoch) status.textContent = `Could not confirm the save. ${e.message}`;
    toast(e.message, true);
  } finally {
    busy = false;
    if (epoch === profileEpoch) { profileBusy = false; syncProfileControls(); }
    syncControls();
  }
});
/** Learn Rummy page: three cards that open tutorial steps over it, plus the house rules. */
function openLearn() {
  const dialog = document.querySelector('#learn-dialog'); if (dialog.open) return;
  const content = document.querySelector('#learn-content'); if (!content.firstChild) content.innerHTML = learnMarkup();
  dialog.showModal();
}
document.querySelector('#learn-dialog').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.learnStep !== undefined) showTutorial(Number(button.dataset.learnStep));
  else if (button.hasAttribute('data-learn-rules')) document.querySelector('#rules-dialog').showModal();
});
function openMenu() {
  const dialog = document.querySelector('#menu-dialog');
  if (!account || dialog.open) return;
  document.querySelector('#menu-content').innerHTML = menuMarkup(account, esc);
  dialog.showModal();
  document.querySelector('[data-home-menu]')?.setAttribute('aria-expanded', 'true');
}
const menuDialog = document.querySelector('#menu-dialog');
menuDialog.addEventListener('close', () => { document.querySelector('[data-home-menu]')?.setAttribute('aria-expanded', 'false'); });
// The drawer fills the dialog box, so a click whose target is the dialog itself landed on the backdrop.
menuDialog.addEventListener('click', event => { if (event.target === menuDialog) menuDialog.close(); });
menuDialog.addEventListener('click', event => {
  const row = event.target.closest('[data-menu]'); if (!row || row.disabled) return;
  const item = row.dataset.menu;
  if (item === 'sign-out') { signOut(row); return; }
  menuDialog.close();
  if (item === 'account') openProfile('account');
  else if (item === 'history') openProfile('history');
  else if (item === 'leaderboard') openLeaderboard('week');
  else if (item === 'friends') openFriends();
  else if (item === 'rounds') openRounds();
  else if (item === 'learn') openLearn();
  else if (item === 'rules') document.querySelector('#rules-dialog').showModal();
  else if (item === 'feedback') showAccountPage('feedback');
  else if (item === 'phone') document.querySelector('#mobile-dialog').showModal();
});
/*
 * Friends (docs/FRIENDS.md). The Friends page and the table Invite dialog read GET /api/friends;
 * every poll's account summary carries waiting requests and live table invites (account.social).
 */
let friendsView = { status: 'loading', data: null, error: '' }, friendsEpoch = 0, friendsBusy = false, socialKey = '';
// The friend whose Remove was tapped once; kept across re-renders so a poll never resets the confirmation.
let friendRemovePending = '';
let inviteFriendsView = { status: 'loading', data: null, error: '' }, invitedFriends = new Set();
function markRemovePending(button) {
  button.textContent = 'Tap to confirm'; button.classList.add('confirming');
  button.setAttribute('aria-label', `Confirm removing ${button.dataset.friendName}. You can add each other again later.`);
}
function renderFriends(focusSelector = '') {
  const content = document.querySelector('#friends-content'); if (!content) return;
  const draft = document.querySelector('#friend-username')?.value || '', status = document.querySelector('#friend-add-status')?.textContent || '';
  const focused = document.activeElement, keepInput = focused?.id === 'friend-username';
  content.innerHTML = friendsPageMarkup(friendsView, account, esc, { tableCode: state?.code || '' });
  const input = document.querySelector('#friend-username'); input.value = draft;
  document.querySelector('#friend-add-status').textContent = status;
  for (const control of content.querySelectorAll('button, input')) control.disabled = friendsBusy;
  const pending = friendRemovePending && content.querySelector(`[data-friend-remove="${CSS.escape(friendRemovePending)}"]`);
  if (pending) markRemovePending(pending); else friendRemovePending = '';
  if (keepInput) input.focus(); else if (focusSelector) (content.querySelector(focusSelector) || document.querySelector('#friends-title'))?.focus();
}
async function loadFriends(focusSelector = '') {
  if (!account) return;
  const epoch = ++friendsEpoch;
  try {
    const data = await request('/api/friends');
    if (epoch === friendsEpoch) { friendsView = { status: 'ready', data, error: '' }; renderFriends(focusSelector); }
  } catch (e) { if (epoch === friendsEpoch && friendsView.status !== 'ready') { friendsView = { status: 'error', data: null, error: e.message }; renderFriends(); } }
}
function openFriends() {
  if (!account) return;
  const dialog = document.querySelector('#friends-dialog');
  friendsView = { status: 'loading', data: null, error: '' }; renderFriends();
  if (!dialog.open) { dialog.showModal(); document.querySelector('#friends-title').focus(); }
  loadFriends();
}
/** One friends change; the reply is the fresh page. Returns the reply, or null after an error toast. */
async function friendsChange(body, focusSelector = '') {
  if (friendsBusy || !account) return null;
  friendsBusy = true; ++friendsEpoch; renderFriends();
  try {
    const data = await request('/api/friends', body);
    friendsView = { status: 'ready', data, error: '' };
    if (inviteFriendsView.status === 'ready') inviteFriendsView = { status: 'ready', data, error: '' };
    return data;
  } catch (e) { toast(e.message, true); return null; }
  finally { friendsBusy = false; renderFriends(focusSelector); renderInviteFriends(); }
}
/** Join a friend's table from their invite: no password needed, the invite is used up. */
async function joinFromInvite(inviteId, code) {
  if (busy || !account) return;
  busy = true; syncControls(); stashTableUi(); tableEpoch++; enterTableFullscreen();
  try {
    const room = await request('/api/join', { code, invite: inviteId });
    for (const id of ['friends-dialog', 'menu-dialog']) document.getElementById(id).close();
    accept(room); history.replaceState({}, '', `/?room=${room.code}`);
  } catch (e) {
    if (!state) exitTableFullscreen();
    toast(e.message, true);
    if (document.querySelector('#friends-dialog').open) loadFriends();
  } finally { busy = false; syncControls(); }
}
async function dismissInvite(inviteId) {
  if (!account) return;
  if (account.social) account.social = { ...account.social, invites: (account.social.invites || []).filter(invite => invite.id !== inviteId) };
  syncSocial();
  if (document.querySelector('#friends-dialog').open) await friendsChange({ op: 'dismiss', invite: inviteId });
  else try { await request('/api/friends', { op: 'dismiss', invite: inviteId }); } catch { /* The next poll restores it if the server kept it. */ }
}
/** Home invite banner, from every poll; the Friends page reloads when requests or invites change. */
function syncSocial() {
  if (!account) return;
  const root = document.querySelector('#home-invites');
  if (root) {
    const markup = homeInvitesMarkup(account.social, esc);
    if (root.dataset.markup !== markup) { const hadFocus = root.contains(document.activeElement); root.innerHTML = markup; root.dataset.markup = markup; if (hadFocus) document.querySelector('.home-heading h1')?.focus(); }
  }
  const key = JSON.stringify([account.social?.requests || 0, (account.social?.invites || []).map(invite => invite.id)]);
  if (key !== socialKey) {
    const changed = socialKey !== ''; socialKey = key;
    if (changed && document.querySelector('#friends-dialog').open && !friendsBusy) loadFriends();
  }
}
function renderInviteFriends() {
  const list = document.querySelector('#invite-friends-list'); if (!list) return;
  list.innerHTML = inviteFriendsMarkup(inviteFriendsView, esc, invitedFriends);
}
async function loadInviteFriends() {
  const epoch = inviteEpoch;
  inviteFriendsView = { status: 'loading', data: null, error: '' }; invitedFriends = new Set(); renderInviteFriends();
  try { const data = await request('/api/friends'); if (epoch === inviteEpoch) inviteFriendsView = { status: 'ready', data, error: '' }; }
  catch (e) { if (epoch === inviteEpoch) inviteFriendsView = { status: 'error', data: null, error: e.message }; }
  if (epoch === inviteEpoch) renderInviteFriends();
}
document.querySelector('#friends-dialog').addEventListener('submit', async event => {
  if (event.target.id !== 'friend-add-form') return;
  event.preventDefault();
  const input = document.querySelector('#friend-username'), username = input.value.trim().replace(/^@/, '');
  if (!/^[a-z0-9_]{3,24}$/i.test(username)) { document.querySelector('#friend-add-status').textContent = 'Enter a username: 3–24 letters, numbers or underscores.'; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  input.removeAttribute('aria-invalid');
  const done = await friendsChange({ op: 'request', username });
  if (done) {
    document.querySelector('#friend-username').value = '';
    document.querySelector('#friend-add-status').textContent = `Request sent to @${username}. They’ll appear here when they accept.`;
    document.querySelector('#friend-username').focus();
  }
});
document.querySelector('#friends-dialog').addEventListener('click', async event => {
  const button = event.target.closest('button'); if (!button || button.disabled) return;
  const d = button.dataset;
  if (d.friendsRetry !== undefined) { friendsView = { status: 'loading', data: null, error: '' }; renderFriends(); loadFriends(); }
  else if (d.friendAccept) { if (await friendsChange({ op: 'accept', username: d.friendAccept }, `[data-friend="${CSS.escape(d.friendAccept)}"] button`)) toast('You’re now friends.', false, true); }
  else if (d.friendDecline) await friendsChange({ op: 'decline', username: d.friendDecline }, '#friend-username');
  else if (d.friendRemove && friendRemovePending !== d.friendRemove) {
    // Two taps: the first asks, so a slip never unfriends anyone.
    friendRemovePending = d.friendRemove; renderFriends(`[data-friend-remove="${CSS.escape(d.friendRemove)}"]`);
  }
  else if (d.friendRemove) { friendRemovePending = ''; await friendsChange({ op: 'remove', username: d.friendRemove }, '#friend-username'); }
  else if (d.friendInvite && state) { if (await friendsChange({ op: 'invite', username: d.friendInvite, code: state.code })) toast('Invite sent. It lasts 15 minutes.', false, true); }
  else if (d.inviteJoin) joinFromInvite(d.inviteJoin, d.inviteCode);
  else if (d.inviteDismiss) dismissInvite(d.inviteDismiss);
});
document.querySelector('#friends-dialog').addEventListener('close', () => { friendsEpoch++; friendsBusy = false; friendRemovePending = ''; document.querySelector('[data-home-menu]')?.focus(); });
document.querySelector('#invite-dialog').addEventListener('click', async event => {
  const button = event.target.closest('[data-friend-invite]'); if (!button || button.disabled || !state) return;
  const username = button.dataset.friendInvite, epoch = inviteEpoch;
  button.disabled = true;
  try {
    await request('/api/friends', { op: 'invite', username, code: state.code });
    if (epoch !== inviteEpoch) return;
    invitedFriends.add(username); renderInviteFriends();
    document.querySelector('#invite-status').textContent = 'Invite sent. Your friend sees it on their home screen for 15 minutes.';
  } catch (e) { if (epoch === inviteEpoch) { button.disabled = false; document.querySelector('#invite-status').textContent = e.message; } }
});
/** Leaderboard page: one request per open or tab change; stale replies are ignored. */
let leaderboardView = { period: 'week', status: 'loading', data: null, error: '' }, leaderboardEpoch = 0;
function renderLeaderboard() {
  const content = document.querySelector('#leaderboard-content');
  const focused = document.activeElement?.dataset.leaderboardPeriod;
  content.innerHTML = leaderboardMarkup(leaderboardView, esc, number);
  if (focused) content.querySelector(`[data-leaderboard-period="${focused}"]`)?.focus();
}
async function openLeaderboard(period = leaderboardView.period) {
  if (!account) return;
  const dialog = document.querySelector('#leaderboard-dialog'), epoch = ++leaderboardEpoch;
  leaderboardView = { period, status: 'loading', data: null, error: '' }; renderLeaderboard();
  if (!dialog.open) { dialog.showModal(); document.querySelector('#leaderboard-title').focus(); }
  try {
    const data = await request(`/api/leaderboard?period=${encodeURIComponent(period)}`);
    if (epoch === leaderboardEpoch) { leaderboardView = { period, status: 'ready', data, error: '' }; renderLeaderboard(); }
  } catch (e) {
    if (epoch === leaderboardEpoch) { leaderboardView = { period, status: 'error', data: null, error: e.message }; renderLeaderboard(); }
  }
}
document.querySelector('#leaderboard-dialog').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.leaderboardPeriod && button.dataset.leaderboardPeriod !== leaderboardView.period) openLeaderboard(button.dataset.leaderboardPeriod);
  else if (button.hasAttribute('data-leaderboard-retry')) openLeaderboard(leaderboardView.period);
});
document.querySelector('#leaderboard-dialog').addEventListener('close', () => { leaderboardEpoch++; document.querySelector('[data-home-menu]')?.focus(); });
/**
 * My rounds page: a list of saved rounds, and one round's hands. One request per
 * page or round; replies to an older request are ignored.
 */
let roundsView = { page: 'list', status: 'loading', list: null, detail: null, error: '', offset: 0, id: '' }, roundsEpoch = 0;
function renderRounds() {
  const content = document.querySelector('#rounds-content');
  const focused = document.activeElement, focusPage = content.contains(focused) ? focused.dataset.roundsPage : undefined;
  content.innerHTML = roundHistoryMarkup(roundsView, esc, number);
  if (roundsView.status !== 'ready') return;
  if (roundsView.page === 'detail') content.querySelector('#round-detail-title')?.focus();
  else if (focusPage !== undefined) (content.querySelector(`[data-rounds-page="${CSS.escape(focusPage)}"]:not([disabled])`) || document.querySelector('#rounds-title')).focus();
  else if (roundsView.id) content.querySelector(`[data-round-id="${CSS.escape(roundsView.id)}"]`)?.focus();
}
/** Opens the list at offset, or one round when id is given. */
async function openRounds(offset = roundsView.offset, id = '') {
  if (!account) return;
  const dialog = document.querySelector('#rounds-dialog'), epoch = ++roundsEpoch;
  const page = id ? 'detail' : 'list';
  roundsView = { ...roundsView, page, status: 'loading', error: '', offset: page === 'list' ? offset : roundsView.offset, id: id || roundsView.id, detail: page === 'list' ? null : roundsView.detail };
  renderRounds();
  if (!dialog.open) { dialog.showModal(); document.querySelector('#rounds-title').focus(); }
  try {
    const data = await request(id ? `/api/rounds?id=${encodeURIComponent(id)}` : `/api/rounds?offset=${offset}`);
    if (epoch !== roundsEpoch) return;
    roundsView = id ? { ...roundsView, status: 'ready', detail: data } : { ...roundsView, status: 'ready', list: data, offset };
  } catch (e) {
    if (epoch !== roundsEpoch) return;
    roundsView = { ...roundsView, status: 'error', error: e.message };
  }
  renderRounds();
}
document.querySelector('#rounds-dialog').addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button || button.disabled) return;
  if (button.dataset.roundId) openRounds(roundsView.offset, button.dataset.roundId);
  else if (button.dataset.roundsPage !== undefined) openRounds(Number(button.dataset.roundsPage) || 0);
  else if (button.hasAttribute('data-rounds-back')) openRounds(roundsView.offset);
  else if (button.hasAttribute('data-rounds-retry')) openRounds(roundsView.offset, roundsView.page === 'detail' ? roundsView.id : '');
});
document.querySelector('#rounds-dialog').addEventListener('close', () => {
  roundsEpoch++;
  roundsView = { page: 'list', status: 'loading', list: null, detail: null, error: '', offset: 0, id: '' };
  if (!document.querySelector('#profile-dialog').open) document.querySelector('[data-home-menu]')?.focus();
});
function lastFeedbackId() {
  try { return sessionStorage.getItem(feedbackKey()) || ''; } catch { return ''; }
}
function showAccountPage(view, receipt = null) {
  if (!account || busy || profileBusy || !['username', 'feedback', 'feedback-receipt'].includes(view)) return;
  accountPageEpoch++; accountPage = view;
  const dialog = document.querySelector('#account-pages-dialog'), profile = document.querySelector('#profile-dialog');
  // Back returns to My Account only when the page was opened from it; the menu and home open pages directly.
  if (!dialog.open) accountPageOrigin = profile.open ? 'profile' : 'direct';
  // Change Username is a sheet over My Account; the Suggestion Box replaces it as a page.
  if (view !== 'username') profile.close();
  dialog.dataset.view = view;
  dialog.querySelector('.account-page-back').setAttribute('aria-label', accountPageOrigin === 'profile' ? 'Back to profile' : 'Back');
  document.querySelector('#account-page-title').textContent = { username: 'Change Username', feedback: 'Suggestion Box', 'feedback-receipt': 'Suggestion Box' }[view];
  document.querySelector('#account-page-content').innerHTML = accountPageMarkup(view, { username: account.username, draft: feedbackDraft, lastId: lastFeedbackId(), receipt }, esc);
  if (!dialog.open) dialog.showModal();
  syncAccountPageControls(); document.querySelector('#account-page-title').focus();
}
function syncAccountPageControls() {
  const dialog = document.querySelector('#account-pages-dialog');
  if (!dialog.open) return;
  dialog.setAttribute('aria-busy', String(busy));
  for (const control of dialog.querySelectorAll('button,input,textarea,select')) {
    if (control.hasAttribute('data-close')) continue;
    control.disabled = busy || (control.matches('button[type="submit"], [data-feedback-last]') && connection !== 'connected');
  }
}
async function loadFeedbackReceipt() {
  const id = lastFeedbackId(); if (!id || busy || !account || connection !== 'connected') return;
  const epoch = accountPageEpoch; busy = true; syncControls();
  try {
    const receipt = await request(`/api/feedback?id=${encodeURIComponent(id)}`);
    busy = false;
    if (epoch === accountPageEpoch && document.querySelector('#account-pages-dialog').open) showAccountPage('feedback-receipt', receipt);
  } catch (e) {
    if (epoch === accountPageEpoch) document.querySelector('#account-page-status').textContent = e.message;
  } finally { busy = false; syncControls(); }
}
document.querySelector('#account-pages-dialog').addEventListener('close', () => {
  accountPageEpoch++; accountPage = null;
  const password = document.querySelector('#rename-password'); if (password) password.value = '';
  const edit = document.querySelector('#profile-dialog[open] [data-account-view="username"]');
  if (edit) edit.focus(); else document.querySelector('#profile-button')?.focus();
});
document.querySelector('#account-pages-dialog').addEventListener('input', event => {
  if (!['feedback-message', 'feedback-category'].includes(event.target.id)) return;
  feedbackDraft.message = document.querySelector('#feedback-message').value;
  feedbackDraft.category = document.querySelector('#feedback-category').value;
  feedbackDraft.id = null;
  document.querySelector('#feedback-count').textContent = `${feedbackDraft.message.length}/1000`;
});
document.querySelector('#account-pages-dialog').addEventListener('submit', async event => {
  if (!['username-form','feedback-form'].includes(event.target.id)) return;
  event.preventDefault(); if (busy || !account || connection !== 'connected') return;
  const rename = event.target.id === 'username-form', epoch = accountPageEpoch, accountId = account.id;
  const input = Object.fromEntries(new FormData(event.target));
  if (!rename) {
    feedbackDraft.id ||= [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
    input.id = feedbackDraft.id;
  }
  const status = document.querySelector('#account-page-status');
  tableEpoch++; busy = true; syncControls(); status.textContent = rename ? 'Saving username…' : 'Saving suggestion…';
  try {
    const result = await request(rename ? '/api/username' : '/api/feedback', input);
    if (!account || account.id !== accountId) return;
    if (rename) {
      setAccount(result); if (profileData) profileData.username = result.username;
      const handle = document.querySelector('#profile-dialog .profile-handle'); if (handle) handle.textContent = `@${result.username}`;
      if (epoch === accountPageEpoch) {
        document.querySelector('#new-username').value = result.username;
        status.textContent = `Username saved. Sign in as ${result.username} next time.`;
        toast('Username updated successfully', false, true);
      }
    } else {
      try { sessionStorage.setItem(feedbackKey(), result.id); } catch { /* Receipt remains visible without storage. */ }
      feedbackDraft = { category: 'idea', message: '', id: null };
      busy = false;
      if (epoch === accountPageEpoch && document.querySelector('#account-pages-dialog').open) showAccountPage('feedback-receipt', result);
    }
  } catch (e) {
    if (!e.status || e.status >= 500) setConnection('reconnecting');
    if (epoch === accountPageEpoch) status.textContent = rename ? e.message : `Could not confirm the save. ${e.message} Retry the unchanged message to recover its receipt.`;
  } finally {
    const password = event.target.querySelector('[name="currentPassword"]'); if (password) password.value = '';
    busy = false; syncControls();
  }
});
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
    if (!controls.length) { event.preventDefault(); return; }
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) { event.preventDefault(); first.focus(); }
  });
  const title = dialog.querySelector('h2');
  if (title) { title.id ||= `${dialog.id}-title`; dialog.setAttribute('aria-labelledby', title.id); }
  let opener;
  dialog.addEventListener('close', () => {
    if (document.querySelector('dialog[open]')) return;
    if (opener?.isConnected) opener.focus();
    else if (state) document.querySelector('[data-panel="' + (opener?.dataset.panel || 'hand') + '"]')?.focus();
  });
  dialog.addEventListener('beforetoggle', event => { if (event.newState === 'open') opener = document.activeElement; });
});
document.addEventListener('click', event => { const button = event.target.closest('[data-close]'); if (button) document.getElementById(button.dataset.close).close(); });
document.querySelector('#confirm-yes').addEventListener('click', () => {
  if (busy || connection !== 'connected' || confirmationProblem(confirmIntent,state)) { syncFlowControls(); return; }
  const next = confirmAction; confirmAction = null; confirmIntent = null;
  document.querySelector('#confirm-dialog').close(); next?.();
});
document.querySelector('#confirm-dialog').addEventListener('close', () => { confirmAction = null; confirmIntent = null; });
document.querySelector('#invite-dialog').addEventListener('close', () => { inviteEpoch++; });
document.querySelector('#invite-dialog').addEventListener('click', async event => {
  const button = event.target.closest('#copy-invite, #copy-invite-code'); if (!button || button.disabled) return;
  const epoch = inviteEpoch;
  const codeOnly = button.id === 'copy-invite-code', input = document.querySelector(codeOnly ? '#invite-code-value' : '#invite-url');
  const text = input.value;
  for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = true;
  try {
    await navigator.clipboard.writeText(text);
    if (epoch === inviteEpoch) document.querySelector('#invite-status').textContent = codeOnly ? 'Room code copied. Share it with the room password separately, if required.' : 'Invite link copied. You can now paste it into a private message.';
  } catch {
    if (epoch === inviteEpoch) {
      input.focus(); input.select();
      document.querySelector('#invite-status').textContent = 'Automatic copy is unavailable. The text is selected; use your device’s Copy command.';
    }
  } finally {
    if (epoch === inviteEpoch) for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = false;
  }
});
document.querySelector('#new-table-password').addEventListener('input', () => { document.querySelector('#table-setup-access').textContent = setupSummary(!!document.querySelector('#new-table-password').value); });
document.querySelector('#table-password-toggle').addEventListener('click', event => {
  const input = document.querySelector('#new-table-password'), show = input.type === 'password'; input.type = show ? 'text' : 'password';
  event.currentTarget.textContent = show ? 'Hide password' : 'Show password'; event.currentTarget.setAttribute('aria-pressed',String(show));
});
async function boot() {
  app.setAttribute('aria-busy', 'true');
  try {
    session = await request('/api/session');
    voice ||= createVoice({ request, csrf: () => session?.csrf || '', onChange: voiceChanged, myId: () => voiceMe });
    setAccount(session.account || null);
    await restoreTables();
    setConnection('connected');
  } catch (e) { app.innerHTML = '<div class="boot-error"><h1>The table is taking a moment.</h1><p>Check your connection and reload to try again.</p><button class="button primary" id="retry">Try again</button></div>'; document.querySelector('#retry').onclick = boot; toast(e.message, true); }
  finally {
    document.body.classList.remove('is-booting');
    app.removeAttribute('aria-busy');
  }
}
setInterval(poll, 1200); setInterval(updateClock, 500);
document.addEventListener('visibilitychange', () => {
  if (!account && !state && !tables.length) return;
  if (!document.hidden) setConnection('syncing');
  poll();
});
window.addEventListener('offline', () => setConnection('reconnecting'));
window.addEventListener('online', () => { if (state || tables.length) { setConnection('syncing'); poll(); } });
boot();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* Live browser play remains available without installation support. */ });
}
