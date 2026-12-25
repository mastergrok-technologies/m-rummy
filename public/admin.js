/** The admin page: sign in, then messages, players, tables, settings, suggestions and the log. docs/ADMIN.md */
import { $, button, call, count, h, say, setCsrf, when } from './app/admin/core.js';
import { installLists, log, suggestions, tables } from './app/admin/lists.js';
import { installPlayers, player, players } from './app/admin/players.js';

const numbers = ['pointValue', 'turnSeconds', 'arrangeSeconds', 'signupPoints', 'dailyBonus', 'maxRooms'], switches = ['newTables', 'quickPlay', 'signups'];
let tab = 'messages', chosen = null;

function row(notice, showing) {
  const live = notice.id === showing;
  return h('li', {}, h('strong', {}, notice.title), h('p', {}, notice.body), h('small', {}, `${when(notice.time)}, ${notice.phones} ${notice.phones === 1 ? 'phone' : 'phones'}${live ? '. Showing on the website now' : ''}`),
    live && button('Remove from the website', event => act(event.currentTarget, { action: 'removeNotice' }, 'Removed from the website. Phones keep the alert they received.')));
}
function show(view, fill = true) {
  if (!view.signedIn) chosen = null;
  setCsrf(view.csrf); $('#login').hidden = view.signedIn; $('#portal').hidden = $('#logout').hidden = !view.signedIn;
  if (!view.signedIn) return;
  for (const el of document.querySelectorAll('[data-count]')) el.textContent = count(view.counts[el.dataset.count]);
  $('#reach').textContent = `Players see it on the website’s home page for three days.${view.alerts ? ` Phones with alerts on (${view.counts.phones} now) get it as a notification.` : ' Phone alerts are not set up on the server, so phones will not get it.'}`;
  $('#sent').hidden = !view.notices.length; $('#notices').replaceChildren(...view.notices.map(notice => row(notice, view.showing)));
  if (fill) for (const [name, value] of Object.entries(view.settings)) { const input = $('#settings').elements[name]; if (input.type === 'checkbox') input.checked = value; else input.value = value; }
}
function failed(error) { if (error.signedOut) show({ signedIn: false }); say(error.message, true); }
/** Loads what the open tab lists. */
async function load() {
  for (const link of document.querySelectorAll('[data-tab]')) link.setAttribute('aria-current', link.dataset.tab === tab ? 'page' : 'false');
  for (const page of document.querySelectorAll('[data-page]')) page.hidden = page.dataset.page !== tab;
  $('#player').hidden = !chosen; $('#players-all').hidden = !!chosen;
  try {
    if (tab === 'players') await (chosen ? player(chosen, act, () => { chosen = null; load(); }) : players(openPlayer));
    else if (tab === 'tables') await tables(act, openPlayer);
    else if (tab === 'suggestions') await suggestions(act, openPlayer);
    else if (tab === 'log') await log();
  } catch (error) { failed(error); }
}
function openPlayer(username) { tab = 'players'; chosen = username; say(''); load(); scrollTo(0, 0); }
async function act(pressed, input, done) {
  pressed.disabled = true; say('');
  try {
    show(await call(input), ['login', 'settings'].includes(input.action));
    if (input.action === 'deletePlayer') chosen = null;
    await load(); say(done); return true;
  } catch (error) { failed(error); return false; }
  finally { pressed.disabled = false; }
}
function on(id, input, done, reset = true) {
  $(id).addEventListener('submit', async event => { event.preventDefault(); const form = event.target; if (await act(form.querySelector(':scope > button'), input(form.elements), done) && reset) form.reset(); });
}
on('#login', form => ({ action: 'login', username: form.username.value, password: form.password.value }), '');
on('#notify', form => ({ action: 'notify', title: form.title.value, body: form.body.value }), 'Your message is on its way to all players.');
on('#settings', form => ({ action: 'settings', settings: { ...Object.fromEntries(switches.map(name => [name, form[name].checked])), ...Object.fromEntries(numbers.map(name => [name, Number(form[name].value)])) } }), 'Settings saved.', false);
on('#password', form => ({ action: 'password', password: form.password.value, newPassword: form.newPassword.value }), 'Password changed. Other devices are signed out.');
$('#logout').addEventListener('click', event => act(event.target, { action: 'logout' }, 'You are signed out.'));
for (const link of document.querySelectorAll('[data-tab]')) link.addEventListener('click', () => { tab = link.dataset.tab; chosen = null; say(''); load(); });
installPlayers(load); installLists(load);
call().then(view => { show(view); load(); }).catch(error => { show({ signedIn: false }); say(error.message, true); });
