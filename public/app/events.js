/** Click, keyboard and form handling on the main view. */
import { modeFromKey, normalizeMode } from '../ui/game-modes.js';
import { dropConsequence, leaveConsequence, gameplayGuidance, watching } from '../board-state.js';
import { inviteMarkup } from '../ui/table-flows.js';
import { scoreSummary } from '../ui/score-summary.js';
import { accountValidation } from '../ui/account.js';
import { S, app, authIdentity, card, chatAttention, enterTableFullscreen, esc, exitTableFullscreen, label, request, saveGroups, tableUi, toast } from './core.js';
import { action, poll, setConnection, submitCards, syncControls, voiceCommand } from './sync.js';
import { sendChat, showGamePanel, showTutorial } from './panels.js';
import { authError, changeAuthMode, openProfile, syncAuthControls } from './account.js';
import { confirm, renderRoom, restoreTables, syncFlowControls } from './table.js';
import { accept, landing, setAccount } from './home.js';
import { discardCard, drawCard } from './card-motion.js';
import { loadInviteFriends } from './invites.js';

/** The device's own share sheet (WhatsApp, Messages…); browsers without one copy the text instead. */
async function shareScores() {
  const text = scoreSummary(S.state);
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Points copied. Paste them into any chat.', false, true); }
  } catch (error) { if (error.name !== 'AbortError') toast('Sharing is not available in this browser.', true); }
}
// Invite, How to play, Learn rummy, My account and Leave: from the table chrome between rounds, from the Settings sheet during play.
export function tableTool(name) {
  if (!S.state) return;
  if (name === 'invite') {
    S.inviteEpoch++; document.querySelector('#invite-content').innerHTML = (S.account ? '<section class="invite-friends" aria-labelledby="invite-friends-title"><h3 id="invite-friends-title">Invite a friend</h3><div id="invite-friends-list" data-invite-friends="table"></div></section>' : '') + inviteMarkup(S.state,location.origin,esc);
    if (S.account) loadInviteFriends();
    document.querySelector('#invite-dialog').showModal(); syncFlowControls();
  } else if (name === 'rules') document.querySelector('#rules-dialog').showModal();
  else if (name === 'tutorial') showTutorial();
  else if (name === 'account') { if (S.account) openProfile('account'); }
  else if (name === 'leave') {
    if (S.busy || S.connection !== 'connected') return;
    confirm('Leave the table?', leaveConsequence(S.state), () => action('leave'), 'leave');
  }
}
export function confirmDeclare() {
  const cardId = [...S.selected][0];
  confirm('Ready to show your hand?', 'Your selected card is the final discard. We’ll check the other 13 for two sequences, one pure, and valid groups throughout.', () => action('declare', { cardId }), 'declare', cardId);
}
// A card dropped on Declare becomes your one selected card, then the usual declaration confirm opens.
export function showFromDrop(cardId) {
  S.selected = new Set([cardId]); renderRoom();
  const zone = app.querySelector('.show-zone[data-action="show"]');
  if (!zone || zone.disabled) return;
  const me = S.state.players.find(p => p.id === S.state.me);
  const ready = S.state.status === 'playing' && S.state.turn === S.state.me && !me?.dropped && S.state.phase === 'discard' && S.state.hand.length === 14 && gameplayGuidance(S.state, S.selected).canDiscard;
  if (ready) confirmDeclare();
  else toast(zone.title || 'Show is available on your turn.', true);
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  app.addEventListener('click', async event => {
    // Guests never tap Deal (polling turns their table to play), so their first table tap asks instead.
    if (!S.fullscreenOffered && app.classList.contains('gameplay-page') && !event.target.closest('[data-home], [data-results-home], [data-switch-table], [data-action="leave"], [data-voice]')) enterTableFullscreen();
    const target = event.target.closest('button'); if (!target || target.disabled) return;
    if (target.id === 'connection-retry') { if (!S.busy && !S.polling && S.connection !== 'connected') poll(); return; }
    if (target.dataset.panel) { showGamePanel(target.dataset.panel); return; }
    if (target.dataset.voice) { voiceCommand(target.dataset.voice); return; }
    if (target.dataset.botLevel) {
      S.botLevel = ['easy', 'medium', 'hard'].includes(target.dataset.botLevel) ? target.dataset.botLevel : 'medium';
      try { localStorage.setItem('mr-bot-level', S.botLevel); } catch { /* Optional preference. */ }
      for (const button of app.querySelectorAll('[data-bot-level]')) button.setAttribute('aria-pressed', String(button.dataset.botLevel === S.botLevel));
      return;
    }
    if (target.dataset.authMode) { changeAuthMode(target.dataset.authMode); return; }
    if (target.dataset.passwordToggle) {
      const input = document.getElementById(target.dataset.passwordToggle), visible = input.type === 'password';
      input.type = visible ? 'text' : 'password'; target.setAttribute('aria-pressed',String(visible));
      target.textContent = visible ? 'Hide' : 'Show'; target.setAttribute('aria-label',`${visible?'Hide':'Show'} ${input.id==='account-confirm'?'confirmation password':'password'}`); return;
    }
    if (target.dataset.mode) { S.mode = target.dataset.mode; landing(); return; }
    if (target.dataset.card) {
      const id = target.dataset.card; S.selected.has(id) ? S.selected.delete(id) : S.selected.add(id);
      renderRoom(); document.querySelector(`[data-card="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); return;
    }
    if (target.dataset.ungroup !== undefined) { S.groups.splice(Number(target.dataset.ungroup), 1); saveGroups(); renderRoom(); return; }
    if (target.dataset.remove) return action('removeBot', { playerId: target.dataset.remove });
    if (target.dataset.roomMode) return action('setMode', modeFromKey(target.dataset.roomMode, { mode: S.state.mode, target: S.state.target }));
    if (target.dataset.roomDeals) return action('setMode', normalizeMode('deals', target.dataset.roomDeals));
    if (target.dataset.draw) return drawCard(target);
    switch (target.dataset.action) {
      case 'invite': case 'rules': case 'tutorial': case 'leave': tableTool(target.dataset.action); break;
      case 'share-scores': return shareScores();
      case 'show-results': document.querySelector('.results')?.scrollIntoView({block:'start',behavior:'auto'}); document.querySelector('#round-results-title')?.focus({preventScroll:true}); break;
      case 'show-hand': document.querySelector('#player-hand-panel')?.scrollIntoView({ block: 'start', behavior: 'auto' }); document.querySelector('#player-hand-title')?.focus({ preventScroll: true }); break;
      case 'sort': {
        const sorted = [...S.state.hand].sort((a, b) => ['S', 'H', 'C', 'D', 'J'].indexOf(a.suit) - ['S', 'H', 'C', 'D', 'J'].indexOf(b.suit) || a.rank - b.rank);
        S.groups = [{ ids: sorted.map(c => c.id), title: 'Sorted by suit' }]; S.looseOrder = []; S.selected.clear(); saveGroups(); renderRoom(); break;
      }
      case 'group': {
        if (S.selected.size < 2) break;
        S.groups = S.groups.map(g => ({ ...g, title: 'Group', ids: g.ids.filter(id => !S.selected.has(id)) })).filter(g => g.ids.length);
        S.groups.push({ title: 'Your group', ids: [...S.selected] }); S.selected.clear(); saveGroups(); renderRoom(); break;
      }
      case 'drop': confirm('Sit this round out?', dropConsequence(S.state), () => action('drop'), 'drop'); break;
      case 'leave':
        confirm('Leave the table?', leaveConsequence(S.state), () => action('leave'), 'leave');
        break;
      case 'refresh': if (!S.polling && !S.busy) poll(); break;
      case 'show':
        // The Declare place is inert until you can declare; tapping it then says why.
        if (target.getAttribute('aria-disabled') === 'true') { toast(target.title, true); break; }
        // falls through: the same declaration flow as the Declare button.
      case 'declare': confirmDeclare(); break;
      case 'discard-zone':
        if (target.getAttribute('aria-disabled') === 'true') { toast(target.title, true); break; }
        // falls through: the same discard as the Discard button.
      case 'discard': await discardCard([...S.selected][0]); break;
      case 'arrange': await action('arrange'); break;
      case 'submit': await submitCards(); break;
      case 'watch': S.watching = watching(S.state, S.watching).next?.id || ''; S.selected.clear(); renderRoom(); break;
      case 'newGame': await action('newGame'); break;
      case 'start': if (!S.state.kind) enterTableFullscreen(); await action('start'); break;
      case 'addBot': await action('addBot', { level: S.botLevel }); break;
    }
  });
  app.addEventListener('keydown', event => {
    if (!event.target.matches('[data-auth-mode]') || S.authBusy) return;
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault(); changeAuthMode(event.key === 'Home' ? 'register' : event.key === 'End' ? 'login' : S.authMode === 'register' ? 'login' : 'register');
  });
  app.addEventListener('invalid', event => {
    if (event.target.closest('#auth-form') && event.target === event.target.form.querySelector(':invalid')) authError(event.target.validationMessage,event.target.id);
  }, true);
  app.addEventListener('input', event => {
    if (!event.target.closest('#auth-form')) return;
    event.target.removeAttribute('aria-invalid');
    document.querySelector('#auth-error').textContent = '';
    const match = document.querySelector('#account-password-match');
    if (match) { const confirm = document.querySelector('#account-confirm').value; match.textContent = confirm ? confirm === document.querySelector('#account-password').value ? 'Passwords match.' : 'Passwords do not match yet.' : ''; }
  });
  app.addEventListener('submit', async event => {
    event.preventDefault();
    if (event.target.id === 'auth-form') {
      if (S.authBusy) return;
      const data = Object.fromEntries(new FormData(event.target));
      const validation = accountValidation(data, S.authMode === 'register');
      if (validation) { authError(validation.message,validation.field); return; }
      document.querySelector('#auth-error').textContent = '';
      const submittedMode = S.authMode;
      delete data.confirmPassword;
      S.tableEpoch++; S.authBusy = true; S.busy = true; syncAuthControls();
      const button = event.target.querySelector('[type="submit"]'); button.disabled = true;
      const text = button.textContent; button.textContent = S.authMode === 'register' ? 'Creating your profile…' : 'Signing you in…';
      try {
        S.session = await request(S.authMode === 'register' ? '/api/register' : '/api/login', data);
        authIdentity.name = ''; authIdentity.username = '';
        for (const input of event.target.querySelectorAll('[name=password], [name=confirmPassword]')) { input.value = ''; input.type = 'password'; }
        setAccount(S.session.account); S.lastCode = ''; S.state = null; S.selected.clear(); S.groups = []; S.looseOrder = [];
        S.tables = []; tableUi.clear(); chatAttention.clear(); await restoreTables(); setConnection('connected');
        toast(submittedMode === 'register' ? 'Welcome! Your free play points are saved to your profile.' : 'Welcome back. Your profile and points are restored.');
      } catch (e) {
        if (document.querySelector('#auth-form') === event.target) {
          authError(e.message);
          for (const toggle of event.target.querySelectorAll('[data-password-toggle]')) {
            const input = document.getElementById(toggle.dataset.passwordToggle); input.type = 'password'; toggle.textContent = 'Show'; toggle.setAttribute('aria-pressed','false'); toggle.setAttribute('aria-label',`Show ${input.id==='account-confirm'?'confirmation password':'password'}`);
          }
          button.textContent = text;
        }
        toast(e.message, true);
      }
      finally { S.authBusy = false; S.busy = false; syncControls(); }
      return;
    }
    if (event.target.id === 'chat-form') {
      await sendChat('chat-input');
      return;
    }
    if (event.target.id !== 'entry-form' || S.busy) return;
    S.tableEpoch++; S.busy = true;
    const button = event.target.querySelector('[type="submit"]'); button.disabled = true; button.textContent = 'Setting your seat…';
    const data = Object.fromEntries(new FormData(event.target));
    if (S.mode === 'join') enterTableFullscreen();
    else S.fullscreenOffered = false;
    try {
      const result = await request(S.mode === 'create' ? '/api/create' : '/api/join', data);
      localStorage.setItem('mr-name', data.name); history.replaceState({}, '', `/?room=${result.code}`); accept(result); setConnection('connected');
    } catch (e) { if (!S.state) exitTableFullscreen(); toast(e.message, true); button.disabled = false; button.textContent = S.mode === 'create' ? 'Create your table ↗' : 'Take your seat ↗'; }
    finally { S.busy = false; syncControls(); }
  });
}
