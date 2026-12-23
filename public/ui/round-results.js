import { roundOutcome } from '../board-state.js';
/** Plain-language play-points outcome, so a round that paid nothing never looks like a bug. */
export function pointsLine(state, esc, number) {
  const award=state.result?.pointsAward;
  if (!award) return '';
  const text = award.amount
    ? `+${number(award.amount)} play points credited to ${esc(state.result.winnerName)}’s profile`
    : !award.eligible
      ? 'Practice round: no play points. Points are earned only when at least two registered players are dealt in.'
      : String(award.winner || '').startsWith('bot-') || state.players.find(p=>p.id===award.winner)?.bot
        ? 'No play points: a practice bot won this round. Balances are unchanged.'
        : 'No play points for this round. Balances are unchanged.';
  return `<p class="win-points${award.amount ? '' : ' no-points'}" data-points-award="${award.amount ? 'credited' : award.eligible ? 'none' : 'practice'}">${text}</p>`;
}
/** Finished-round view. Never derive results from live opponent hands. */
export function roundResultsMarkup(state, helpers) {
  const outcome = roundOutcome(state);
  if (!outcome) return '';
  const {esc,number,card}=helpers, result=state.result, host=state.host===state.me;
  return `<section class="results" aria-labelledby="round-results-title"><div class="results-title"><span class="eyebrow">Round ${number(state.round)} · ${result.reason === 'last-player' ? 'Last player standing' : 'Valid declaration'}</span><h2 id="round-results-title" tabindex="-1">${esc(result.winnerName)} wins <span aria-hidden="true">✦</span></h2>${pointsLine(state,esc,number)}</div>
    <section class="personal-round" aria-label="Your round summary"><span class="eyebrow">${outcome.won ? 'You won this round' : outcome.dropped ? 'You dropped this round' : 'Your round result'}</span><div><p><span>Your round penalty</span><strong>${outcome.penalty === null ? '—' : number(outcome.penalty)}</strong></p><p><span>Your table total</span><strong>${outcome.total === null ? '—' : number(outcome.total)}</strong></p>${outcome.reward ? `<p><span>Profile points earned</span><strong>+${number(outcome.reward)}</strong></p>` : result.pointsAward ? '<p data-points-unchanged><span>Your play points</span><strong>No change</strong></p>' : ''}</div><small>Lower penalty totals are better. Profile play points are counted separately.</small></section>
    <div class="score-table-wrap" role="region" aria-label="Last round scores" tabindex="0"><table class="score-table"><caption class="sr-only">Round results and player penalties</caption><thead><tr><th scope="col">Player</th><th scope="col">Round penalty</th><th scope="col">Penalty total ↓</th></tr></thead><tbody>${result.scores.map(p=>`<tr class="${p.id===result.winner?'winner-row':''}" ${p.id===state.me?'aria-current="true"':''}><th scope="row">${esc(p.name)} ${p.id===state.me?'<small>You</small>':''} ${p.id===result.winner?'♣':p.dropped?'<small>Dropped</small>':''}</th><td>${number(p.penalty)}</td><td>${number(p.total)}</td></tr>`).join('')}</tbody></table></div>
    ${result.groups.length ? `<details class="winner-hand"><summary>See the winning groups</summary>${result.groups.map(g=>`<div><span>${g.type==='pure'?'Pure sequence':g.type==='set'?'Set':'Sequence'}</span><div class="cards">${g.ids.map(id=>card(result.scores.find(p=>p.id===result.winner).hand.find(c=>c.id===id))).join('')}</div></div>`).join('')}</details>` : ''}
    <div class="round-next-step"><h3>${host?'Play another round?':'Next round'}</h3><p>${host ? state.players.length>=2?'Deal again when your table is ready.':'Invite a friend or add a practice bot before dealing.' : `Waiting for ${esc(state.players.find(p=>p.id===state.host)?.name || 'the host')} to deal again.`}</p><div class="button-row">${host?`<button class="button primary" data-action="start" ${state.players.length<2?'disabled':''}>Deal another round →</button>`:''}${host&&state.players.length<6?'<button class="button secondary" data-action="addBot">+ Practice bot</button>':''}<button type="button" class="button secondary" data-review-round>Review round</button><button type="button" class="button secondary" data-results-home>Joined tables</button></div></div></section>`;
}
