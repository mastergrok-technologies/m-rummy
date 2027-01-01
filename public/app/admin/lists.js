/** The Tables, Suggestions and Log tabs. */
import { modeLabel } from '../../ui/game-modes.js';
import { $, ask, button, call, count, empty, h, when } from './core.js';

const states = { lobby: 'Waiting to start', playing: 'Playing', finished: 'Between rounds' }, kinds = { idea: 'Idea', issue: 'Problem', other: 'Other' };
export async function tables(act, openPlayer) {
  const { tables: list } = await call(null, { view: 'tables' });
  $('#tables-list').replaceChildren(...list.map(table => h('section', { className: 'panel' },
    h('h3', {}, `Table ${table.code}`), h('p', {}, `${table.game || modeLabel(table.mode, table.target)}${table.quick ? ', Quick Play' : ''}. ${states[table.status] || table.status}${table.round ? `, round ${table.round}` : ''}. Last move ${when(table.updatedAt)}.`),
    h('ul', { className: 'list' }, ...table.players.map(seat => h('li', { className: 'row' }, h('span', {}, seat.username ? button(seat.name, () => openPlayer(seat.username)) : h('strong', {}, seat.name), h('small', {}, seat.bot ? 'Bot' : seat.host ? 'Host' : '')), h('span', { className: 'figure' }, `${count(seat.total)} penalty`)))),
    button('Close this table', async event => { const pressed = event.currentTarget; if (await ask(`Close table ${table.code}?`, 'The game stops for everyone at it. No play points move for a round in progress.', 'Close table')) act(pressed, { action: 'closeTable', code: table.code }, `Table ${table.code} is closed.`); }, 'danger'))), ...(list.length ? [] : [empty('No tables are open.')]));
}
let offset = 0;
export function installLists(refresh) {
  $('#suggestions-older').addEventListener('click', () => { offset += 25; refresh(); });
  $('#suggestions-newer').addEventListener('click', () => { offset = Math.max(0, offset - 25); refresh(); });
}
export async function suggestions(act, openPlayer) {
  const { suggestions: list, total } = await call(null, { view: 'suggestions', offset });
  $('#suggestions-list').replaceChildren(...list.map(one => h('section', { className: `panel${one.done ? ' done' : ''}` },
    h('p', {}, h('strong', {}, kinds[one.category] || one.category), one.done ? ', done' : ''), h('p', { className: 'words' }, one.message), h('p', {}, one.username ? button(one.name, () => openPlayer(one.username)) : one.name, h('small', {}, ` ${when(one.time)}`)),
    h('div', { className: 'buttons' }, button(one.done ? 'Reopen' : 'Mark as done', event => act(event.currentTarget, { action: 'suggestionDone', id: one.id, done: !one.done }, one.done ? 'Reopened.' : 'Marked as done.'), 'plain'),
      button('Delete', async event => { const pressed = event.currentTarget; if (await ask('Delete this suggestion?', 'This cannot be undone.', 'Delete')) act(pressed, { action: 'deleteSuggestion', id: one.id }, 'The suggestion was deleted.'); }, 'danger')))), ...(list.length ? [] : [empty('No suggestions yet.')]));
  $('#suggestions-older').hidden = offset + list.length >= total; $('#suggestions-newer').hidden = offset === 0;
}
export async function log() {
  const { log: list } = await call(null, { view: 'log' });
  $('#log-list').replaceChildren(...list.map(line => h('li', {}, h('span', {}, line.text), h('small', {}, when(line.time)))), ...(list.length ? [] : [empty('Nothing yet.')]));
}
