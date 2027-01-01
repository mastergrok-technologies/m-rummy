import { gameName } from './games/catalog.js';
/** Game mode labels, the mode picker and the pool/deals game summary. Pure: the server decides every rule. */
export const modeChoices = Object.freeze([
  Object.freeze({ key: 'points', mode: 'points', target: 0, label: 'Points' }),
  Object.freeze({ key: 'pool-101', mode: 'pool', target: 101, label: 'Pool 101' }),
  Object.freeze({ key: 'pool-201', mode: 'pool', target: 201, label: 'Pool 201' }),
  Object.freeze({ key: 'deals', mode: 'deals', target: 3, label: 'Deals' }),
]);
export const dealCounts = Object.freeze([2, 3, 6]);

/** A safe { mode, target } from untrusted input; anything unknown is Points. */
export function normalizeMode(mode, target) {
  const value = Number(target);
  if (mode === 'pool' && [101, 201].includes(value)) return { mode, target: value };
  if (mode === 'deals' && dealCounts.includes(value)) return { mode, target: value };
  return { mode: 'points', target: 0 };
}
/** From a picker button's data attribute ("points", "pool-101", "pool-201", "deals") and the current choice. */
export function modeFromKey(key, current = { mode: 'points', target: 0 }) {
  if (key === 'deals') return { mode: 'deals', target: current.mode === 'deals' ? current.target : 3 };
  const choice = modeChoices.find(item => item.key === key);
  return choice ? { mode: choice.mode, target: choice.target } : normalizeMode(current.mode, current.target);
}
const keyOf = ({ mode, target }) => mode === 'pool' ? `pool-${target}` : mode;

export function modeLabel(mode, target) {
  const choice = normalizeMode(mode, target);
  return choice.mode === 'pool' ? `Pool ${choice.target}` : choice.mode === 'deals' ? `Deals · ${choice.target}` : 'Points';
}
export function modeDescription(mode, target) {
  const choice = normalizeMode(mode, target);
  if (choice.mode === 'pool') return `Penalties add up across deals. Reach ${choice.target} and you’re out; the last player left wins. Drops cost 20 or 40.`;
  if (choice.mode === 'deals') return `Play ${choice.target} deals. The lowest total wins; a tie plays one more deal among the tied players.`;
  return 'Every round stands alone. Each loser pays their round penalty in play points to the winner.';
}

/** Segmented pills. scope "create" (Create table sheet) or "room" (waiting room, host only). */
export function modePickerMarkup(choice, scope = 'create', disabled = false) {
  const current = normalizeMode(choice?.mode, choice?.target), key = keyOf(current);
  const attr = scope === 'room' ? 'data-room-mode' : 'data-game-mode', dealAttr = scope === 'room' ? 'data-room-deals' : 'data-game-deals';
  const id = scope === 'room' ? 'room-mode' : 'game-mode';
  const off = disabled ? ' disabled' : '';
  return `<div class="game-mode-picker" data-scope="${scope}"><p class="fg-label" id="${id}-label">Game mode</p><div class="fg-segment game-mode-pills" role="group" aria-labelledby="${id}-label">${modeChoices.map(item => `<button type="button" class="button secondary" ${attr}="${item.key}" aria-pressed="${item.key === key}"${off}>${item.label}</button>`).join('')}</div>${current.mode === 'deals' ? `<p class="fg-label" id="${id}-deals-label">Number of deals</p><div class="fg-segment game-deal-pills" role="group" aria-labelledby="${id}-deals-label">${dealCounts.map(count => `<button type="button" class="button secondary" ${dealAttr}="${count}" aria-pressed="${count === current.target}"${off}>${count} deals</button>`).join('')}</div>` : ''}<p class="game-mode-help" id="${id}-help">${modeDescription(current.mode, current.target)}</p></div>`;
}

/** One line of progress for a pool or deals game; empty for Points. */
export function modeProgress(state) {
  const { mode, target } = normalizeMode(state.mode, state.target), game = state.game;
  if (mode === 'points') return state.round ? `Round ${state.round}` : 'Waiting room';
  if (!game) return 'New game';
  if (game.over) return 'Game over';
  if (mode === 'deals') return game.tiebreak ? `Tie-break deal` : `Deal ${game.deal} of ${target}`;
  const left = state.players.filter(p => !p.eliminated).length;
  return `Deal ${game.deal} · ${left} still in`;
}
/** The table's top banner: "Pool 101 · Deal 3", "Deals 2 of 3", "Deals 3 · Tie-break"; '' for Points (the banner keeps its round). */
export function bannerModeLabel(state) {
  const { mode, target } = normalizeMode(state.mode, state.target), game = state.game;
  if (mode === 'points') return '';
  const name = modeLabel(mode, target).replace(' · ', ' ');
  if (!game) return name;
  if (game.over) return `${name} · Game over`;
  if (mode === 'deals') return game.tiebreak ? `${name} · Tie-break` : `Deals ${game.deal} of ${target}`;
  return `${name} · Deal ${game.deal}`;
}
/** Your own seat's note while you watch a pool or deals game: '' while you play. */
export function spectatorNote(state) {
  const me = state.players.find(p => p.id === state.me);
  if (me?.eliminated) return 'Out · watching';
  if (me?.sitOut && state.game && !state.game.over) return 'Sitting out';
  return '';
}
export function modeBadgeMarkup(state, esc) {
  const { mode, target } = normalizeMode(state.mode, state.target);
  const me = state.players.find(p => p.id === state.me);
  const out = me?.eliminated ? 'You’re out · watching' : me?.sitOut && state.game && !state.game.over ? 'Sitting out the tie-break' : '';
  return `<span class="mode-badge" data-mode="${mode}"><strong>${esc(modeLabel(mode, target))}</strong><span>${esc(modeProgress(state))}</span></span>${out ? `<span class="mode-out" role="status">${out}</span>` : ''}`;
}

