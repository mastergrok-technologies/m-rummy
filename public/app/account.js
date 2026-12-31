/** Sign-in forms, My Account, avatar, sign out, Learn Rummy, the side menu and the account pages (username, suggestions). */
import { forgetInvites } from './invites.js';
import { accountFormMarkup } from '../ui/account.js';
import { avatarSheetMarkup, profileMarkup } from '../ui/profile.js';
import { avatarSource } from '../ui/avatars.js';
import { learnMarkup } from '../ui/learn.js';
import { menuMarkup } from '../ui/menu.js';
import { accountPageMarkup } from '../ui/account-pages.js';
import { S, authIdentity, card, chatAttention, esc, exitTableFullscreen, feedback, feedbackKey, label, number, request, tableUi, toast } from './core.js';
import { landing, setAccount } from './home.js';
import { openFriends, openLeaderboard, openRounds } from './social.js';
import { setConnection, syncControls, updatePresence } from './sync.js';
import { confirm } from './table.js';
import { showTutorial } from './panels.js';

export function renderAuth() {
  document.querySelector('.entry-card').innerHTML = accountFormMarkup(S.authMode === 'register');
  for (const key of ['name','username']) { const input = document.querySelector(`#account-${key}`); if (input) input.value = authIdentity[key]; }
  syncAuthControls();
}
export function syncAuthControls() {
  const form = document.querySelector('#auth-form'); if (!form) return;
  form.setAttribute('aria-busy', String(S.authBusy));
  for (const control of document.querySelectorAll('#auth-form input, #auth-form button, [data-auth-mode]')) control.disabled = S.authBusy;
}
export function authError(message, field) {
  const status = document.querySelector('#auth-error'); if (!status) return;
  status.textContent = message;
  const input = field && document.getElementById(field);
  if (input) { input.setAttribute('aria-invalid','true'); input.focus(); }
  else status.focus();
}
export function changeAuthMode(next) {
  if (S.authBusy || !['register','login'].includes(next) || next === S.authMode) return;
  for (const key of ['name','username']) { const input = document.querySelector(`#account-${key}`); if (input) authIdentity[key] = input.value; }
  S.authMode = next; renderAuth(); document.querySelector(`[data-auth-mode="${next}"]`).focus();
}
export function syncProfileControls() {
  const root = document.querySelector('#profile-content');
  root.setAttribute('aria-busy', String(S.profileBusy));
  for (const control of root.querySelectorAll('button,input')) {
    control.dataset.profileLegal ??= control.disabled ? 'no' : 'yes';
    control.disabled = S.profileBusy || S.busy || control.dataset.profileLegal === 'no';
  }
  syncAvatarControls();
}
export function syncAvatarControls() {
  const form = document.querySelector('#avatar-form'); if (!form) return;
  form.setAttribute('aria-busy', String(S.profileBusy));
  for (const control of form.querySelectorAll('button,input')) control.disabled = S.profileBusy || S.busy || (control.type === 'submit' && S.connection !== 'connected');
}
/** The profile dialog holds two pages: My Account and the Passbook (points history). */
export function openProfile(view = 'account') {
  S.profileView = view;
  loadProfile(view === 'history' ? 0 : S.profileOffset, S.profileFilter);
}
export function syncProfileHead() {
  const dialog = document.querySelector('#profile-dialog');
  dialog.dataset.view = S.profileView;
  document.querySelector('#profile-page-title').textContent = S.profileView === 'history' ? 'Points history' : S.profileView === 'stats' ? 'Stats & badges' : 'My Account';
}
export function openAvatarSheet() {
  const profile = S.profileData || S.account; if (!profile || S.profileBusy || S.busy) return;
  document.querySelector('#avatar-content').innerHTML = avatarSheetMarkup(profile);
  document.querySelector('#avatar-dialog').showModal();
  syncAvatarControls();
}
export async function loadProfile(offset = 0, filter = S.profileFilter, view = S.profileView) {
  if (!S.account || S.profileBusy || S.busy) return;
  S.profileView = view;
  const epoch = ++S.profileEpoch;
  const dialog = document.querySelector('#profile-dialog'), root = document.querySelector('#profile-content');
  const focus = document.activeElement;
  const focusFilter = focus?.dataset.historyFilter, focusPage = focus?.dataset.profilePage, focusInProfile = root.contains(focus);
  if (!dialog.open) {
    root.innerHTML = '<p role="status">Loading your account…</p>';
    syncProfileHead(); dialog.showModal();
  }
  S.profileBusy = true; syncProfileControls();
  try {
    const profile = await request(`/api/profile?offset=${offset}&filter=${encodeURIComponent(filter)}`);
    if (epoch !== S.profileEpoch || !dialog.open || !S.account) return;
    S.profileData = profile; S.profileOffset = offset; S.profileFilter = filter; setAccount(profile);
    syncProfileHead();
    root.innerHTML = profileMarkup(profile, offset, esc, number, filter, S.profileView);
    if (focusFilter) root.querySelector(`[data-history-filter="${CSS.escape(focusFilter)}"]`)?.focus();
    else if (focusPage) root.querySelector(`[data-profile-page="${CSS.escape(focusPage)}"]`)?.focus();
    // A background refresh replaced the focused control: keep focus inside the dialog.
    if (focusInProfile && !dialog.contains(document.activeElement)) dialog.querySelector('[data-close="profile-dialog"]')?.focus();
  } catch (e) {
    if (epoch !== S.profileEpoch || !dialog.open) return;
    if (!S.profileData) root.innerHTML = `<p role="alert">${esc(e.message)}</p><button type="button" class="button secondary" data-profile-retry>Try again</button>`;
    toast(e.message, true);
  } finally {
    if (epoch === S.profileEpoch) { S.profileBusy = false; syncProfileControls(); }
  }
}
/** Shared by the profile's Sign out button and the side menu's Sign out row. */
export async function signOut(target) {
    if (S.busy || S.authBusy) return;
    S.tableEpoch++; S.busy = true; target.disabled = true;
    try {
      await S.voice?.leave(); // Hangs up at once locally; its leave request goes out while the session is still signed in.
      S.session = await request('/api/logout', { logout: true });
      showSignedOut('login', 'Signed out. Your points are saved.');
    } catch (e) { toast(e.message, true); target.disabled = false; }
    finally { S.busy = false; }
}
/** Forgets everything about the account on this page and shows the start screen. */
export function showSignedOut(authMode, message) {
  forgetInvites();
  for (const id of ['account-pages-dialog', 'profile-dialog', 'menu-dialog']) document.getElementById(id).close();
  S.state = null; S.lastCode = ''; S.selected.clear(); S.groups = []; S.looseOrder = []; S.chatDraft = ''; S.tables = []; tableUi.clear(); chatAttention.clear();
  authIdentity.name = ''; authIdentity.username = '';
  S.feedbackDraft = { category: 'idea', message: '', id: null }; S.accountPageEpoch++;
  history.replaceState({}, '', '/'); exitTableFullscreen(); setAccount(null); S.authMode = authMode; landing(); toast(message);
}
/** Learn Rummy page: three cards that open tutorial steps over it, plus the house rules. */
export function openLearn() {
  const dialog = document.querySelector('#learn-dialog'); if (dialog.open) return;
  const content = document.querySelector('#learn-content'); if (!content.firstChild) content.innerHTML = learnMarkup();
  dialog.showModal();
}
export function openMenu() {
  const dialog = document.querySelector('#menu-dialog');
  if (!S.account || dialog.open) return;
  document.querySelector('#menu-content').innerHTML = menuMarkup(S.account, esc);
  dialog.showModal();
  document.querySelector('[data-home-menu]')?.setAttribute('aria-expanded', 'true');
}
export const menuDialog = document.querySelector('#menu-dialog');
export function lastFeedbackId() {
  try { return sessionStorage.getItem(feedbackKey()) || ''; } catch { return ''; }
}
const accountTitles = { username: 'Change Username', password: 'Change Password', delete: 'Delete Account', feedback: 'Suggestion Box', 'feedback-receipt': 'Suggestion Box' };
/** Sheets over My Account; the other account pages replace it. */
const accountSheets = ['username', 'password', 'delete'];
export function showAccountPage(view, receipt = null) {
  if (!S.account || S.busy || S.profileBusy || !accountTitles[view]) return;
  S.accountPageEpoch++; S.accountPage = view;
  const dialog = document.querySelector('#account-pages-dialog'), profile = document.querySelector('#profile-dialog');
  // Back returns to My Account only when the page was opened from it; the menu and home open pages directly.
  if (!dialog.open) S.accountPageOrigin = profile.open ? 'profile' : 'direct';
  const sheet = accountSheets.includes(view); if (!sheet) profile.close();
  dialog.dataset.view = view; dialog.toggleAttribute('data-sheet', sheet);
  dialog.querySelector('.account-page-back').setAttribute('aria-label', S.accountPageOrigin === 'profile' ? 'Back to profile' : 'Back');
  document.querySelector('#account-page-title').textContent = accountTitles[view];
  document.querySelector('#account-page-content').innerHTML = accountPageMarkup(view, { username: S.account.username, atTable: S.tables.length > 0, draft: S.feedbackDraft, lastId: lastFeedbackId(), receipt }, esc);
  if (!dialog.open) dialog.showModal();
  syncAccountPageControls(); document.querySelector('#account-page-title').focus();
}
export function syncAccountPageControls() {
  const dialog = document.querySelector('#account-pages-dialog');
  if (!dialog.open) return;
  dialog.setAttribute('aria-busy', String(S.busy));
  for (const control of dialog.querySelectorAll('button,input,textarea,select')) {
    if (control.hasAttribute('data-close')) continue;
    control.disabled = S.busy || (control.matches('button[type="submit"], [data-feedback-last]') && S.connection !== 'connected');
  }
}
export async function loadFeedbackReceipt() {
  const id = lastFeedbackId(); if (!id || S.busy || !S.account || S.connection !== 'connected') return;
  const epoch = S.accountPageEpoch; S.busy = true; syncControls();
  try {
    const receipt = await request(`/api/feedback?id=${encodeURIComponent(id)}`);
    S.busy = false;
    if (epoch === S.accountPageEpoch && document.querySelector('#account-pages-dialog').open) showAccountPage('feedback-receipt', receipt);
  } catch (e) {
    if (epoch === S.accountPageEpoch) document.querySelector('#account-page-status').textContent = e.message;
  } finally { S.busy = false; syncControls(); }
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  document.querySelector('#rules-button').addEventListener('click', () => document.querySelector('#rules-dialog').showModal());
  document.querySelector('#mobile-button').addEventListener('click', () => document.querySelector('#mobile-dialog').showModal());
  document.querySelector('#profile-button').addEventListener('click', () => { if (S.account) openProfile('account'); else landing(); });
  document.querySelector('#profile-dialog').addEventListener('click', async event => {
    const target = event.target.closest('button'); if (!target || target.disabled) return;
    if (S.profileBusy) return;
    if (target.hasAttribute('data-profile-retry')) return loadProfile(S.profileOffset, S.profileFilter);
    if (target.dataset.historyFilter) return loadProfile(0, target.dataset.historyFilter);
    if (target.dataset.profileView) {
      const from = S.profileView, next = ['history', 'stats'].includes(target.dataset.profileView) ? target.dataset.profileView : 'account';
      await loadProfile(next === 'history' ? 0 : S.profileOffset, S.profileFilter, next);
      document.querySelector(next !== 'account' ? '#profile-dialog [data-profile-view="account"]' : `#profile-content [data-profile-view="${from === 'stats' ? 'stats' : 'history'}"]`)?.focus();
      return;
    }
    if (target.hasAttribute('data-avatar-sheet')) return openAvatarSheet();
    if (target.hasAttribute('data-open-rounds')) return openRounds();
    if (target.dataset.openRound) return openRounds(0, target.dataset.openRound);
    if (target.dataset.history !== undefined) return loadProfile(Number(target.dataset.history));
    if (target.id === 'sign-out') signOut(target);
  });
  document.querySelector('#profile-dialog').addEventListener('close', () => {
    S.profileEpoch++; S.profileBusy = false; S.profileData = null; S.profileRefreshKey = ''; S.profileView = 'account';
    document.querySelector('#avatar-dialog').close();
  });
  document.querySelector('#avatar-dialog').addEventListener('change', event => {
    if (event.target.name !== 'avatar') return;
    const source = avatarSource(Number(event.target.value)); if (source) document.querySelector('.avatar-preview').src = source;
  });
  document.querySelector('#avatar-dialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  document.querySelector('#avatar-dialog').addEventListener('submit', async event => {
    if (event.target.id !== 'avatar-form') return;
    event.preventDefault(); if (S.profileBusy || S.busy || !S.account || S.connection !== 'connected') return;
    const avatar = Number(new FormData(event.target).get('avatar'));
    if (!avatarSource(avatar)) return;
    const epoch = S.profileEpoch, accountId = S.account.id;
    S.tableEpoch++; S.busy = true; S.profileBusy = true; syncControls(); syncProfileControls();
    const status = document.querySelector('#avatar-status'); status.textContent = 'Saving your avatar…';
    try {
      const result = await request('/api/profile', { avatar });
      if (!S.account || S.account.id !== accountId) return;
      setAccount(result);
      if (S.state) {
        const me = S.state.players.find(p => p.id === S.state.me); if (me) me.avatar = result.avatar;
        updatePresence();
      }
      if (epoch === S.profileEpoch && document.querySelector('#profile-dialog').open) {
        if (S.profileData) S.profileData.avatar = result.avatar;
        const portrait = document.querySelector('.profile-portrait'); if (portrait) portrait.src = avatarSource(result.avatar);
        status.textContent = 'Avatar saved to your account.';
        document.querySelector('#avatar-dialog').close();
        document.querySelector('[data-avatar-sheet]')?.focus();
        toast('Avatar updated successfully', false, true);
      }
    } catch (e) {
      if (!e.status || e.status >= 500) setConnection('reconnecting');
      if (epoch === S.profileEpoch) status.textContent = `Could not confirm the save. ${e.message}`;
      toast(e.message, true);
    } finally {
      S.busy = false;
      if (epoch === S.profileEpoch) { S.profileBusy = false; syncProfileControls(); }
      syncControls();
    }
  });
  document.querySelector('#learn-dialog').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if (button.dataset.learnStep !== undefined) showTutorial(Number(button.dataset.learnStep));
    else if (button.hasAttribute('data-learn-rules')) document.querySelector('#rules-dialog').showModal();
  });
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
    else if (item === 'stats') openProfile('stats');
    else if (item === 'leaderboard') openLeaderboard('week');
    else if (item === 'friends') openFriends();
    else if (item === 'rounds') openRounds();
    else if (item === 'learn') openLearn();
    else if (item === 'rules') document.querySelector('#rules-dialog').showModal();
    else if (item === 'feedback') showAccountPage('feedback');
    else if (item === 'phone') document.querySelector('#mobile-dialog').showModal();
  });
  document.querySelector('#account-pages-dialog').addEventListener('close', () => {
    const view = S.accountPage; S.accountPageEpoch++; S.accountPage = null;
    for (const field of document.querySelectorAll('#account-page-content input[autocomplete$="password"]')) field.value = '';
    const edit = document.querySelector(`#profile-dialog[open] [data-account-view="${CSS.escape(view || 'username')}"]`);
    if (edit) edit.focus(); else document.querySelector('#profile-button')?.focus();
  });
  document.querySelector('#account-pages-dialog').addEventListener('input', event => {
    if (!['feedback-message', 'feedback-category'].includes(event.target.id)) return;
    S.feedbackDraft.message = document.querySelector('#feedback-message').value;
    S.feedbackDraft.category = document.querySelector('#feedback-category').value;
    S.feedbackDraft.id = null;
    document.querySelector('#feedback-count').textContent = `${S.feedbackDraft.message.length}/1000`;
  });
  document.querySelector('#account-pages-dialog').addEventListener('submit', async event => {
    if (!['username-form','feedback-form'].includes(event.target.id)) return;
    event.preventDefault(); if (S.busy || !S.account || S.connection !== 'connected') return;
    const rename = event.target.id === 'username-form', epoch = S.accountPageEpoch, accountId = S.account.id;
    const input = Object.fromEntries(new FormData(event.target));
    if (!rename) {
      S.feedbackDraft.id ||= [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
      input.id = S.feedbackDraft.id;
    }
    const status = document.querySelector('#account-page-status');
    S.tableEpoch++; S.busy = true; syncControls(); status.textContent = rename ? 'Saving username…' : 'Saving suggestion…';
    try {
      const result = await request(rename ? '/api/username' : '/api/feedback', input);
      if (!S.account || S.account.id !== accountId) return;
      if (rename) {
        setAccount(result); if (S.profileData) S.profileData.username = result.username;
        const handle = document.querySelector('#profile-dialog .profile-handle'); if (handle) handle.textContent = `@${result.username}`;
        if (epoch === S.accountPageEpoch) {
          document.querySelector('#new-username').value = result.username;
          status.textContent = `Username saved. Sign in as ${result.username} next time.`;
          toast('Username updated successfully', false, true);
        }
      } else {
        try { sessionStorage.setItem(feedbackKey(), result.id); } catch { /* Receipt remains visible without storage. */ }
        S.feedbackDraft = { category: 'idea', message: '', id: null };
        S.busy = false;
        if (epoch === S.accountPageEpoch && document.querySelector('#account-pages-dialog').open) showAccountPage('feedback-receipt', result);
      }
    } catch (e) {
      if (!e.status || e.status >= 500) setConnection('reconnecting');
      if (epoch === S.accountPageEpoch) status.textContent = rename ? e.message : `Could not confirm the save. ${e.message} Retry the unchanged message to recover its receipt.`;
    } finally {
      const password = event.target.querySelector('[name="currentPassword"]'); if (password) password.value = '';
      S.busy = false; syncControls();
    }
  });
}
