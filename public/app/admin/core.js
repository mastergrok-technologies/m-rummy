/** Shared by the admin page's modules: requests, messages, safe elements and confirmations. */
export const $ = selector => document.querySelector(selector);
let csrf = '';
export const setCsrf = value => { csrf = value || ''; };
export function say(text, error = false) { const el = $('#status'); el.textContent = text; el.className = `status${error ? ' error' : ''}`; el.hidden = !text; if (text) el.scrollIntoView({ block: 'nearest' }); }
/** Element with text children only ever set as text, never as markup. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) if (key.startsWith('on')) el.addEventListener(key.slice(2), value); else if (key in el) el[key] = value; else el.setAttribute(key, value);
  el.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false)); return el;
}
export const when = time => new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export const count = value => Number(value).toLocaleString();
export async function call(input, query = {}) {
  const search = new URLSearchParams(query).toString();
  const response = await fetch(`/api/admin${search ? `?${search}` : ''}`, { method: input ? 'POST' : 'GET', cache: 'no-store', headers: input ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {}, body: input && JSON.stringify(input) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(body.error || 'The server did not answer. Try again.'); error.signedOut = response.status === 401 && input?.action !== 'login'; throw error; }
  return body;
}
/** Asks before anything that cannot be undone. */
export function ask(title, text, yes) {
  const dialog = $('#ask'); $('#ask-title').textContent = title; $('#ask-text').textContent = text; $('#ask-yes').textContent = yes;
  dialog.returnValue = ''; dialog.showModal();
  return new Promise(done => dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true }));
}
export const button = (text, onclick, kind = 'quiet') => h('button', { type: 'button', className: kind, onclick }, text);
export const empty = text => h('p', { className: 'empty' }, text);
