/** My rounds page: past rounds from the server's round history. The caller owns the dialog, requests and state. */
import { modeLabel } from './game-modes.js';
import { cardLabel, groupName, miniCard, resultHandGroups, resultStandings, signedPoints, trophy } from './round-results.js';

const PAGE = 20;
/** Signed play-points change; rounds saved before signed changes carry only earned. */
export const roundDelta = round => Number.isFinite(round?.delta) ? round.delta : Number(round?.earned) || 0;
const finish = reason => reason === 'last-player' ? 'Last player standing' : 'Valid declaration';
/** "Round 4" for points tables, "Pool 101 · Deal 2" for game modes. */
export function roundTitle(round, number) {
  return round.mode === 'pool' || round.mode === 'deals' ? `${modeLabel(round.mode, round.target)} · Deal ${number(round.deal)}` : `Round ${number(round.round)}`;
}
export function roundWhen(time) {
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? 'Date not recorded' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
/** Your outcome in one short phrase, for the list and the detail header. */
export function roundOutcomeText(round, number) {
  if (round.wonGame) return 'You won the game';
  if (round.won) return 'You won';
  if (round.dropped) return `Dropped · ${number(round.penalty ?? 0)} penalty`;
  return `${number(round.penalty ?? 0)} penalty`;
}
function listRow(round, esc, number) {
  const delta = roundDelta(round);
  const earned = delta ? `<span class="event-amount ${delta > 0 ? 'credit' : 'debit'}">${signedPoints(delta, number)}<span class="visually-hidden"> play points</span></span>` : '';
  const badge = round.practice ? '<small class="round-row-tag">Practice</small>' : '';
  return `<li><button type="button" class="round-row${round.won ? ' round-row-won' : ''}" data-round-id="${esc(round.id)}"><span class="round-row-text"><strong>${esc(roundTitle(round, number))}${badge}</strong><span>${esc(round.won ? finish(round.reason) : `${round.winnerName} won`)} · ${number(round.players)} players</span><small>${esc(roundWhen(round.time))}</small></span><span class="round-row-result"><span class="round-row-outcome">${esc(roundOutcomeText(round, number))}</span>${earned}</span><svg class="round-row-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6"/></svg></button></li>`;
}
function listMarkup(list, esc, number) {
  const rounds = Array.isArray(list?.rounds) ? list.rounds : [];
  const offset = Number(list?.offset) || 0, total = Number(list?.total) || 0;
  if (!rounds.length) return `<div class="round-history-state" role="status"><strong>No rounds yet</strong><p>Finish a round at any table and it will appear here, with every player’s hand.</p></div>`;
  return `<ol class="round-list" aria-label="Your past rounds, newest first">${rounds.map(r => listRow(r, esc, number)).join('')}</ol>
    <div class="history-pages"><button type="button" class="text-button" data-rounds-page="${Math.max(0, offset - PAGE)}" ${offset === 0 ? 'disabled' : ''}>← Newer</button><span>${number(offset + 1)}–${number(offset + rounds.length)} of ${number(total)}</span><button type="button" class="text-button" data-rounds-page="${offset + PAGE}" ${offset + PAGE >= total ? 'disabled' : ''}>Older →</button></div>`;
}
/**
 * One saved round in the Game Details layout. The server sends "you" and "winner"
 * flags instead of account IDs, so seat keys here are local placeholders.
 */
export function roundDetailMarkup(round, esc, number) {
  const scores = (Array.isArray(round.scores) ? round.scores : []).map((s, i) => ({ ...s, id: s.winner ? 'winner' : `seat-${i}` }));
  const result = { winner: 'winner', groups: Array.isArray(round.groups) ? round.groups : [], scores };
  const players = resultStandings(result).map(({ score: p, rank }) => {
    const groups = resultHandGroups(result, p);
    const cards = groups.length ? `<div class="game-player-cards">${groups.map(g => `<span class="game-group" role="img" aria-label="${esc(`${groupName(g.type)}: ${g.cards.map(cardLabel).join(', ')}`)}">${g.cards.map(miniCard).join('')}</span>`).join('')}</div>` : '';
    return `<li class="game-player${p.winner ? ' winner' : ''}${p.dropped ? ' dropped' : ''}" ${p.you ? 'aria-current="true"' : ''}><div class="game-player-head"><span class="game-player-name"><span class="game-player-rank">${rank}.</span> <strong>${esc(p.name)}</strong>${p.you ? ' <small>You</small>' : p.bot ? ' <small>Bot</small>' : ''}${p.winner ? ` ${trophy}` : ''}</span><span class="game-player-score"><span aria-hidden="true">${number(p.penalty)} - ${number(p.total)}</span><span class="visually-hidden">Round penalty ${number(p.penalty)}, penalty total ${number(p.total)}</span></span></div>${cards}${p.dropped ? '<p class="game-player-dropped">Dropped</p>' : ''}</li>`;
  }).join('');
  const joker = round.indicator ? `<span class="game-joker"><span class="game-joker-label">Joker</span>${miniCard(round.indicator)}<span class="visually-hidden">${esc(cardLabel(round.indicator))}${round.indicator.suit === 'J' ? ', aces are wild' : ''}</span></span>` : '';
  const game = round.gameOver ? `<p class="round-detail-game">${round.wonGame ? 'This deal ended the game: you won it.' : `This deal ended the game. ${esc(round.gameWinnerName || 'Nobody')} won it.`}</p>` : '';
  const delta = roundDelta(round);
  const points = delta ? `${signedPoints(delta, number)} play points` : round.practice ? 'Practice · no play points' : 'No change';
  return `<article class="round-detail" aria-labelledby="round-detail-title"><header class="round-detail-head"><span class="eyebrow">${esc(roundTitle(round, number))} · ${finish(round.reason)}</span><h3 id="round-detail-title" tabindex="-1">${round.won ? 'You won' : `${esc(round.winnerName)} won`}</h3><p>${esc(roundWhen(round.time))} · Table ${esc(round.room)}</p>${game}</header>
    <dl class="round-detail-facts"><div><dt>Your penalty</dt><dd>${round.penalty === null || round.penalty === undefined ? '—' : number(round.penalty)}</dd></div><div><dt>Your total</dt><dd>${round.total === null || round.total === undefined ? '—' : number(round.total)}</dd></div><div><dt>Play points</dt><dd>${points}</dd></div></dl>
    <section class="game-details" aria-labelledby="round-detail-players"><h3 id="round-detail-players">Game details</h3><div class="game-details-head" aria-hidden="true"><span>Player</span><span>Round - Total</span></div><ol class="game-details-list" aria-label="Final hands and penalties">${players}</ol>${joker ? `<div class="game-details-bar">${joker}<span class="game-details-round">${esc(roundTitle(round, number))}</span></div>` : ''}</section>
    <p class="round-detail-note">The winner’s cards are shown as declared. Other hands are sorted by suit. Lower penalties are better; play points are counted separately.</p>
    <button type="button" class="fg-outline" data-rounds-back>Back to my rounds</button></article>`;
}
/** view: { page: 'list'|'detail', status: 'loading'|'error'|'ready', list, detail, error } */
export function roundHistoryMarkup(view, esc, number) {
  let body;
  if (view.status === 'error') body = `<div class="round-history-state" role="alert"><strong>Couldn’t load your rounds</strong><p>${esc(view.error || 'Check your connection and try again.')}</p><button type="button" class="fg-outline" data-rounds-retry>Try again</button>${view.page === 'detail' ? '<button type="button" class="text-button" data-rounds-back>Back to my rounds</button>' : ''}</div>`;
  else if (view.status !== 'ready') body = `<div class="round-history-state" role="status" aria-live="polite"><span class="visually-hidden">Loading…</span>${'<span class="leaderboard-skeleton" aria-hidden="true"></span>'.repeat(4)}</div>`;
  else body = view.page === 'detail' && view.detail ? roundDetailMarkup(view.detail, esc, number) : listMarkup(view.list, esc, number);
  const lead = view.page === 'detail' ? '' : '<p class="leaderboard-lead">Your last 50 finished rounds and deals. Tap one to see every player’s final hand.</p>';
  return `<div class="round-history-page" data-page="${view.page === 'detail' ? 'detail' : 'list'}">${lead}<div id="round-history-body" aria-busy="${view.status === 'loading'}">${body}</div></div>`;
}
