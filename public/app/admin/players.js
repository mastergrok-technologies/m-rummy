/** The Players tab: search, and one player's page with everything an admin can do for them. */
import { $, ask, button, call, count, empty, h, when } from './core.js';

const kinds = { signup: 'Welcome points', daily: 'Daily bonus', win: 'Won', loss: 'Lost', admin: 'Admin' };
let search = '', offset = 0;

export async function players(open) {
  const { players: list, total } = await call(null, { view: 'players', q: search, offset });
  $('#players-found').textContent = total === 1 ? '1 player' : `${count(total)} players`;
  $('#players-list').replaceChildren(...list.map(player => h('li', {}, h('button', { type: 'button', className: 'row', onclick: () => open(player.username) },
    h('span', {}, h('strong', {}, player.name), h('small', {}, `@${player.username}${player.blocked ? ', blocked' : player.online ? ', online' : ''}`)), h('span', { className: 'figure' }, count(player.points))))), ...(list.length ? [] : [empty('Nobody matches that.')]));
  $('#players-older').hidden = offset + list.length >= total; $('#players-newer').hidden = offset === 0;
}
export function installPlayers(refresh) {
  $('#players-search').addEventListener('submit', event => { event.preventDefault(); search = event.target.elements.q.value; offset = 0; refresh(); });
  $('#players-older').addEventListener('click', () => { offset += 25; refresh(); });
  $('#players-newer').addEventListener('click', () => { offset = Math.max(0, offset - 25); refresh(); });
}
/** act(button, input, message) sends one action and shows the page again. */
export async function player(username, act, back) {
  const { player: one } = await call(null, { view: 'player', username }), who = one.name;
  const go = (input, done, title, text, yes) => async event => { const pressed = event.currentTarget; if (title && !await ask(title, text, yes)) return; act(pressed, { username, ...input }, done); };
  const form = (title, note, fields, label, input, done) => h('form', { className: 'panel', onsubmit: event => { event.preventDefault(); act(event.target.querySelector(':scope > button'), { username, ...input(event.target.elements) }, done); } }, h('h3', {}, title), note && h('p', {}, note), ...fields, h('button', {}, label));
  const field = (label, props) => h('label', {}, label, h('input', { required: true, autocomplete: 'off', ...props }));
  $('#player').replaceChildren(
    button('← All players', back), h('h2', {}, who),
    h('p', {}, `@${one.username}${one.blocked ? ', blocked' : one.online ? ', online now' : ''}. Joined ${when(one.createdAt)}.`),
    h('dl', { className: 'counts' }, ...[['Play points', one.points], ['Wins', one.wins], ['Rounds', one.roundsPlayed], ['Friends', one.friends]].map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, count(value))))),
    ...one.tables.map(code => h('p', { className: 'line' }, `At table ${code}`, button('Remove from the table', go({ action: 'unseat', code }, `${who} was removed from table ${code}.`, `Remove ${who} from table ${code}?`, 'A round in progress costs them the same as leaving by themselves.', 'Remove')))),
    form('Play points', null, [field('Points to add, or minus to take away', { name: 'amount', type: 'number', step: 1, min: -100000, max: 100000 }), field('Reason, shown to the player', { name: 'note', maxLength: 80 })], 'Change points', form => ({ action: 'points', amount: Number(form.amount.value), note: form.note.value }), `${who}’s points were changed.`),
    form('New password', 'For a player who forgot theirs. Tell them the new one yourself. They are signed out everywhere.', [field('New password, 10 characters or more', { name: 'password', minLength: 10, maxLength: 128 })], 'Set password', form => ({ action: 'resetPassword', password: form.password.value }), `${who} has a new password.`),
    form('Player name', null, [field('Name other players see', { name: 'name', value: who, minLength: 2, maxLength: 24 })], 'Change name', form => ({ action: 'rename', name: form.name.value }), 'The name was changed.'),
    h('section', { className: 'panel' }, h('h3', {}, 'Account'), h('div', { className: 'buttons' },
      button('Sign out everywhere', go({ action: 'signOut' }, `${who} was signed out.`), 'plain'),
      one.blocked ? button('Unblock', go({ action: 'unblock' }, `${who} can sign in again.`), 'plain') : button('Block', go({ action: 'block' }, `${who} is blocked.`, `Block ${who}?`, 'They are signed out, leave their table and cannot sign in until you unblock them.', 'Block'), 'danger'),
      button('Delete player', go({ action: 'deletePlayer' }, `${who} was deleted.`, `Delete ${who} for good?`, 'Their account, points and history are removed. This cannot be undone.', 'Delete'), 'danger'))),
    h('section', { className: 'panel' }, h('h3', {}, 'Latest points'), one.events.length ? h('ul', { className: 'list' }, ...one.events.map(event => h('li', { className: 'row' }, h('span', {}, h('strong', {}, kinds[event.type] || event.type), h('small', {}, `${when(event.time)}${event.note ? `. ${event.note}` : ''}`)), h('span', { className: 'figure' }, `${event.amount > 0 ? '+' : ''}${count(event.amount)}`)))) : empty('Nothing yet.')));
}
