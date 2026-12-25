/** The admin page: sign in, message every player, change settings. docs/ADMIN.md */
const $ = selector => document.querySelector(selector);
let csrf = '';

function say(text, error = false) { const el = $('#status'); el.textContent = text; el.className = `status${error ? ' error' : ''}`; el.hidden = !text; if (text) el.scrollIntoView({ block: 'nearest' }); }
async function send(input) {
  const response = await fetch('/api/admin', { method: input ? 'POST' : 'GET', cache: 'no-store', headers: input ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {}, body: input && JSON.stringify(input) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { if (response.status === 401 && input?.action !== 'login') show({ signedIn: false }); throw new Error(body.error || 'The server did not answer. Try again.'); }
  return body;
}
/** Server text only ever goes in as text, never as markup. */
function row(notice, showing) {
  const item = document.createElement('li'), title = document.createElement('strong'), text = document.createElement('p'), when = document.createElement('small');
  title.textContent = notice.title; text.textContent = notice.body;
  when.textContent = `${new Date(notice.time).toLocaleString()}, ${notice.phones} ${notice.phones === 1 ? 'phone' : 'phones'}${notice.id === showing ? '. Showing on the website now' : ''}`;
  item.append(title, text, when);
  if (notice.id === showing) { const button = document.createElement('button'); button.type = 'button'; button.className = 'quiet'; button.textContent = 'Remove from the website'; button.addEventListener('click', () => run(button, { action: 'removeNotice' }, 'Removed from the website. Phones keep the alert they received.')); item.append(button); }
  return item;
}
function show(view, fill = true) {
  csrf = view.csrf || ''; $('#login').hidden = view.signedIn; $('#portal').hidden = $('#logout').hidden = !view.signedIn;
  if (!view.signedIn) return;
  for (const el of document.querySelectorAll('[data-count]')) el.textContent = view.counts[el.dataset.count].toLocaleString();
  $('#reach').textContent = `Players see it on the website’s home page for three days.${view.alerts ? ` Phones with alerts on (${view.counts.phones} now) get it as a notification.` : ' Phone alerts are not set up on the server, so phones will not get it.'}`;
  $('#sent').hidden = !view.notices.length; $('#notices').replaceChildren(...view.notices.map(notice => row(notice, view.showing)));
  if (fill) for (const [name, value] of Object.entries(view.settings)) { const input = $('#settings').elements[name]; if (input.type === 'checkbox') input.checked = value; else input.value = value; }
}
async function run(button, input, done) {
  button.disabled = true; say('');
  try { show(await send(input), ['login', 'settings'].includes(input.action)); say(done); return true; }
  catch (error) { say(error.message, true); return false; }
  finally { button.disabled = false; }
}
function on(id, input, done, reset = true) {
  $(id).addEventListener('submit', async event => { event.preventDefault(); const form = event.target; if (await run(form.querySelector(':scope > button'), input(form.elements), done) && reset) form.reset(); });
}
on('#login', form => ({ action: 'login', username: form.username.value, password: form.password.value }), '');
on('#notify', form => ({ action: 'notify', title: form.title.value, body: form.body.value }), 'Your message is on its way to all players.');
on('#settings', form => ({ action: 'settings', settings: { newTables: form.newTables.checked, quickPlay: form.quickPlay.checked, signups: form.signups.checked, pointValue: Number(form.pointValue.value), maxRooms: Number(form.maxRooms.value) } }), 'Settings saved.', false);
on('#password', form => ({ action: 'password', password: form.password.value, newPassword: form.newPassword.value }), 'Password changed. Other devices are signed out.');
$('#logout').addEventListener('click', event => run(event.target, { action: 'logout' }, 'You are signed out.'));
send().then(show).catch(error => { show({ signedIn: false }); say(error.message, true); });
