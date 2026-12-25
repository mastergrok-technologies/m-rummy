/**
 * Asking friends to a table (docs/FRIENDS.md): the picker in Create table, the friends list in the waiting room and the
 * Invite dialog, and the popup when a friend asks you. All lists draw from one copy of GET /api/friends.
 */
import { freshInvite, inviteFriendsMarkup, inviteWords, pickFriendsMarkup } from '../ui/friends.js';
import { S, esc, request, toast } from './core.js';
import { dismissInvite, joinFromInvite, openFriends } from './social.js';

const REFRESH = 15000; // Online dots change on their own.
let view = { status: 'loading', data: null, error: '' }, latest = 0, waitingKey = '', known = null, asking = null;
const picked = new Set();
/** The friends ticked in Create table, for the create request. */
export const pickedFriends = () => [...picked];

export function renderInviteFriends() {
  for (const list of document.querySelectorAll('[data-invite-friends]')) {
    const markup = list.dataset.inviteFriends === 'pick' ? pickFriendsMarkup(view, esc, picked) : inviteFriendsMarkup(view, esc, S.state);
    if (list.dataset.markup === markup) continue;
    const active = list.contains(document.activeElement) ? document.activeElement : null, key = active?.dataset.friendInvite || active?.value;
    list.innerHTML = markup; list.dataset.markup = markup;
    if (key) [...list.querySelectorAll('button, input')].find(el => (el.dataset.friendInvite || el.value) === key)?.focus({ preventScroll: true });
  }
}
/** Newer data from another friends request, so every list agrees. */
export function useFriendsData(data) { latest++; view = { status: 'ready', data, error: '' }; renderInviteFriends(); }
export async function loadInviteFriends() {
  if (!S.account) return;
  const turn = ++latest; renderInviteFriends();
  try { const data = await request('/api/friends'); if (turn === latest) useFriendsData(data); }
  catch (e) { if (turn === latest && view.status !== 'ready') { view = { status: 'error', data: null, error: e.message }; renderInviteFriends(); } }
}
export function startPicking() { picked.clear(); loadInviteFriends(); }
/** After every waiting-room render: show the list, and fetch it again when the table or its players change. */
export function syncWaitingFriends() {
  if (!document.querySelector('.waiting-friends')) return;
  const key = `${S.state.code}:${S.state.players.length}`, fresh = key !== waitingKey;
  // Another table: what the friends list said before does not tell who is asked to this one.
  if (!waitingKey.startsWith(`${S.state.code}:`)) view = { status: 'loading', data: null, error: '' };
  waitingKey = key; renderInviteFriends();
  if (fresh) loadInviteFriends();
}
async function invite(button) {
  const status = button.closest('#invite-dialog')?.querySelector('#invite-status'), username = button.dataset.friendInvite, code = S.state.code;
  button.disabled = true;
  try {
    const data = await request('/api/friends', { op: 'invite', username, code });
    useFriendsData(data);
    if (status) status.textContent = 'Invite sent. Your friend can join without the code for 15 minutes.';
    else toast('Invite sent. Your friend can join without the code for 15 minutes.', false, true);
  } catch (e) { button.disabled = false; if (status) status.textContent = e.message; else toast(e.message, true); }
}
/** From every poll. Invites that were already waiting when the page opened are on the home page, so only new ones pop up. */
export function syncInvitePopup() {
  const invites = S.account?.social?.invites, dialog = document.querySelector('#invited-dialog');
  if (!Array.isArray(invites)) return;
  if (asking && !invites.some(one => one.id === asking.id)) dialog.close();
  const fresh = freshInvite(invites, known, Date.now() + S.clockOffset);
  known = new Set(invites.map(one => one.id));
  if (!fresh) return;
  // One table at a time: a popup over a game would only get in the way.
  if (S.state || S.tables.length >= S.tableLimit) { toast(`${fresh.fromName} invited you to play. Leave your table first, then join from the home page.`); return; }
  asking = fresh;
  const words = inviteWords(fresh, Date.now() + S.clockOffset);
  document.querySelector('#invited-title').textContent = words.title; document.querySelector('#invited-text').textContent = words.text;
  if (!dialog.open) dialog.showModal();
}
/** Signed out: the next player has their own friends and invites. */
export function forgetInvites() { latest++; view = { status: 'loading', data: null, error: '' }; waitingKey = ''; known = null; picked.clear(); document.querySelector('#invited-dialog').close(); }

export function install() {
  document.addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    if (button.hasAttribute('data-open-friends')) openFriends();
    else if (button.dataset.friendInvite && S.state && button.closest('[data-invite-friends]')) invite(button);
  });
  document.addEventListener('change', event => {
    if (!event.target.matches('[data-pick-friend]')) return;
    if (event.target.checked) picked.add(event.target.value); else picked.delete(event.target.value);
    // Everyone you ask needs a seat.
    const seats = document.querySelector('#new-table-seats');
    if (Number(seats.value) && Number(seats.value) < picked.size + 1) seats.value = String(picked.size + 1);
    renderInviteFriends();
  });
  const dialog = document.querySelector('#invited-dialog');
  dialog.addEventListener('close', () => { asking = null; });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-invited]'), one = asking; if (!button || !one) return;
    dialog.close();
    if (button.dataset.invited === 'join') joinFromInvite(one.id, one.code); else dismissInvite(one.id);
  });
  setInterval(() => { if (!document.hidden && document.querySelector('.waiting-friends')) loadInviteFriends(); }, REFRESH);
}
