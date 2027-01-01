/** Landing, home lobby, the account balance on every screen, the daily bonus and the Create / Join table sheet. */
import { feedbackCues, looseCardIds, recentChatState, reconcileGroups } from '../board-state.js';
import { dailyBonusMarkup, homeAttentionMarkup, homeAvatarMarkup, homeMarkup, homeTablesMarkup } from '../ui/home.js';
import { modeFromKey, modePickerMarkup, normalizeMode } from '../ui/game-modes.js';
import { gameName } from '../ui/games/catalog.js';
import { avatarSource } from '../ui/avatars.js';
import { setupSummary } from '../ui/table-flows.js';
import { inviteCode, isRoomCode } from '../ui/invite.js';
import { S, app, card, chatAttention, enterTableFullscreen, esc, exitTableFullscreen, feedback, groupKey, label, looseKey, number, request, suits, tableUi, toast } from './core.js';
import { chatIsRead, connectionNotice, markChatRead, rememberTable, renderRoom, renderTableSwitcher, stashTableUi, switchTable, syncChatIndicators, updateClock, updateTableClocks } from './table.js';
import { poll, setConnection, syncControls, syncVoice, voiceCommand } from './sync.js';
import { renderGamePanel, showGamePanel } from './panels.js';
import { loadFeedbackReceipt, loadProfile, openLearn, openMenu, openProfile, renderAuth, showAccountPage } from './account.js';
import { pickedFriends, startPicking } from './invites.js';
import { dismissInvite, joinFromInvite, syncSocial } from './social.js';
import { quickModes } from '../ui/quick-play.js';

