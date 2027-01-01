/** The table's dialog panels (hand, declaration, standings, chat, settings, information, last deal) and the tutorial. */
import { tutorialSteps } from '../tutorial.js';
import { tutorialPracticeMarkup, tutorialTopicsMarkup } from '../ui/tutorial.js';
import { chatPanelMarkup } from '../ui/panels/chat.js';
import { handPanelMarkup } from '../ui/panels/hand.js';
import { standingsPanelMarkup } from '../ui/panels/standings.js';
import { informationPanelMarkup } from '../ui/panels/information.js';
import { settingsPanelMarkup } from '../ui/panels/settings.js';
import { feedbackPreferences } from '../board-state.js';
import { canVibrate } from '../sound.js';
import { lastDealPanelMarkup } from '../ui/panels/last-deal.js';
import { bestDeclarationPanelMarkup, declarationPanelMarkup } from '../ui/panels/declaration.js';
import { S, app, applyPreferences, card, chatAttention, chatEmojis, chatReplies, esc, exitTableFullscreen, label, number, ranks, sound, suits, toast, tutorialAnswers } from './core.js';
import { markChatRead, seatAvatar, syncChatIndicators, updateClock } from './table.js';
import { tableTool } from './events.js';
import { action, syncControls } from './sync.js';
import { showHome } from './home.js';

