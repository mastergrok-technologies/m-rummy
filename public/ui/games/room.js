/** The table for every game besides rummy: waiting, playing and finished. Pure; app/games.js owns focus, clocks and requests. */
import { botLevelMarkup, botSeatLabel } from '../game-modes.js';
import { games } from './catalog.js';

/** One line on where the game stands, from my seat. */
export function gameStatus(state) {
  const turn = state.players.find(p => p.id === state.turn), missing = Math.max(0, state.min - state.players.length);
  const own = games[state.kind]?.status?.(state); if (own) return own;
  if (state.status === 'playing') return state.turn === state.me ? 'Your turn' : `${turn?.name || 'The other player'} is thinking…`;
  if (state.status === 'finished') {
    if (!state.result?.winner) return 'It’s a draw!';
    if (state.result.reason === 'left') return state.result.winner === state.me ? `You win: ${state.max > 2 ? 'everyone else' : 'the other player'} left` : `${state.result.winnerName} wins`;
    return state.result.winner === state.me ? 'You win!' : `${state.result.winnerName} wins`;
  }
  return missing ? `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}` : state.host === state.me ? 'Ready to start' : 'Waiting for the host to start';
}
function seats(state, game, helpers) {
  const { esc, seatAvatar } = helpers, host = state.host === state.me, between = state.status !== 'playing';
  const filled = state.players.map(player => `<li class="game-seat${player.id === state.turn ? ' game-seat-turn' : ''}${(state.result?.winners || [state.result?.winner]).includes(player.id) ? ' game-seat-won' : ''}" data-player-seat="${esc(player.id)}"><span class="game-seat-avatar" aria-hidden="true">${seatAvatar(player)}</span><span class="game-seat-name"><strong title="${esc(player.name)}">${esc(player.name)}${player.id === state.me ? ' (you)' : ''}</strong><small>${player.bot ? esc(botSeatLabel(player)) : `<span class="player-presence" data-presence-player="${esc(player.id)}"></span>`}</small></span>${game.badge?.(state, player) || ''}<span class="game-seat-score"><strong>${Number(player.total) || 0}</strong><small>${Number(player.total) === 1 ? 'win' : 'wins'}</small></span><span class="game-seat-clock" data-timer="${esc(player.id)}" aria-hidden="true"></span>${host && player.bot && between ? `<button type="button" class="game-seat-remove" data-remove="${esc(player.id)}" aria-label="Remove ${esc(player.name)}">Remove</button>` : ''}</li>`);
  const open = between ? Math.min(state.max > 4 ? 1 : 4, Math.max(0, state.max - state.players.length)) : 0; // A big table shows one open seat at a time.
  return `<ul class="game-seats" aria-label="Players">${filled.join('')}${Array.from({ length: open }, () => '<li class="game-seat game-seat-open"><button type="button" data-action="invite"><span class="game-seat-avatar" aria-hidden="true">+</span><span class="game-seat-name"><strong>Open seat</strong><small>Invite a friend</small></span></button></li>').join('')}</ul>`;
}
function actions(state, botLevel) {
  if (state.status === 'playing') return '';
  const host = state.host === state.me, room = state.players.length < state.max, ready = state.players.length >= state.min;
  const again = state.round > 0, start = again || host;
  return `<div class="game-actions">${start ? `<button type="button" class="button cream" data-action="start" ${ready ? '' : 'disabled'}>${again ? 'Play again' : 'Start game'}</button>` : ''}${host && room && !games[state.kind].noBots ? `<div class="game-bot">${botLevelMarkup(botLevel)}<button type="button" class="button felt-outline" data-action="addBot">+ Practice bot</button></div>` : ''}</div>`;
}
const messages = (state, esc) => state.messages.length ? state.messages.map(m => `<div class="message"><span>${esc(m.name)} <time>${new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></span><p>${esc(m.text)}</p></div>`).join('') : '<div class="empty-chat"><p>Say hello.</p><small>Only players at this table can read your messages.</small></div>';

export function gameRoomMarkup(state, chrome, helpers) {
  const { esc, botLevel, chatDraft, local } = helpers, game = games[state.kind];
  const lobby = state.status === 'lobby', invite = state.status !== 'playing' && state.players.length < state.max;
  return `${chrome}<div class="waiting-layout game-room" data-game-kind="${esc(state.kind)}" data-status="${esc(state.status)}"><section class="game-stage" aria-labelledby="game-status">
      ${seats(state, game, helpers)}
      <h2 id="game-status" class="game-status${state.turn === state.me ? ' game-status-turn' : ''}" role="status" tabindex="-1">${esc(gameStatus(state))}</h2>
      ${game.hint?.(state) ? `<p class="game-note">${esc(game.hint(state))}</p>` : ''}
      ${lobby || !game.note ? '' : `<p class="game-note" role="status">${esc(game.note(state))}</p>`}
      ${lobby ? '' : `<div class="game-board">${game.board(state, esc, local)}</div>`}
      ${actions(state, botLevel)}
      ${invite ? '<section class="waiting-friends invite-friends" aria-labelledby="waiting-friends-title"><h3 id="waiting-friends-title">Invite your friends</h3><div data-invite-friends="table"></div></section>' : ''}
    </section><aside class="waiting-sidebar">${invite ? `<section class="side-card waiting-invite"><span class="waiting-code-label">Table code${state.hasPassword ? ' · password protected' : ''}</span><code>${esc(state.code)}</code><button type="button" class="button primary full" data-action="invite">Share invite link</button></section>` : ''}
      <section class="side-card"><details class="game-rules" data-keep="rules"${lobby ? ' open' : ''}><summary>How to play</summary><ul>${game.rules.map(rule => `<li>${esc(rule)}</li>`).join('')}</ul></details></section>
      <section class="side-card"><div class="side-heading"><h2>Table talk</h2></div><div class="messages" id="messages" tabindex="0" role="log" aria-label="Table chat messages" aria-live="polite" aria-relevant="additions">${messages(state, esc)}</div><button type="button" class="chat-latest-button" id="sidebar-chat-latest" data-chat-latest hidden>Latest messages ↓</button><form class="chat-form" id="chat-form"><label class="sr-only" for="chat-input">Message your table</label><input id="chat-input" maxlength="240" placeholder="Say hello…" required autocomplete="off" value="${esc(chatDraft)}"><button type="submit" aria-label="Send message">↑</button></form></section>
    </aside></div>`;
}
