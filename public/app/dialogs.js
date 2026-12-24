/** Shared dialog behaviour: focus trapping, close buttons, confirmations and the invite dialog's copy buttons. */
import { confirmationProblem, setupSummary } from '../ui/table-flows.js';
import { S } from './core.js';
import { confirm, syncFlowControls } from './table.js';

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const controls = [...dialog.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
      if (!controls.length) { event.preventDefault(); return; }
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement))) { event.preventDefault(); first.focus(); }
    });
    const title = dialog.querySelector('h2');
    if (title) { title.id ||= `${dialog.id}-title`; dialog.setAttribute('aria-labelledby', title.id); }
    let opener;
    dialog.addEventListener('close', () => {
      if (document.querySelector('dialog[open]')) return;
      if (opener?.isConnected) opener.focus();
      else if (S.state) document.querySelector('[data-panel="' + (opener?.dataset.panel || 'hand') + '"]')?.focus();
    });
    dialog.addEventListener('beforetoggle', event => { if (event.newState === 'open') opener = document.activeElement; });
  });
  document.addEventListener('click', event => { const button = event.target.closest('[data-close]'); if (button) document.getElementById(button.dataset.close).close(); });
  document.querySelector('#confirm-yes').addEventListener('click', () => {
    if (S.busy || S.connection !== 'connected' || confirmationProblem(S.confirmIntent,S.state)) { syncFlowControls(); return; }
    const next = S.confirmAction; S.confirmAction = null; S.confirmIntent = null;
    document.querySelector('#confirm-dialog').close(); next?.();
  });
  document.querySelector('#confirm-dialog').addEventListener('close', () => { S.confirmAction = null; S.confirmIntent = null; });
  document.querySelector('#invite-dialog').addEventListener('close', () => { S.inviteEpoch++; });
  document.querySelector('#invite-dialog').addEventListener('click', async event => {
    const button = event.target.closest('#copy-invite, #copy-invite-code'); if (!button || button.disabled) return;
    const epoch = S.inviteEpoch;
    const codeOnly = button.id === 'copy-invite-code', input = document.querySelector(codeOnly ? '#invite-code-value' : '#invite-url');
    const text = input.value;
    for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = true;
    try {
      await navigator.clipboard.writeText(text);
      if (epoch === S.inviteEpoch) document.querySelector('#invite-status').textContent = codeOnly ? 'Room code copied. Share it with the room password separately, if required.' : 'Invite link copied. You can now paste it into a private message.';
    } catch {
      if (epoch === S.inviteEpoch) {
        input.focus(); input.select();
        document.querySelector('#invite-status').textContent = 'Automatic copy is unavailable. The text is selected; use your device’s Copy command.';
      }
    } finally {
      if (epoch === S.inviteEpoch) for (const copy of document.querySelectorAll('.invite-copy-actions button')) copy.disabled = false;
    }
  });
  document.querySelector('#new-table-password').addEventListener('input', () => { document.querySelector('#table-setup-access').textContent = setupSummary(!!document.querySelector('#new-table-password').value); });
  document.querySelector('#table-password-toggle').addEventListener('click', event => {
    const input = document.querySelector('#new-table-password'), show = input.type === 'password'; input.type = show ? 'text' : 'password';
    event.currentTarget.textContent = show ? 'Hide password' : 'Show password'; event.currentTarget.setAttribute('aria-pressed',String(show));
  });
}