export function showTutorial(start = 0) {
  S.tutorialIndex = Number.isInteger(start) && tutorialSteps[start] ? start : 0; tutorialAnswers.clear(); renderTutorial();
  document.querySelector('#rules-dialog').close();
  document.querySelector('#tutorial-dialog').showModal();
}
export function renderTutorial() {
  const step = tutorialSteps[S.tutorialIndex];
  document.querySelector('#tutorial-topics').innerHTML = tutorialTopicsMarkup(S.tutorialIndex, esc);
  document.querySelector('#tutorial-practice').innerHTML = tutorialPracticeMarkup(S.tutorialIndex, tutorialAnswers.get(S.tutorialIndex), esc);
  document.querySelector('#tutorial-live-note').textContent = S.tables.some(table => table.status === 'playing') ? 'Your game stays live. Turn timers keep running while you learn.' : 'Practice examples use teaching cards, separate from your hand.';
  document.querySelector('#tutorial-title').textContent = step.title;
  document.querySelector('#tutorial-progress').textContent = `Step ${S.tutorialIndex + 1} of ${tutorialSteps.length}`;
  document.querySelector('#tutorial-dialog').dataset.step = String(S.tutorialIndex + 1);
  document.querySelector('#tutorial-content').innerHTML = `${S.tutorialIndex === 5 ? '<section class="tutorial-declare-intro" aria-label="Declaration checklist"><span class="tutorial-declare-kicker">Final step · declare with confidence</span><strong>Your declaration checklist</strong><ol><li>Draw one card and choose your final discard.</li><li>Arrange the remaining 13 cards into valid groups.</li><li>Include at least two sequences, with one pure sequence.</li><li>Submit your declaration for server validation.</li></ol><p>An invalid declaration leaves your hand and turn open without a penalty.</p></section>' : ''}${S.tutorialIndex === 4 ? '<section class="tutorial-scoring-intro" aria-label="Penalty scoring example"><span class="tutorial-scoring-kicker">Rule 4 · count unmatched cards</span><strong>King + Queen + Five = 25 points</strong><div class="tutorial-scoring-breakdown"><span><b>10</b><small>King</small></span><span aria-hidden="true">+</span><span><b>10</b><small>Queen</small></span><span aria-hidden="true">+</span><span><b>5</b><small>Five</small></span><span aria-hidden="true">=</span><span class="tutorial-scoring-total"><b>25</b><small>Penalty points</small></span></div><p>Aces and face cards count 10, number cards count their rank, and jokers count 0. Round penalties are capped at 80.</p></section>' : ''}${S.tutorialIndex === 3 ? '<section class="tutorial-set-intro" aria-label="Valid set rule"><span class="tutorial-set-kicker">Rule 3 · complete a set</span><strong>Same rank. Different suits.</strong><span>9♥ + 9♠ + 9♣ = valid set</span><p>A set has three or four cards. Repeating the same suit does not make a valid set, even with two decks.</p></section>' : ''}${S.tutorialIndex === 2 ? '<section class="tutorial-joker-intro" aria-label="Impure sequence rule"><span class="tutorial-joker-kicker">Rule 2 · a joker as a substitute</span><strong>Use a joker to complete a sequence.</strong><span>7♠ → 8♠ → Joker (as 9♠)</span><p>Unlike a pure sequence, this example uses a printed joker to fill the missing rank.</p></section>' : ''}${S.tutorialIndex === 1 ? '<section class="tutorial-pure-intro" aria-label="Pure sequence rule"><span class="tutorial-pure-kicker">Rule 1 · required for a valid declaration</span><strong>Same suit. Consecutive ranks. No substitute joker.</strong><span>Example: 3♥ → 4♥ → 5♥</span></section>' : ''}${S.tutorialIndex === 0 ? '<div class="tutorial-welcome" aria-label="How a turn works"><span class="tutorial-welcome-label">Your first hand</span><div class="tutorial-welcome-flow"><span><strong>13</strong><small>Start with cards</small></span><span class="tutorial-flow-arrow" aria-hidden="true">→</span><span><strong>+1</strong><small>Draw a card</small></span><span class="tutorial-flow-arrow" aria-hidden="true">→</span><span><strong>−1</strong><small>Discard a card</small></span></div></div>' : ''}<p>${esc(step.text)}</p>${step.cards.length ? `<div class="tutorial-cards cards${S.tutorialIndex === 1 ? ' tutorial-pure-cards' : S.tutorialIndex === 2 ? ' tutorial-joker-cards' : S.tutorialIndex === 3 ? ' tutorial-set-cards' : S.tutorialIndex === 4 ? ' tutorial-scoring-cards' : ''}" aria-label="Example cards">${step.cards.map((c, i) => card({ ...c, id: `tutorial-${S.tutorialIndex}-${i}` }, false, false, null)).join('')}</div>` : ''}<p class="tutorial-note">${esc(step.note)}</p>`;
  document.querySelector('#tutorial-back').disabled = S.tutorialIndex === 0;
  document.querySelector('#tutorial-next').textContent = S.tutorialIndex === tutorialSteps.length - 1 ? 'Finish tutorial' : 'Next →';
}
export function showGamePanel(panel, fromSettings = false) {
  if (!S.state) return;
  S.openGamePanel = panel; S.panelFromSettings = fromSettings;
  if (panel === 'hand') { S.handFilter = 'all'; S.handFilterKey = `${S.state.code}:${S.state.round}`; }
  if (panel === 'chat') S.chatComposerMode = 'replies';
  if (panel === 'lastDeal') S.lastDealRound = S.state.history?.[0]?.round ?? null;
  document.querySelector('#game-panel-content').innerHTML = ''; renderGamePanel();
  const dialog = document.querySelector('#game-dialog');
  if (dialog.open && (fromSettings || panel === 'settings')) {
    const heading = document.querySelector('#game-panel-title'); heading.tabIndex = -1; heading.focus();
  }
  if (!dialog.open) dialog.showModal();
  if (panel === 'chat') { const messages = document.querySelector('#dialog-messages'); messages.scrollTop = messages.scrollHeight; markChatRead(); syncChatIndicators(); }
}
export function renderGamePanel() {
  if (!S.openGamePanel || !S.state) return;
  const titles = { chat: 'Table talk', hand: 'Your cards', standings: 'Table standings', information: 'Game information', settings: 'Your display settings', lastDeal: 'Last completed deal', declaration: 'Declaration · Try again', bestDeclaration: 'Best Possible Declaration' };
  const content = document.querySelector('#game-panel-content');
  const lastDeal = S.state.history?.[0];
  const hasLastDeal = Array.isArray(lastDeal?.scores) && lastDeal.scores.length > 0;
  if (S.openGamePanel === 'settings' && content.querySelector('[data-preference]')) {
    if (!content.querySelector('[data-settings-panel=lastDeal]')) return;
    content.querySelector('[data-settings-panel=lastDeal]').disabled = !hasLastDeal;
    content.querySelector('#settings-last-deal-help').textContent = hasLastDeal ? 'Browse completed rounds at this table.' : 'Available after the first completed round.';
    return;
  }
  const focused = document.activeElement?.id;
  const cursor = document.activeElement?.selectionStart;
  const cursorEnd = document.activeElement?.selectionEnd;
  const oldMessages = content.querySelector('.messages');
  const scroll = oldMessages?.scrollTop || 0;
  const nearBottom = !oldMessages || oldMessages.scrollHeight - oldMessages.clientHeight - scroll < 32;
  const dialog = document.querySelector('#game-dialog');
  const panelScroll = dialog.scrollTop;
  dialog.dataset.panel = S.openGamePanel;
  dialog.classList.toggle('declaration-notice', S.openGamePanel === 'declaration');
  dialog.querySelector('.dialog-head [data-close]').textContent = '×';
  document.querySelector('#game-panel-title').textContent = titles[S.openGamePanel];
  if (S.openGamePanel === 'chat') {
    content.innerHTML = chatPanelMarkup(S.state, S.chatDraft, S.chatComposerMode, S.busy, S.connection, { esc, chatEmojis, chatReplies, unreadCount: chatAttention.get(S.state.code)?.unread.length || 0 });
    const messages = content.querySelector('.messages');
    messages.scrollTop = nearBottom ? messages.scrollHeight : scroll;
  } else if (S.openGamePanel === 'hand') {
    const key = `${S.state.code}:${S.state.round}`;
    if (S.handFilterKey !== key) { S.handFilter = 'all'; S.handFilterKey = key; }
    content.innerHTML = handPanelMarkup(S.state, S.groups, { esc, number, card, ranks, looseOrder: S.looseOrder }, S.handFilter);
  } else if (S.openGamePanel === 'standings') {
    const revealedOpen = content.querySelector('.standings-revealed')?.open || false;
    content.innerHTML = standingsPanelMarkup(S.state, revealedOpen, { esc, number, card, seatAvatar, ranks });
  } else if (S.openGamePanel === 'information') {
    content.innerHTML = informationPanelMarkup(S.state, { esc, number });
  } else if (S.openGamePanel === 'settings') {
    content.innerHTML = settingsPanelMarkup(S.state, hasLastDeal, { ...S.preferences, ...feedbackPreferences(S.preferences), vibrationSupported: canVibrate(), fullScreen: S.fullScreenDuringPlay }, S.preferenceSaveMessage, { esc });
  } else if (S.openGamePanel === 'lastDeal') {
    const deals = S.state.history || [];
    const index = Math.max(0, deals.findIndex(deal => deal.round === S.lastDealRound));
    S.lastDealRound = deals[index]?.round ?? null;
    content.innerHTML = lastDealPanelMarkup(deals[index], { esc, number }, deals);
  } else if (S.openGamePanel === 'bestDeclaration') {
    content.innerHTML = bestDeclarationPanelMarkup(S.busy, S.connection, S.state, S.selected, esc);
  } else if (S.openGamePanel === 'declaration') {
    content.innerHTML = declarationPanelMarkup(S.declarationError, S.busy, S.connection, esc, S.state, S.selected);
  }
  if (S.panelFromSettings && ['information', 'lastDeal', 'standings'].includes(S.openGamePanel)) content.insertAdjacentHTML('beforeend', '<button type="button" class="button secondary settings-back" data-settings-panel="settings">Back to settings</button>');
  if (focused === 'dialog-chat-input') {
    const input = content.querySelector('#dialog-chat-input');
    input?.focus({ preventScroll: true }); input?.setSelectionRange(cursor, cursorEnd ?? cursor);
  } else if (S.openGamePanel === 'chat' && focused && (focused.startsWith('chat-') || focused === 'dialog-chat-send' || focused === 'dialog-messages' || focused === 'dialog-chat-latest')) {
    document.getElementById(focused)?.focus({ preventScroll: true });
  } else if (S.openGamePanel === 'hand') {
    dialog.scrollTop = panelScroll;
    if (focused === 'hand-view-back' || focused?.startsWith('hand-filter-')) document.getElementById(focused)?.focus({ preventScroll: true });
  } else if (S.openGamePanel === 'standings' && ['standings-reveal-toggle', 'standings-back'].includes(focused)) {
    const control = document.getElementById(focused) || dialog.querySelector('[data-close]');
    control?.focus({ preventScroll: true });
  }
  if (['lastDeal','declaration','bestDeclaration','information'].includes(S.openGamePanel)) {
    dialog.scrollTop = panelScroll;
    if (focused) (document.getElementById(focused) || dialog.querySelector('[data-close]'))?.focus({preventScroll:true});
  }
  updateClock(); syncChatIndicators();
}
export function insertChatText(text, separate = false) {
  const input = document.querySelector('#dialog-chat-input');
  if (!input) return;
  const start = input.selectionStart, end = input.selectionEnd;
  const before = input.value.slice(0, start), after = input.value.slice(end);
  const insertion = `${separate && before && !/\s$/.test(before) ? ' ' : ''}${text}${separate && after && !/^\s/.test(after) ? ' ' : ''}`;
  if (input.value.length - (end - start) + insertion.length > input.maxLength) {
    toast('Messages can contain up to 240 characters.', true); input.focus(); return;
  }
  input.setRangeText(insertion, start, end, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true })); input.focus();
}
export async function sendChat(inputId) {
  if (!S.chatDraft.trim() || S.busy || S.connection !== 'connected') return;
  const text = S.chatDraft; S.chatDraft = '';
  const sent = await action('chat', { text });
  if (!sent && !S.chatDraft) S.chatDraft = text;
  for (const input of document.querySelectorAll('#chat-input, #dialog-chat-input')) input.value = S.chatDraft;
  syncControls(); document.getElementById(inputId)?.focus();
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  document.querySelector('#game-dialog').addEventListener('close', () => { S.openGamePanel = null; S.panelFromSettings = false; document.querySelector('#game-panel-content').innerHTML = ''; });
  document.querySelector('#game-dialog').addEventListener('change', event => {
    const key = event.target.dataset.preference, fullScreenToggle = event.target.id === 'fullscreen-setting';
    if (!fullScreenToggle && !['roomyCards', 'quietMotion', 'sound', 'vibration'].includes(key)) return;
    if (fullScreenToggle) { S.fullScreenDuringPlay = event.target.checked; if (!S.fullScreenDuringPlay) exitTableFullscreen(); }
    else { S.preferences[key] = event.target.checked; applyPreferences(); }
    try {
      if (fullScreenToggle) localStorage.setItem('mr-fullscreen', S.fullScreenDuringPlay ? 'on' : 'off');
      else localStorage.setItem('mr-preferences', JSON.stringify(S.preferences));
      S.preferenceSaveMessage = 'Saved on this browser.';
    } catch {
      S.preferenceSaveMessage = 'Applied for this visit. Browser storage is unavailable.';
      toast(S.preferenceSaveMessage);
    }
    const status = document.querySelector('#settings-save-status');
    if (status) status.textContent = S.preferenceSaveMessage;
  });
  document.querySelector('#game-dialog').addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || target.disabled) return;
    if (target.dataset.action === 'test-sound') { sound.unlock(); sound.play('turn'); return; }
    if (['information', 'lastDeal', 'settings', 'standings'].includes(target.dataset.settingsPanel)) {
      showGamePanel(target.dataset.settingsPanel, target.dataset.settingsPanel !== 'settings'); return;
    }
    // Table tools listed in Settings: close the sheet, then run the same handler as the table chrome.
    if (S.openGamePanel === 'settings' && ['invite', 'rules', 'tutorial', 'leave', 'account'].includes(target.dataset.action)) {
      document.querySelector('#game-dialog').close(); tableTool(target.dataset.action); return;
    }
    if (target.dataset.handFilter && ['all','H','D','C','S','jokers'].includes(target.dataset.handFilter)) {
      S.handFilter = target.dataset.handFilter; renderGamePanel(); document.getElementById(`hand-filter-${S.handFilter}`)?.focus({preventScroll:true}); return;
    }
    if (target.dataset.infoTopic) {
      const heading = document.getElementById(target.dataset.infoTopic); heading?.scrollIntoView({block:'start'}); heading?.focus({preventScroll:true}); return;
    }
    if (target.dataset.dealRound) {
      S.lastDealRound = Number(target.dataset.dealRound); renderGamePanel(); document.querySelector('#last-deal-round')?.focus(); return;
    }
    if (['declaration', 'bestDeclaration'].includes(target.dataset.panel)) {
      // The dialog sits outside #app, so its in-panel navigation is handled here.
      showGamePanel(target.dataset.panel);
      const heading = document.querySelector('#game-panel-title'); heading.tabIndex = -1; heading.focus(); return;
    }
    if (target.hasAttribute('data-declaration-review')) {
      document.querySelector('#game-dialog').close();
      document.querySelector('#player-hand-panel')?.scrollIntoView({block:'start'}); document.querySelector('#player-hand-title')?.focus({preventScroll:true}); return;
    }
    if (target.dataset.chatMode) {
      const input = document.querySelector('#dialog-chat-input');
      const start = input.selectionStart, end = input.selectionEnd;
      S.chatComposerMode = target.dataset.chatMode; renderGamePanel();
      document.querySelector('#dialog-chat-input').setSelectionRange(start, end);
      document.querySelector('#chat-emoji-toggle').focus(); return;
    }
    if (target.dataset.chatReply !== undefined || target.dataset.chatEmoji !== undefined) {
      const text = target.dataset.chatReply !== undefined ? chatReplies[Number(target.dataset.chatReply)] : chatEmojis[Number(target.dataset.chatEmoji)]?.[0];
      if (text) insertChatText(text, target.dataset.chatReply !== undefined);
      return;
    }
    if (event.target.closest('[data-panel-action="arrange"]') && !S.busy && S.connection === 'connected') { document.querySelector('#game-dialog').close(); action('arrange'); }
  });
  document.querySelector('#game-dialog').addEventListener('submit', async event => {
    if (event.target.id !== 'dialog-chat-form') return;
    event.preventDefault(); await sendChat('dialog-chat-input');
  });
  document.querySelector('#game-dialog').addEventListener('change', event => {
    if (event.target.id !== 'last-deal-round') return;
    S.lastDealRound = Number(event.target.value); renderGamePanel(); document.querySelector('#last-deal-round')?.focus();
  });
  document.querySelector('#tutorial-dialog').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if (button.dataset.tutorialTopic !== undefined) {
      const index = Number(button.dataset.tutorialTopic); if (!Number.isInteger(index) || !tutorialSteps[index]) return;
      S.tutorialIndex = index; renderTutorial(); document.querySelector('#tutorial-title').focus();
    }
    if (button.dataset.tutorialAnswer !== undefined) {
      const answer = Number(button.dataset.tutorialAnswer); if (![0,1].includes(answer)) return;
      tutorialAnswers.set(S.tutorialIndex,answer);
      document.querySelector('#tutorial-practice').innerHTML = tutorialPracticeMarkup(S.tutorialIndex, answer, esc);
      document.querySelector(`[data-tutorial-answer="${answer}"]`)?.focus({preventScroll:true});
    }
  });
  document.querySelector('#tutorial-button').addEventListener('click', () => showTutorial());
  document.querySelector('#tutorial-back').addEventListener('click', () => { S.tutorialIndex = Math.max(0, S.tutorialIndex - 1); renderTutorial(); document.querySelector('#tutorial-title').focus(); });
  document.querySelector('#tutorial-next').addEventListener('click', () => {
    if (S.tutorialIndex < tutorialSteps.length - 1) { S.tutorialIndex++; renderTutorial(); document.querySelector('#tutorial-title').focus(); }
    else {
      try { localStorage.setItem('mr-tutorial-complete', 'true'); } catch { /* Completion is optional. */ }
      document.querySelector('#tutorial-dialog').close(); toast('Tutorial complete. You can revisit it from How to play.');
    }
  });
  document.querySelector('.brand').addEventListener('click', event => {
    if (!S.account) return;
    event.preventDefault(); if (!S.busy) showHome('points');
  });
}
