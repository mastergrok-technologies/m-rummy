/** Friends page, home invite banner and the lists for inviting friends to a table. The caller owns requests, state and focus. */
import { avatarSource } from './avatars.js';
import { modeLabel, tableModeLabel } from './game-modes.js';
import { gameName } from './games/catalog.js';

const presenceText = { online: 'Online', away: 'Away', offline: 'Offline' };
const minutesLeft = (expiresAt, now) => Math.max(1, Math.ceil((Number(expiresAt) - now) / 60000));
function portrait(person, esc) {
  const src = avatarSource(person.avatar);
  return `<span class="friend-avatar" aria-hidden="true">${src ? `<img src="${src}" alt="" width="40" height="40">` : esc(String(person.name || '?').slice(0, 1).toUpperCase())}</span>`;
}
function presence(friend) {
  const key = presenceText[friend.presence] ? friend.presence : 'offline';
  return `<span class="friend-presence friend-${key}"><span class="friend-dot" aria-hidden="true"></span>${presenceText[key]}</span>`;
}
/** One table invite, for the home banner and the Friends page. */
export function tableInviteMarkup(invite, esc, now = Date.now()) {
  const table = gameName(invite) ? `play ${gameName(invite)}` : invite.mode === 'pool' || invite.mode === 'deals' ? `a ${modeLabel(invite.mode, invite.target)} table` : 'a Points table';
  return `<li class="table-invite" data-table-invite="${esc(invite.id)}"><span class="table-invite-text"><span><strong>${esc(invite.fromName)}</strong> invited you to ${esc(table)}</span><small>Expires in ${minutesLeft(invite.expiresAt, now)} min</small></span><span class="table-invite-actions"><button type="button" class="table-invite-join" data-invite-join="${esc(invite.id)}" data-invite-code="${esc(invite.code)}">Join</button><button type="button" class="table-invite-dismiss" data-invite-dismiss="${esc(invite.id)}" aria-label="Dismiss ${esc(invite.fromName)}’s invite">Not now</button></span></li>`;
}
/** Home banner: live table invites from friends, newest first. Empty when there are none. */
export function homeInvitesMarkup(social, esc, now = Date.now()) {
  const invites = Array.isArray(social?.invites) ? social.invites.filter(invite => Number(invite.expiresAt) > now) : [];
  if (!invites.length) return '';
  return `<section class="home-invites" aria-label="Table invites from friends"><ul>${invites.slice(0, 3).map(invite => tableInviteMarkup(invite, esc, now)).join('')}</ul></section>`;
}
/** Waiting friend requests plus live invites: the side menu's Friends badge. */
export function socialCount(social) {
  return Math.max(0, Number(social?.requests) || 0) + (Array.isArray(social?.invites) ? social.invites.length : 0);
}
/**
 * Friends page. view: { status: 'loading'|'error'|'ready', data, error }; data is GET /api/friends.
 * me: your own account (its username is the one friends type). tableCode: your selected table, for Invite buttons.
 */
