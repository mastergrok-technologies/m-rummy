/** Change password and Delete account: the two sheets' forms. Markup is in ui/account-pages.js, opening them in app/account.js. */
import { passwordProblem } from '../ui/account-pages.js';
import { S, request, toast } from './core.js';
import { showSignedOut } from './account.js';
import { setConnection, syncControls } from './sync.js';

const forms = {
  'password-form': {
    pending: 'Saving password…', problem: passwordProblem,
    send: ({ currentPassword, newPassword }) => request('/api/password', { currentPassword, newPassword }),
    done(session) {
      S.session = session; // A fresh session came back, with a new request token.
      document.querySelector('#account-pages-dialog').close();
      toast('Password changed. Your other devices are signed out.', false, true);
    },
  },
  'delete-account-form': {
    pending: 'Deleting your account…', problem: () => '',
    send: ({ currentPassword }) => request('/api/deleteaccount', { currentPassword, confirm: true }),
    done(session) {
      S.session = session; S.voice?.leave()?.catch?.(() => { /* The server already took you out of the call. */ });
      showSignedOut('register', 'Your account is deleted.');
    },
  },
};
/** Shows or hides what is typed in one password field. */
function showPassword(button, visible) {
  document.getElementById(button.dataset.passwordToggle).type = visible ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(visible)); button.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} password`); button.textContent = visible ? 'Hide' : 'Show';
}
export function install() {
  document.querySelector('#account-pages-dialog').addEventListener('click', event => {
    const button = event.target.closest('[data-password-toggle]'); if (button) showPassword(button, button.getAttribute('aria-pressed') !== 'true');
  });
  document.querySelector('#account-pages-dialog').addEventListener('submit', async event => {
    const form = forms[event.target.id]; if (!form) return;
    event.preventDefault(); if (S.busy || !S.account || S.connection !== 'connected') return;
    const input = Object.fromEntries(new FormData(event.target)), status = document.querySelector('#account-page-status'), epoch = S.accountPageEpoch;
    const problem = form.problem(input);
    if (problem) { status.textContent = problem; return; }
    let result = null;
    S.tableEpoch++; S.busy = true; syncControls(); status.textContent = form.pending;
    try { result = await form.send(input); }
    catch (e) {
      if (!e.status || e.status >= 500) setConnection('reconnecting');
      if (epoch === S.accountPageEpoch) status.textContent = e.message;
    } finally {
      for (const button of event.target.querySelectorAll('[data-password-toggle]')) { showPassword(button, false); document.getElementById(button.dataset.passwordToggle).value = ''; }
      S.tableEpoch++; S.busy = false; syncControls();
    }
    if (result) form.done(result);
  });
}