const trophy = '<svg class="game-over-trophy" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path d="M7 3h10v6a5 5 0 0 1-10 0z" fill="#f2a31b"/><path d="M7 5H4a3 3 0 0 0 3 5M17 5h3a3 3 0 0 1-3 5" fill="none" stroke="#c97f00" stroke-width="1.6"/><path d="M10.5 13.5h3v3.5h-3z" fill="#c97f00"/><rect x="7.5" y="17" width="9" height="3.5" rx="1" fill="#b36b00"/></svg>';

/** Shown in round results while a pool or deals game runs, and as the game-over summary at its end. */
export function gameSummaryMarkup(state, helpers) {
  const { esc, number } = helpers, game = state.game;
  const { mode, target } = normalizeMode(state.mode, state.target);
  if (mode === 'points' || !game) return '';
  const outThisDeal = (game.eliminations || []).filter(out => out.deal === game.deal);
  if (!game.over) {
    const notes = [];
    if (outThisDeal.length) notes.push(`${outThisDeal.map(out => esc(out.name)).join(' and ')} reached ${number(target)} and ${outThisDeal.length === 1 ? 'is' : 'are'} out of the game.`);
    if (mode === 'deals' && game.tiebreak) {
      const names = state.players.filter(p => (game.tied || []).includes(p.id)).map(p => esc(p.name));
      notes.push(`Tie on the lowest total: ${names.join(' and ')} play an extra deal. Everyone else sits it out.`);
    } else if (mode === 'deals') notes.push(`${number(Math.max(0, target - game.deal))} of ${number(target)} deals left. The lowest total wins.`);
    else notes.push(`${number(state.players.filter(p => !p.eliminated).length)} players still in. Reach ${number(target)} and you’re out.`);
    return `<section class="game-progress${game.tiebreak ? ' game-tiebreak' : ''}" aria-label="Game progress" data-game-progress><span class="eyebrow">${esc(modeLabel(mode, target))} · ${esc(modeProgress(state))}</span>${notes.map(note => `<p>${note}</p>`).join('')}</section>`;
  }
  const standings = game.standings || [];
  const rows = standings.map((p, i) => {
    const status = p.id === game.winner ? 'Winner' : p.eliminated ? `Out in deal ${number(p.eliminated)}` : 'Final total';
    return `<li class="game-over-row${p.id === game.winner ? ' winner' : ''}${p.eliminated ? ' eliminated' : ''}" ${p.id === state.me ? 'aria-current="true"' : ''} data-game-standing="${esc(p.id)}"><span class="game-over-rank">${i + 1}</span><span class="game-over-name"><strong>${esc(p.name)}</strong>${p.id === state.me ? ' <small>You</small>' : ''}<span>${status}</span></span><span class="game-over-total">${number(p.total)}<small> pts</small></span></li>`;
  }).join('');
  const eliminations = (game.eliminations || []).length ? `<p class="game-over-eliminations">${game.eliminations.map(out => `${esc(out.name)}: out in deal ${number(out.deal)} at ${number(out.total)}`).join(' · ')}</p>` : '';
  const title = game.winner ? `${esc(game.winnerName)} wins the game` : 'Game over';
  const how = game.reason === 'tiebreak' ? 'after a tie-break deal' : game.reason === 'lowest-total' ? 'with the lowest total' : 'as the last player standing';
  return `<section class="game-over" aria-labelledby="game-over-title" data-game-over><span class="eyebrow">${esc(modeLabel(mode, target))} · Game over after ${number(game.deal)} ${game.deal === 1 ? 'deal' : 'deals'}</span><h3 id="game-over-title">${trophy}${title}</h3>${game.winner ? `<p class="game-over-how">${esc(game.winnerName)} won ${how}.</p>` : ''}<ol class="game-over-standings" aria-label="Final standings">${rows}</ol>${eliminations}</section>`;
}

/** Home and table lists: short label from a table summary. */
export function tableModeLabel(table) { return gameName(table) || modeLabel(table?.mode, table?.target); }

/** Practice bot levels (server/bots.php). Bots added before levels existed play as medium. */
export const botLevels = Object.freeze([['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]);
export const botLevelName = level => (botLevels.find(([key]) => key === level) || botLevels[1])[1];
/** "Practice bot · Hard" for seat captions. */
export const botSeatLabel = player => `Practice bot · ${botLevelName(player?.level)}`;
/** The host's level for the next practice bot: a small segmented control placed beside "+ Practice bot". */
export function botLevelMarkup(level = 'medium') {
  const chosen = botLevels.some(([key]) => key === level) ? level : 'medium';
  return `<div class="bot-level" role="group" aria-label="Practice bot level"><span class="bot-level-label" aria-hidden="true">Bot level</span>${botLevels.map(([key, label]) => `<button type="button" data-bot-level="${key}" aria-pressed="${key === chosen}">${label}</button>`).join('')}</div>`;
}