export function friendsPageMarkup(view, me, esc, { tableCode = '', now = Date.now() } = {}) {
  const form = `<form id="friend-add-form" class="friend-add" novalidate><label for="friend-username">Add a friend by username</label><div class="friend-add-row"><input id="friend-username" name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="25" placeholder="@username" aria-describedby="friend-add-hint friend-add-status" required><button type="submit" class="friend-add-send">Send</button></div><p id="friend-add-hint" class="friend-hint">Your username is <strong>@${esc(me?.username || '')}</strong>. Share it so friends can add you.</p><p id="friend-add-status" class="friend-status" role="status" aria-live="polite"></p></form>`;
  if (view.status === 'error') return `${form}<div class="friends-state" role="alert"><strong>Couldn’t load your friends</strong><p>${esc(view.error || 'Check your connection and try again.')}</p><button type="button" class="fg-outline" data-friends-retry>Try again</button></div>`;
  if (view.status !== 'ready' || !view.data) return `${form}<div class="friends-state" role="status" aria-live="polite"><span class="visually-hidden">Loading your friends…</span>${'<span class="leaderboard-skeleton" aria-hidden="true"></span>'.repeat(3)}</div>`;
  const { friends = [], requests = [], invites = [], people = [] } = view.data;
  const live = invites.filter(invite => Number(invite.expiresAt) > now);
  const invitesSection = live.length ? `<section class="friends-section" aria-labelledby="friends-invites-title"><h3 id="friends-invites-title">Table invites</h3><ul class="friends-list">${live.map(invite => tableInviteMarkup(invite, esc, now)).join('')}</ul></section>` : '';
  const requestsSection = requests.length ? `<section class="friends-section" aria-labelledby="friends-requests-title"><h3 id="friends-requests-title">Friend requests <span class="friends-count">${requests.length}</span></h3><ul class="friends-list">${requests.map(person => `<li class="friend-row" data-friend-request="${esc(person.username)}">${portrait(person, esc)}<span class="friend-name"><strong>${esc(person.name)}</strong><span>@${esc(person.username)}</span></span><span class="friend-actions"><button type="button" class="friend-accept" data-friend-accept="${esc(person.username)}">Accept</button><button type="button" class="friend-decline" data-friend-decline="${esc(person.username)}" aria-label="Decline ${esc(person.name)}’s request">Decline</button></span></li>`).join('')}</ul></section>` : '';
  const peopleSection = people.length ? `<section class="friends-section" aria-labelledby="friends-people-title"><h3 id="friends-people-title">Players <span class="friends-count">${people.length}</span></h3><ul class="friends-list">${people.map(person => `<li class="friend-row">${portrait(person, esc)}<span class="friend-name"><strong>${esc(person.name)}</strong></span><span class="friend-actions">${person.asked ? '<span class="friend-asked">Request sent</span>' : `<button type="button" class="friend-invite" data-friend-add="${esc(person.key)}" aria-label="Add ${esc(person.name)} as a friend">Add</button>`}</span></li>`).join('')}</ul></section>` : '';
  const online = friends.filter(friend => friend.presence === 'online').length;
  const list = friends.length
    ? `<ul class="friends-list">${friends.map(friend => `<li class="friend-row" data-friend="${esc(friend.username)}">${portrait(friend, esc)}<span class="friend-name"><strong>${esc(friend.name)}</strong><span>@${esc(friend.username)}</span>${presence(friend)}</span><span class="friend-actions">${tableCode ? `<button type="button" class="friend-invite" data-friend-invite="${esc(friend.username)}" aria-label="Invite ${esc(friend.name)} to your table">Invite</button>` : ''}<button type="button" class="friend-remove" data-friend-remove="${esc(friend.username)}" data-friend-name="${esc(friend.name)}" aria-label="Remove ${esc(friend.name)} from friends">Remove</button></span></li>`).join('')}</ul>`
    : '<div class="friends-state"><strong>No friends yet</strong><p>Add a player from the list below, or by username. When they accept, you’ll see when they’re online and can invite them to your table.</p></div>';
  return `${form}${invitesSection}${requestsSection}<section class="friends-section" aria-labelledby="friends-list-title"><h3 id="friends-list-title">Friends <span class="friends-count">${friends.length}</span>${friends.length ? `<small>${online} online</small>` : ''}</h3>${list}</section>${peopleSection}`;
}
/** Before the friends arrive, and when there are none: null once there is a list to show. */
function friendsNote(view, esc) {
  if (view.status === 'error') return `<p class="invite-friends-note" role="alert">${esc(view.error || 'Couldn’t load your friends.')}</p>`;
  if (view.status !== 'ready' || !view.data) return '<p class="invite-friends-note" role="status">Loading your friends…</p>';
  if (!view.data.friends?.length) return '<p class="invite-friends-note">Friends you add can join your table without a code. <button type="button" class="text-button" data-open-friends>Add friends</button></p>';
  return null;
}
/** The waiting room's and the Invite dialog's list. room: your table, to tell who is asked already or sits there. */
export function inviteFriendsMarkup(view, esc, room) {
  const code = room?.code, full = (room?.players?.length || 0) >= (room?.seats || 6);
  return friendsNote(view, esc) ?? `<ul class="friends-list invite-friends-list">${view.data.friends.map(friend => {
    const sent = !!friend.invited?.includes(code);
    return `<li class="friend-row">${portrait(friend, esc)}<span class="friend-name"><strong>${esc(friend.name)}</strong>${presence(friend)}</span><span class="friend-actions">${friend.seated?.includes(code) ? '<span class="friend-asked">At the table</span>' : `<button type="button" class="friend-invite" data-friend-invite="${esc(friend.username)}" aria-label="${sent ? 'Invited' : 'Invite'} ${esc(friend.name)}" ${sent || full ? 'disabled' : ''}>${sent ? 'Invited' : 'Invite'}</button>`}</span></li>`;
  }).join('')}</ul>`;
}
/** Create table: tick up to five friends; they are asked as soon as the table is made. */
export function pickFriendsMarkup(view, esc, picked = new Set()) {
  return friendsNote(view, esc) ?? `<ul class="friends-list invite-friends-list">${view.data.friends.map(friend => {
    const on = picked.has(friend.username);
    return `<li><label class="friend-row">${portrait(friend, esc)}<span class="friend-name"><strong>${esc(friend.name)}</strong>${presence(friend)}</span><input type="checkbox" data-pick-friend value="${esc(friend.username)}" ${on ? 'checked' : ''} ${!on && picked.size >= 5 ? 'disabled' : ''}></label></li>`;
  }).join('')}</ul>`;
}
/** The newest live invite that was not there before. known: the earlier ids, or null on the first look. */
export function freshInvite(invites, known, now = Date.now()) {
  return known === null ? null : invites.find(invite => !known.has(invite.id) && Number(invite.expiresAt) > now) || null;
}
export const inviteWords = (invite, now = Date.now()) => ({ title: `${invite.fromName} invited you to play`,
  text: `${tableModeLabel(invite)} table. You don’t need a code. The invite ends in ${minutesLeft(invite.expiresAt, now)} minutes.` });
