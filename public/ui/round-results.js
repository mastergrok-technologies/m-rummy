import { roundOutcome } from '../board-state.js';
import { gameSummaryMarkup, modeLabel, botLevelMarkup } from './game-modes.js';
import { quickBannerMarkup } from './quick-play.js';
/** Plain-language play-points outcome, so a round that paid nothing never looks like a bug. */
export function pointsLine(state, esc, number) {
  const award=state.result?.pointsAward;
  if (!award) return '';
  if (award.deferred) {
    const text = award.eligible ? 'Play points move when the game ends: every player pays their final total to the winner.' : 'Practice game: beating bots pays no play points, but losing the game costs your final total.';
    return `<p class="win-points no-points" data-points-award="${award.eligible ? 'deferred' : 'practice'}">${text}</p>`;
  }
  const game = !!award.game;
  const winner = (game ? state.game?.winnerName : '') || state.result?.winnerName;
  const what = game ? 'game' : 'round';
  const botWon = String(award.winner || '').startsWith('bot-') || state.players.find(p=>p.id===award.winner)?.bot;
  const text = award.amount
    ? `${esc(winner)} collects +${number(award.amount)} play points: each player pays their ${game ? 'final total' : 'round penalty'}${(award.pointValue || 1) > 1 ? ` × ${number(award.pointValue)}` : ''}.`
    : botWon && Object.keys(award.deltas || {}).length ? `A practice bot won: each player loses their ${game ? 'final total' : 'round penalty'}${(award.pointValue || 1) > 1 ? ` × ${number(award.pointValue)}` : ''} in play points.`
    : !award.eligible
      ? `Practice ${what}: no play points for beating bots. Play with friends to win points.`
      : !award.winner ? `No play points: this ${what} ended without a winner. Balances are unchanged.`
      : botWon ? `No play points: a practice bot won this ${what}. Balances are unchanged.`
      : `No play points moved this ${what}. Balances are unchanged.`;
  return `<p class="win-points${award.amount ? '' : ' no-points'}" data-points-award="${award.amount ? 'credited' : award.eligible ? 'none' : 'practice'}">${text}</p>`;
}
/** "+40" or "−20" (true minus sign), with the words for screen readers. */
export function signedPoints(value, number) {
  const n = Number(value) || 0;
  return n > 0 ? `+${number(n)}` : n < 0 ? `−${number(-n)}` : '0';
}
export const suitSymbol = { S: '♠', H: '♥', D: '♦', C: '♣', J: '★' };
const suitName = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const rankName = { 0: 'Joker', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const cardLabel = c => c.suit === 'J' ? 'printed joker' : `${rankName[c.rank] || c.rank} of ${suitName[c.suit] || ''}`;
export const miniCard = c => `<span class="mini-card${['H', 'D'].includes(c.suit) ? ' red' : ''}${c.suit === 'J' ? ' joker' : ''}"><b>${c.suit === 'J' ? 'JK' : rankName[c.rank] || c.rank}</b><i>${suitSymbol[c.suit] || ''}</i></span>`;
export const groupName = type => type === 'pure' ? 'Pure sequence' : type === 'set' ? 'Set' : type === 'sequence' ? 'Sequence' : 'Cards';
/**
 * A finished round's public hand, in groups. The winner's groups are the server's
 * declaration; other hands are only sorted by suit for reading. Uses result.scores and
 * result.groups only: never live hands, which stay private during a round.
 */
export function resultHandGroups(result, score) {
  const hand = Array.isArray(score?.hand) ? score.hand.filter(c => c && typeof c === 'object') : [];
  if (!hand.length) return [];
  if (score.id === result.winner && result.groups?.length) {
    const byId = new Map(hand.map(c => [c.id, c])), used = new Set();
    const groups = result.groups.map(g => ({ type: g.type, cards: g.ids.map(id => byId.get(id)).filter(Boolean) })).filter(g => g.cards.length);
    for (const g of groups) for (const c of g.cards) used.add(c.id);
    const rest = hand.filter(c => !used.has(c.id));
    return rest.length ? [...groups, { type: 'cards', cards: rest }] : groups;
  }
  const order = ['S', 'H', 'C', 'D', 'J'];
  return order.map(suit => ({ type: 'cards', cards: hand.filter(c => c.suit === suit).sort((a, b) => a.rank - b.rank) })).filter(g => g.cards.length);
}
/** Ranks by round penalty, the winner first; equal penalties share a place. Ties keep seat order. */
export function resultStandings(result) {
  const key = score => score.id === result.winner ? -1 : Number(score.penalty) || 0;
  const sorted = [...result.scores].sort((a, b) => key(a) - key(b));
  return sorted.map(score => ({ score, rank: 1 + sorted.filter(other => key(other) < key(score)).length }));
}
export const trophy = '<svg class="game-trophy" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Round winner"><path d="M7 3h10v6a5 5 0 0 1-10 0z" fill="#f2a31b"/><path d="M7 5H4a3 3 0 0 0 3 5M17 5h3a3 3 0 0 1-3 5" fill="none" stroke="#c97f00" stroke-width="1.6"/><path d="M10.5 13.5h3v3.5h-3z" fill="#c97f00"/><rect x="7.5" y="17" width="9" height="3.5" rx="1" fill="#b36b00"/></svg>';

/** Finished-round view (Figma "Game Details"). Never derive results from live opponent hands. */
export function roundResultsMarkup(state, helpers) {
  const outcome = roundOutcome(state);
  if (!outcome) return '';
  const {esc,number}=helpers, result=state.result, host=state.host===state.me;
  const gameMode = state.mode === 'pool' || state.mode === 'deals', game = gameMode ? state.game : null, over = !!game?.over;
  const roundLabel = game ? `${esc(modeLabel(state.mode, state.target))} · Deal ${number(game.deal)}` : `Round ${number(state.round)}`;
  const outNow = new Set((game?.eliminations || []).filter(out => out.deal === game.deal).map(out => out.id));
  const players = resultStandings(result).map(({ score: p, rank }) => {
    const groups = resultHandGroups(result, p);
    const cards = groups.length ? `<div class="game-player-cards">${groups.map(g => `<span class="game-group" role="img" aria-label="${esc(`${groupName(g.type)}: ${g.cards.map(cardLabel).join(', ')}`)}">${g.cards.map(miniCard).join('')}</span>`).join('')}</div>` : '';
    return `<li class="game-player${p.id === result.winner ? ' winner' : ''}${p.dropped ? ' dropped' : ''}" ${p.id === state.me ? 'aria-current="true"' : ''} data-result-player="${esc(p.id)}"><div class="game-player-head"><span class="game-player-name"><span class="game-player-rank">${rank}.</span> <strong>${esc(p.name)}</strong>${p.id === state.me ? ' <small>You</small>' : ''}${p.id === result.winner ? ` ${trophy}` : ''}</span><span class="game-player-score"><span aria-hidden="true">${number(p.penalty)} - ${number(p.total)}</span><span class="visually-hidden">Round penalty ${number(p.penalty)}, penalty total ${number(p.total)}</span></span></div>${cards}${p.dropped ? '<p class="game-player-dropped">Dropped</p>' : ''}${outNow.has(p.id) ? `<p class="game-player-dropped game-player-out">Out of the game at ${number(p.total)}</p>` : ''}</li>`;
  }).join('');
  const joker = state.indicator ? `<span class="game-joker"><span class="game-joker-label">Joker</span>${miniCard(state.indicator)}<span class="visually-hidden">${esc(cardLabel(state.indicator))}${state.indicator.suit === 'J' ? ', aces are wild' : ''}</span></span>` : '';
  return `<section class="results" aria-labelledby="round-results-title"><div class="results-title"><span class="eyebrow">${roundLabel} · ${result.reason === 'last-player' ? 'Last player standing' : 'Valid declaration'}</span><h2 id="round-results-title" tabindex="-1">${esc(result.winnerName)} wins <span aria-hidden="true">✦</span></h2>${pointsLine(state,esc,number)}</div>
    <section class="personal-round" aria-label="Your round summary"><span class="eyebrow">${outcome.won ? 'You won this round' : outcome.dropped ? 'You dropped this round' : 'Your round result'}</span><div><p><span>Your round penalty</span><strong>${outcome.penalty === null ? '—' : number(outcome.penalty)}</strong></p><p><span>Your table total</span><strong>${outcome.total === null ? '—' : number(outcome.total)}</strong></p>${outcome.reward ? `<p data-points-delta="${outcome.reward > 0 ? 'gain' : 'loss'}"><span>${outcome.reward > 0 ? 'Play points won' : 'Play points paid'}</span><strong>${signedPoints(outcome.reward, number)}</strong></p>` : result.pointsAward?.deferred && result.pointsAward.eligible ? '<p data-points-deferred><span>Your play points</span><strong>Paid at game end</strong></p>' : result.pointsAward ? '<p data-points-unchanged><span>Your play points</span><strong>No change</strong></p>' : ''}</div><small>Lower penalties are better. ${gameMode ? 'When the game ends, every player pays their final total in play points to the winner.' : 'Each loser pays their round penalty in play points to the winner.'}</small></section>
    ${gameSummaryMarkup(state, helpers)}
    <section class="game-details" aria-labelledby="game-details-title"><h3 id="game-details-title">Game details</h3><div class="game-details-head" aria-hidden="true"><span>Player</span><span>Round - Total</span></div><ol class="game-details-list" aria-label="Round results and player penalties">${players}</ol>${joker ? `<div class="game-details-bar">${joker}<span class="game-details-round">Round ${number(state.round)}</span></div>` : ''}</section>
    <div class="round-next-step">${quickBannerMarkup(state, helpers.now ?? Date.now())}<h3>${over ? 'Game over' : game ? 'Next deal' : host?'Play another round?':'Next round'}</h3><p>${over ? host ? 'Start a new game when your table is ready. Totals go back to zero; the mode stays.' : `Waiting for ${esc(state.players.find(p=>p.id===state.host)?.name || 'the host')} to start a new game.` : host ? state.players.length>=2?state.quickStartAt ? 'The next round starts by itself. Tap to deal now.' : 'Deal again when your table is ready.':'Invite a friend or add a practice bot before dealing.' : state.quickStartAt ? 'The next round starts by itself.' : `Waiting for ${esc(state.players.find(p=>p.id===state.host)?.name || 'the host')} to deal again.`}</p><div class="button-row">${host && over ? '<button class="button primary" data-action="newGame">Start a new game →</button>' : host?`<button class="button primary" data-action="start" ${state.players.length<2?'disabled':''}>${game ? 'Deal next round' : 'Deal another round'} →</button>`:''}${host&&state.players.length<6&&!state.seats&&(!game||over)?`${botLevelMarkup(helpers.botLevel)}<button class="button secondary" data-action="addBot">+ Practice bot</button>`:''}<button type="button" class="button secondary" data-review-round>Review round</button>${state.quick ? '' : '<button type="button" class="button secondary" data-action="share-scores">Share points</button>'}<button type="button" class="button secondary" data-results-home>Joined tables</button></div></div></section>`;
}
