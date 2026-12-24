/** Friends and table invites, the leaderboard and My rounds. */
import { friendsPageMarkup, homeInvitesMarkup, inviteFriendsMarkup } from '../ui/friends.js';
import { leaderboardMarkup } from '../ui/leaderboard.js';
import { roundHistoryMarkup } from '../ui/round-history.js';
import { poll, syncControls } from './sync.js';
import { confirm, stashTableUi } from './table.js';
import { S, enterTableFullscreen, esc, exitTableFullscreen, label, number, request, toast } from './core.js';
import { accept } from './home.js';

/*
 * Friends (docs/FRIENDS.md). The Friends page and the table Invite dialog read GET /api/friends;
 * every poll's account summary carries waiting requests and live table invites (account.social).
 */
export let friendsView = { status: 'loading', data: null, error: '' }, friendsEpoch = 0, friendsBusy = false, socialKey = '';
// The friend whose Remove was tapped once; kept across re-renders so a poll never resets the confirmation.
export let friendRemovePending = '';
export let inviteFriendsView = { status: 'loading', data: null, error: '' }, invitedFriends = new Set();
export function markRemovePending(button) {
  button.textContent = 'Tap to confirm'; button.classList.add('confirming');
  button.setAttribute('aria-label', `Confirm removing ${button.dataset.friendName}. You can add each other again later.`);
}
export function renderFriends(focusSelector = '') {
  const content = document.querySelector('#friends-content'); if (!content) return;
  const draft = document.querySelector('#friend-username')?.value || '', status = document.querySelector('#friend-add-status')?.textContent || '';
  const focused = document.activeElement, keepInput = focused?.id === 'friend-username';
  content.innerHTML = friendsPageMarkup(friendsView, S.account, esc, { tableCode: S.state?.code || '' });
  const input = document.querySelector('#friend-username'); input.value = draft;
  document.querySelector('#friend-add-status').textContent = status;
  for (const control of content.querySelectorAll('button, input')) control.disabled = friendsBusy;
  const pending = friendRemovePending && content.querySelector(`[data-friend-remove="${CSS.escape(friendRemovePending)}"]`);
  if (pending) markRemovePending(pending); else friendRemovePending = '';
  if (keepInput) input.focus(); else if (focusSelector) (content.querySelector(focusSelector) || document.querySelector('#friends-title'))?.focus();
}
export async function loadFriends(focusSelector = '') {
  if (!S.account) return;
  const epoch = ++friendsEpoch;
  try {
    const data = await request('/api/friends');
    if (epoch === friendsEpoch) { friendsView = { status: 'ready', data, error: '' }; renderFriends(focusSelector); }
  } catch (e) { if (epoch === friendsEpoch && friendsView.status !== 'ready') { friendsView = { status: 'error', data: null, error: e.message }; renderFriends(); } }
}
export function openFriends() {
  if (!S.account) return;
  const dialog = document.querySelector('#friends-dialog');
  friendsView = { status: 'loading', data: null, error: '' }; renderFriends();
  if (!dialog.open) { dialog.showModal(); document.querySelector('#friends-title').focus(); }
  loadFriends();
}
/** One friends change; the reply is the fresh page. Returns the reply, or null after an error toast. */
export async function friendsChange(body, focusSelector = '') {
  if (friendsBusy || !S.account) return null;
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
export async function joinFromInvite(inviteId, code) {
  if (S.busy || !S.account) return;
  S.busy = true; syncControls(); stashTableUi(); S.tableEpoch++; enterTableFullscreen();
  try {
    const room = await request('/api/join', { code, invite: inviteId });
    for (const id of ['friends-dialog', 'menu-dialog']) document.getElementById(id).close();
    accept(room); history.replaceState({}, '', `/?room=${room.code}`);
  } catch (e) {
    if (!S.state) exitTableFullscreen();
    toast(e.message, true);
    if (document.querySelector('#friends-dialog').open) loadFriends();
  } finally { S.busy = false; syncControls(); }
}
export async function dismissInvite(inviteId) {
  if (!S.account) return;
  if (S.account.social) S.account.social = { ...S.account.social, invites: (S.account.social.invites || []).filter(invite => invite.id !== inviteId) };
  syncSocial();
  if (document.querySelector('#friends-dialog').open) await friendsChange({ op: 'dismiss', invite: inviteId });
  else try { await request('/api/friends', { op: 'dismiss', invite: inviteId }); } catch { /* The next poll restores it if the server kept it. */ }
}
/** Home invite banner, from every poll; the Friends page reloads when requests or invites change. */
export function syncSocial() {
  if (!S.account) return;
  const root = document.querySelector('#home-invites');
  if (root) {
    const markup = homeInvitesMarkup(S.account.social, esc);
    if (root.dataset.markup !== markup) { const hadFocus = root.contains(document.activeElement); root.innerHTML = markup; root.dataset.markup = markup; if (hadFocus) document.querySelector('.home-heading h1')?.focus(); }
  }
  const key = JSON.stringify([S.account.social?.requests || 0, (S.account.social?.invites || []).map(invite => invite.id)]);
  if (key !== socialKey) {
    const changed = socialKey !== ''; socialKey = key;
    if (changed && document.querySelector('#friends-dialog').open && !friendsBusy) loadFriends();
  }
}
export function renderInviteFriends() {
  const list = document.querySelector('#invite-friends-list'); if (!list) return;
  list.innerHTML = inviteFriendsMarkup(inviteFriendsView, esc, invitedFriends);
}
export async function loadInviteFriends() {
  const epoch = S.inviteEpoch;
  inviteFriendsView = { status: 'loading', data: null, error: '' }; invitedFriends = new Set(); renderInviteFriends();
  try { const data = await request('/api/friends'); if (epoch === S.inviteEpoch) inviteFriendsView = { status: 'ready', data, error: '' }; }
  catch (e) { if (epoch === S.inviteEpoch) inviteFriendsView = { status: 'error', data: null, error: e.message }; }
  if (epoch === S.inviteEpoch) renderInviteFriends();
}
/** Leaderboard page: one request per open or tab change; stale replies are ignored. */
export let leaderboardView = { period: 'week', status: 'loading', data: null, error: '' }, leaderboardEpoch = 0;
export function renderLeaderboard() {
  const content = document.querySelector('#leaderboard-content');
  const focused = document.activeElement?.dataset.leaderboardPeriod;
  content.innerHTML = leaderboardMarkup(leaderboardView, esc, number);
  if (focused) content.querySelector(`[data-leaderboard-period="${focused}"]`)?.focus();
}
export async function openLeaderboard(period = leaderboardView.period) {
  if (!S.account) return;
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
/**
 * My rounds page: a list of saved rounds, and one round's hands. One request per
 * page or round; replies to an older request are ignored.
 */
export let roundsView = { page: 'list', status: 'loading', list: null, detail: null, error: '', offset: 0, id: '' }, roundsEpoch = 0;
export function renderRounds() {
  const content = document.querySelector('#rounds-content');
  const focused = document.activeElement, focusPage = content.contains(focused) ? focused.dataset.roundsPage : undefined;
  content.innerHTML = roundHistoryMarkup(roundsView, esc, number);
  if (roundsView.status !== 'ready') return;
  if (roundsView.page === 'detail') content.querySelector('#round-detail-title')?.focus();
  else if (focusPage !== undefined) (content.querySelector(`[data-rounds-page="${CSS.escape(focusPage)}"]:not([disabled])`) || document.querySelector('#rounds-title')).focus();
  else if (roundsView.id) content.querySelector(`[data-round-id="${CSS.escape(roundsView.id)}"]`)?.focus();
}
/** Opens the list at offset, or one round when id is given. */
export async function openRounds(offset = roundsView.offset, id = '') {
  if (!S.account) return;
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

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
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
    else if (d.friendAdd) { if (await friendsChange({ op: 'request', player: d.friendAdd }, '#friends-people-title')) toast('Request sent. You’ll be friends when they accept.', false, true); }
    else if (d.friendDecline) await friendsChange({ op: 'decline', username: d.friendDecline }, '#friend-username');
    else if (d.friendRemove && friendRemovePending !== d.friendRemove) {
      // Two taps: the first asks, so a slip never unfriends anyone.
      friendRemovePending = d.friendRemove; renderFriends(`[data-friend-remove="${CSS.escape(d.friendRemove)}"]`);
    }
    else if (d.friendRemove) { friendRemovePending = ''; await friendsChange({ op: 'remove', username: d.friendRemove }, '#friend-username'); }
    else if (d.friendInvite && S.state) { if (await friendsChange({ op: 'invite', username: d.friendInvite, code: S.state.code })) toast('Invite sent. It lasts 15 minutes.', false, true); }
    else if (d.inviteJoin) joinFromInvite(d.inviteJoin, d.inviteCode);
    else if (d.inviteDismiss) dismissInvite(d.inviteDismiss);
  });
  document.querySelector('#friends-dialog').addEventListener('close', () => { friendsEpoch++; friendsBusy = false; friendRemovePending = ''; document.querySelector('[data-home-menu]')?.focus(); });
  document.querySelector('#invite-dialog').addEventListener('click', async event => {
    const button = event.target.closest('[data-friend-invite]'); if (!button || button.disabled || !S.state) return;
    const username = button.dataset.friendInvite, epoch = S.inviteEpoch;
    button.disabled = true;
    try {
      await request('/api/friends', { op: 'invite', username, code: S.state.code });
      if (epoch !== S.inviteEpoch) return;
      invitedFriends.add(username); renderInviteFriends();
      document.querySelector('#invite-status').textContent = 'Invite sent. Your friend sees it on their home screen for 15 minutes.';
    } catch (e) { if (epoch === S.inviteEpoch) { button.disabled = false; document.querySelector('#invite-status').textContent = e.message; } }
  });
  document.querySelector('#leaderboard-dialog').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if (button.dataset.leaderboardPeriod && button.dataset.leaderboardPeriod !== leaderboardView.period) openLeaderboard(button.dataset.leaderboardPeriod);
    else if (button.hasAttribute('data-leaderboard-retry')) openLeaderboard(leaderboardView.period);
  });
  document.querySelector('#leaderboard-dialog').addEventListener('close', () => { leaderboardEpoch++; document.querySelector('[data-home-menu]')?.focus(); });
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
}