export function accept(next) {
  if (S.state && next.code === S.state.code && next.version < S.state.version) return;
  if (S.state && (next.code !== S.state.code || next.round !== S.state.round)) stashTableUi();
  if (S.state?.code !== next.code) S.autoVoice = '';
  const changed = !S.state || next.version !== S.state.version || next.code !== S.state.code;
  if (!S.state || next.code !== S.state.code || next.round !== S.state.round) {
    try { S.groups = JSON.parse(sessionStorage.getItem(groupKey(next)) || '[]'); } catch { S.groups = []; }
    try { S.looseOrder = JSON.parse(sessionStorage.getItem(looseKey(next)) || '[]'); } catch { S.looseOrder = []; }
    const saved = tableUi.get(next.code);
    S.selected = new Set(saved?.round === next.round ? saved.selected : []);
    S.chatDraft = saved?.chatDraft || ''; S.lastCode = next.code;
  }
  const cues = feedbackCues(S.state, next);
  chatAttention.set(next.code, recentChatState(chatAttention.get(next.code), next.messages, next.me, S.state?.code === next.code && chatIsRead()));
  // Full screen turns phones sideways for a hand of cards; other games are played upright.
  if (next.kind && S.state?.code !== next.code) exitTableFullscreen();
  S.state = next; rememberTable(next); S.clockOffset = next.serverTime - Date.now();
  setAccount(next.account || null); refreshOpenProfile();
  S.selected = new Set([...S.selected].filter(id => next.hand.some(c => c.id === id)));
  S.groups = reconcileGroups(S.groups, next.hand); S.looseOrder = looseCardIds(next.hand, S.groups, S.looseOrder);
  for (const cue of cues) feedback(cue);
  // Showing another table (switching, creating or joining one) ends the call at the old one.
  // Polls only ever accept the table already shown, so they never trigger this.
  const call = S.voice?.snapshot().code;
  if (call && call !== next.code) S.voice.leave();
  S.voiceMe = String(next.me ?? '');
  if (changed) renderRoom();
  voiceCommand('auto');
  updateClock(); renderTableSwitcher(); syncControls(); if (changed) renderGamePanel();
  syncVoice();
}
export function landing() {
  if (S.account) {
    const invite = new URLSearchParams(location.search).get('room') || '';
    if (isRoomCode(invite) && !S.tables.some(t => t.code === invite.toUpperCase())) S.pendingHomeInvite = invite;
    showHome('points');
    return;
  }
  S.state = null; S.selected.clear(); S.groups = []; S.looseOrder = [];
  document.querySelector('#game-dialog')?.close();
  app.className = 'landing';
  const invite = new URLSearchParams(location.search).get('room') || '';
  if (invite) S.mode = 'join';
  app.innerHTML = `<section class="hero-copy"><div class="eyebrow"><span class="tiny-club">♣</span> The best seat is with friends</div><h1>Good cards.<br><em>Better company.</em></h1><p class="hero-sub">Your people. Your table. Bring everyone together for a little rummy, wherever the evening finds you.</p><div class="hero-details"><span><b>13</b> cards</span><i></i><span><b>2–6</b> players</span><i></i><span><b>∞</b> good times</span></div><div class="hero-note"><span>✦</span> Private rooms. Friendly points. Always free.</div></section>
    <section class="entry-section"><div class="card-art" aria-hidden="true"><div class="art-ring"></div><div class="art-card art-one">${card({ id: 'hero1', rank: 11, suit: 'S' })}</div><div class="art-card art-two">${card({ id: 'hero2', rank: 12, suit: 'H' })}</div><div class="art-card art-three">${card({ id: 'hero3', rank: 13, suit: 'C' })}</div><span class="art-star">✧</span><span class="art-caption">A little luck. A little skill.</span></div>
    <div class="entry-card"><div class="tabs" role="tablist" aria-label="Table options"><button role="tab" aria-selected="${S.mode === 'create'}" data-mode="create">Create a table</button><button role="tab" aria-selected="${S.mode === 'join'}" data-mode="join">Join friends</button></div><form id="entry-form"><label for="player-name">What should we call you?</label><input id="player-name" name="name" placeholder="Your name" minlength="2" maxlength="24" autocomplete="nickname" required value="${esc(localStorage.getItem('mr-name') || '')}">${S.mode === 'join' ? `<label for="room-code">Your invite code</label><input id="room-code" name="code" class="code-input" placeholder="e.g. 48213" inputmode="numeric" maxlength="12" pattern="[0-9]{5}|[a-fA-F0-9]{12}" required value="${esc(invite)}">` : ''}<label for="room-password">Room password <span>${S.mode === 'create' ? '(optional)' : '(if your host set one)'}</span></label><input id="room-password" name="password" type="password" maxlength="100" placeholder="${S.mode === 'create' ? 'A little extra privacy' : 'Ask your host'}" autocomplete="off">${S.mode === 'create' ? '<details class="access-details"><summary>Have a host access code?</summary><label for="access-key">Server access code</label><input id="access-key" name="accessKey" type="password" autocomplete="off" maxlength="200" placeholder="Only if configured on your server"></details>' : ''}<button class="button primary full" type="submit">${S.mode === 'create' ? 'Create your table' : 'Take your seat'} <span aria-hidden="true">↗</span></button><p class="entry-note">${S.mode === 'create' ? 'Invite friends with a link, or warm up with a bot.' : 'One invite link. A whole evening of possibilities.'}</p></form></div></section>
    <section class="bottom-strip"><span class="mini-suits">♠ <span>♥</span> ♣ <span>♦</span></span><p>Same favourite game.<br><strong>A table that’s all yours.</strong></p><div><span>1. Make a table</span><span>2. Invite your people</span><span>3. Let the cards talk</span></div></section>`;
  if (!S.account) renderAuth();
  else {
    const input = document.querySelector('#player-name'); input.value = S.account.name; input.readOnly = true;
    const badge = document.createElement('div'); badge.className = 'account-welcome';
    badge.innerHTML = `<span>Welcome back, ${esc(S.account.name)}</span><strong>♣ ${number(S.account.points)} play points</strong>`;
    document.querySelector('.entry-card').prepend(badge);
  }
}
export function showHome(tab = S.homeTab) {
  if (!S.account) return;
  const focusHeading = document.activeElement?.closest('[data-home], [data-results-home], .brand');
  stashTableUi(); S.tableEpoch++; exitTableFullscreen();
  S.state = null; S.selected.clear(); S.groups = []; S.looseOrder = []; S.chatDraft = ''; S.homeTab = tab;
  S.voice?.leave(); // Home ends the call: nobody stays on a call at a table they can't see.
  document.querySelector('#game-dialog').close();
  history.replaceState({}, '', '/'); app.className = 'home-page';
  app.innerHTML = homeMarkup(S.account, S.tables, S.tableLimit, S.homeTab, esc, number, S.homeFilter, quickChoice, S.homeGame, S.botLevel, S.botCount) + connectionNotice();
  refreshHomeTables(); syncControls();
  if (focusHeading) document.querySelector('.home-heading h1')?.focus();
}
export function refreshHomeTables() {
  const root = document.querySelector('#home-table-list');
  if (!root) return;
  const markup = homeTablesMarkup(S.tables, esc, S.homeTab === 'joined' ? S.homeFilter : 'all');
  const attention = document.querySelector('#home-turn-attention');
  if (attention) {
    const html = homeAttentionMarkup(S.tables, esc);
    if (attention.innerHTML !== html) attention.innerHTML = html;
  }
  for (const button of document.querySelectorAll('.home-filters [data-home-filter]')) button.setAttribute('aria-current', button.dataset.homeFilter === S.homeFilter ? 'page' : 'false');
  if (root.dataset.markup !== markup) {
    const focusedCode = document.activeElement?.dataset.switchTable;
    root.innerHTML = markup; root.dataset.markup = markup;
    if (focusedCode) (root.querySelector(`[data-switch-table="${CSS.escape(focusedCode)}"]`) || document.querySelector('[data-home-tab="joined"]'))?.focus();
  }
  const count = document.querySelector('.home-section-heading>span');
  if (count) count.textContent = `${S.tables.length} / ${S.tableLimit} joined`;
  const badge = document.querySelector('[data-home-tab="joined"] span');
  if (badge) { badge.textContent = S.tables.length; badge.hidden = !S.tables.length; }
  document.querySelector('#home-limit-note').hidden = S.tables.length < S.tableLimit;
  updateTableClocks();
}
/** The Create table sheet's game mode; sent with the create request, validated by the server. */
export let createChoice = { mode: 'points', target: 0 };
export function renderCreateMode(focusKey = '') {
  const row = document.querySelector('#new-table-mode-row');
  row.innerHTML = modePickerMarkup(createChoice, 'create');
  if (focusKey) row.querySelector(`[data-game-mode="${focusKey}"], [data-game-deals="${focusKey}"]`)?.focus();
}
export function openTableEntry(entryMode = 'create', code = '') {
  if (S.busy || S.connection !== 'connected' || !S.account || S.tables.length >= S.tableLimit) return;
  createChoice = { mode: 'points', target: 0 }; renderCreateMode();
  document.querySelector('#tables-dialog').dataset.game = S.homeGame;
  document.querySelector('#table-entry-form').reset(); setTableEntryMode(entryMode);
  document.querySelector('#new-table-code').value = code.toUpperCase();
  document.querySelector('#table-entry-error').textContent = '';
  document.querySelector('#new-table-code').removeAttribute('aria-invalid');
  updateInvitePreview(); startPicking();
  document.querySelector('#new-table-password').type = 'password';
  document.querySelector('#table-password-toggle').textContent = 'Show password'; document.querySelector('#table-password-toggle').setAttribute('aria-pressed','false');
  document.querySelector('#tables-dialog').showModal();
  document.querySelector(entryMode === 'join' ? '#new-table-code' : '#new-table-password').focus();
}
export function setAccount(next) {
  S.account = next;
  // The table header renders from the room snapshot; keep it on the newest balance.
  if (S.state && S.account) S.state.account = S.account;
  const button = document.querySelector('#profile-button');
  button.hidden = !S.account && !S.state;
  // Polls call this every 1.2 s: rewrite the button only when what it shows changes.
  const markup = S.account ? `<span class="profile-initial">${avatarSource(S.account.avatar) ? `<img src="${avatarSource(S.account.avatar)}" alt="" width="32" height="32">` : esc(S.account.name.slice(0, 1).toUpperCase())}</span><span><small>Your profile</small><strong>${number(S.account.points)} pts</strong></span>` : 'Create your profile';
  if (button.dataset.markup !== markup) { button.innerHTML = markup; button.dataset.markup = markup; }
  const homeAvatar = S.account && document.querySelector('.home-avatar');
  if (homeAvatar) { const portrait = homeAvatarMarkup(S.account, esc); if (homeAvatar.innerHTML !== portrait) homeAvatar.innerHTML = portrait; }
  syncAccountFigures(); syncHomeBonus(); syncSocial();
}
/** The home Daily bonus card follows the account summary from every poll; rewritten only when it changes. */
export function syncHomeBonus() {
  const root = document.querySelector('#home-bonus'); if (!root || !S.account) return;
  const markup = dailyBonusMarkup(S.account.bonus, number);
  if (root.dataset.markup === markup) return;
  const hadFocus = root.contains(document.activeElement);
  root.innerHTML = markup; root.dataset.markup = markup;
  if (hadFocus) (root.querySelector('[data-claim-bonus]') || root.querySelector('#home-bonus-title'))?.focus();
}
export let bonusBusy = false;
export async function claimBonus(button) {
  if (bonusBusy || !S.account || S.connection !== 'connected') return;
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
export function syncAccountFigures() {
  if (!S.account) return;
  const figures = { points: S.account.points, wins: S.account.wins, roundsPlayed: S.account.roundsPlayed, earned: S.account.points - 10000 };
  for (const el of document.querySelectorAll('[data-account-figure]')) {
    const value = figures[el.dataset.accountFigure];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const text = number(value) + (el.dataset.figureSuffix || '');
    if (el.textContent !== text) el.textContent = text;
  }
}
/** A win or round settled while the profile is open: reload its history once, keeping the page and filter. */
export function refreshOpenProfile() {
  const dialog = document.querySelector('#profile-dialog');
  if (!S.account || !S.profileData || !dialog.open || S.profileBusy || S.busy) return;
  const key = `${S.account.points}:${S.account.wins}:${S.account.roundsPlayed}`;
  if (key === `${S.profileData.points}:${S.profileData.wins}:${S.profileData.roundsPlayed}` || key === S.profileRefreshKey) return;
  // Never throw away an avatar choice in progress; the figures above are already patched.
  if (document.querySelector('#avatar-dialog').open) return;
  // Nor collapse a history entry someone is reading; the reload waits until it is closed.
  if (dialog.querySelector('.profile-event[open]')) return;
  S.profileRefreshKey = key;
  loadProfile(S.profileOffset, S.profileFilter);
}
export let tableEntryMode = 'create';
export function setTableEntryMode(entryMode) {
  tableEntryMode = entryMode;
  document.querySelector('#table-setup-summary').hidden = entryMode !== 'create';
  document.querySelector('#table-setup-access').textContent = setupSummary(!!document.querySelector('#new-table-password').value);
  document.querySelector('#table-entry-error').textContent = '';
  document.querySelector('#new-table-code').removeAttribute('aria-invalid');
  document.querySelector('#new-table-code-row').hidden = entryMode !== 'join';
  document.querySelector('#new-table-code').required = entryMode === 'join';
  document.querySelector('#new-table-access-row').hidden = entryMode !== 'create';
  document.querySelector('#new-table-mode-row').hidden = entryMode !== 'create';
  document.querySelector('#new-table-friends-row').hidden = entryMode !== 'create';
  document.querySelector('#table-entry-submit').textContent = entryMode === 'create' ? 'Create table' : 'Join table';
  document.querySelector('#tables-dialog-title').textContent = entryMode === 'create' ? `Create ${S.homeGame === 'rummy' ? '' : `${gameName({ kind: S.homeGame })} `}table` : 'Join table';
  document.querySelector('#table-password-need').textContent = entryMode === 'create' ? '(optional)' : '(if required)';
  document.querySelector('#tables-dialog').dataset.mode = entryMode;
  for (const button of document.querySelectorAll('[data-table-mode]')) button.setAttribute('aria-pressed', String(button.dataset.tableMode === entryMode));
}
export function updateInvitePreview() {
  const code = inviteCode(document.querySelector('#new-table-code').value,location.origin);
  document.querySelector('#invite-preview').textContent = code ? `Invite ready: ${code}. Enter the room password if your friend set one.` : 'Ask the host for the invite code or link and the room password, if required.';
}

/** Quick Play: the mode chosen on the home card (remembered on this device) and the one-tap request. */
export let quickChoice = { mode: 'points', target: 0 };
try { const [mode, target] = (localStorage.getItem('mr-quick-mode') || '').split('-'); if (quickModes.some(([m, t]) => m === mode && String(t) === target)) quickChoice = { mode, target: Number(target) }; } catch { /* Optional preference. */ }
export function chooseQuickMode(key) {
  const found = quickModes.find(([mode, target]) => `${mode}-${target}` === key); if (!found) return;
  quickChoice = { mode: found[0], target: found[1] };
  try { localStorage.setItem('mr-quick-mode', key); } catch { /* Optional preference. */ }
  for (const pill of document.querySelectorAll('[data-quick-mode]')) pill.setAttribute('aria-pressed', String(pill.dataset.quickMode === key));
}
export async function quickPlay(button) {
  if (S.busy || !S.account || S.connection !== 'connected') return;
  S.busy = true; syncControls(); button.textContent = 'Finding a table…';
  stashTableUi(); S.tableEpoch++; enterTableFullscreen();
  try {
    const room = await request('/api/quickplay', quickChoice);
    accept(room); history.replaceState({}, '', `/?room=${room.code}`);
  } catch (e) {
    if (!S.state) exitTableFullscreen();
    toast(e.message, true); button.textContent = 'Play now';
  } finally { S.busy = false; syncControls(); }
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  document.addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    if (button.dataset.quickMode) { chooseQuickMode(button.dataset.quickMode); return; }
    if (button.hasAttribute('data-quick-play')) { quickPlay(button); return; }
    if (button.dataset.homeFilter && !S.busy) {
      if (!['all','your-turn','lobby','finished'].includes(button.dataset.homeFilter)) return;
      S.homeFilter = button.dataset.homeFilter; refreshHomeTables(); syncControls(); document.querySelector(`[data-home-filter="${S.homeFilter}"]`)?.focus(); return;
    }
    if (button.hasAttribute('data-review-round')) { showGamePanel('standings'); return; }
    if (button.dataset.attentionTable) { switchTable(button.dataset.attentionTable); return; }
    if (button.hasAttribute('data-chat-latest')) {
      const messages = document.querySelector(S.openGamePanel === 'chat' ? '#dialog-messages' : '#messages');
      if (messages) { messages.scrollTop = messages.scrollHeight; messages.focus({preventScroll:true}); markChatRead(); syncChatIndicators(); }
      return;
    }
    if (button.dataset.accountView) { showAccountPage(button.dataset.accountView); return; }
    if (button.hasAttribute('data-account-back')) {
      if (!S.busy) { document.querySelector('#account-pages-dialog').close(); if (S.accountPageOrigin === 'profile') loadProfile(); }
      return;
    }
    if (button.hasAttribute('data-feedback-new')) { if (!S.busy) { S.feedbackDraft = { category: 'idea', message: '', id: null }; showAccountPage('feedback'); } return; }
    if (button.hasAttribute('data-feedback-last')) { loadFeedbackReceipt(); return; }
    if (button.hasAttribute('data-account-home')) { if (!S.busy) { document.querySelector('#account-pages-dialog').close(); if (S.account) showHome('points'); } return; }
    if (button.dataset.switchTable) { switchTable(button.dataset.switchTable); return; }
    if ((button.hasAttribute('data-home') || button.hasAttribute('data-results-home')) && !S.busy) { showHome('joined'); return; }
    if (button.dataset.homeTab && !S.busy) { showHome(button.dataset.homeTab); document.querySelector(`[data-home-tab="${S.homeTab}"]`).focus(); return; }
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
  document.querySelector('#new-table-code').addEventListener('input', event => {
    event.target.removeAttribute('aria-invalid'); document.querySelector('#table-entry-error').textContent = ''; updateInvitePreview();
  });
  document.querySelector('#tables-dialog').addEventListener('close', () => {
    document.querySelector('#new-table-password').value = ''; document.querySelector('#new-table-password').type = 'password'; document.querySelector('#new-table-access').value = '';
    document.querySelector('#table-password-toggle').textContent = 'Show password'; document.querySelector('#table-password-toggle').setAttribute('aria-pressed','false');
  });
  document.querySelector('#table-entry-form').addEventListener('submit', async event => {
    event.preventDefault(); if (S.busy || S.connection !== 'connected') return;
    const data = { ...Object.fromEntries(new FormData(event.target)), name: S.account?.name };
    if (tableEntryMode === 'join') {
      const code = inviteCode(data.code,location.origin);
      if (!code) {
        document.querySelector('#table-entry-error').textContent = 'Enter the 5-digit table code or a full invite link from this site.';
        document.querySelector('#new-table-code').setAttribute('aria-invalid','true'); document.querySelector('#new-table-code').focus(); return;
      }
      data.code = code; document.querySelector('#new-table-code').value = code;
    } else { delete data.code; data.mode = createChoice.mode; data.target = createChoice.target; if (pickedFriends().length) data.invite = pickedFriends(); }
    if (tableEntryMode === 'join') { delete data.accessKey; delete data.seats; delete data.value; enterTableFullscreen(); }
    else S.fullscreenOffered = false;
    if (tableEntryMode === 'create' && S.homeGame !== 'rummy') { data.game = S.homeGame; for (const key of ['mode', 'target', 'seats', 'value']) delete data[key]; }
    stashTableUi(); S.tableEpoch++; S.busy = true; syncControls();
    document.querySelector('#table-entry-error').textContent = '';
    try {
      const room = await request(tableEntryMode === 'create' ? '/api/create' : '/api/join', data);
      document.querySelector('#tables-dialog').close();
      accept(room); history.replaceState({}, '', `/?room=${room.code}`);
    } catch (e) {
      if (!e.status || e.status >= 500) setConnection('reconnecting');
      if (!S.state) exitTableFullscreen();
      document.querySelector('#table-entry-error').textContent = e.message;
      document.querySelector('#table-entry-error').focus();
      toast(e.message, true);
    } finally { S.busy = false; syncControls(); }
  });
}
