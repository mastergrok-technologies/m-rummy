/** Leaderboard page (side menu). The caller owns the dialog, the period, the request and its state. */
import { avatarSource } from './avatars.js';

export const leaderboardPeriods = Object.freeze([['week', 'This week'], ['all', 'All time']]);
const medal = { 1: 'gold', 2: 'silver', 3: 'bronze' };
const plural = (n, word, number) => `${number(n)} ${word}${n === 1 ? '' : 's'}`;

function portrait(entry, esc) {
  const src = avatarSource(entry.avatar);
  return `<span class="leaderboard-avatar" aria-hidden="true">${src ? `<img src="${src}" alt="" width="40" height="40">` : esc(String(entry.name || '?').slice(0, 1).toUpperCase())}</span>`;
}
function row(entry, esc, number) {
  const top = medal[entry.rank];
  return `<li class="leaderboard-row${top ? ` leaderboard-top leaderboard-${top}` : ''}${entry.you ? ' leaderboard-you' : ''}" ${entry.you ? 'aria-current="true"' : ''} data-leaderboard-rank="${Number(entry.rank) || ''}"><span class="leaderboard-rank${top ? ` medal-${top}` : ''}" aria-label="Rank ${number(entry.rank)}">${number(entry.rank)}</span>${portrait(entry, esc)}<span class="leaderboard-name"><strong>${esc(entry.name)}</strong>${entry.you ? '<small>You</small>' : ''}<span>${plural(entry.wins, 'win', number)}</span></span><span class="leaderboard-earned"><strong>+${number(entry.earned)}</strong><small>pts</small></span></li>`;
}

/** view: { period: 'week'|'all', status: 'loading'|'error'|'ready', data, error } */
export function leaderboardMarkup(view, esc, number) {
  const period = view.period === 'all' ? 'all' : 'week';
  const tabs = `<nav class="leaderboard-tabs" aria-label="Leaderboard period">${leaderboardPeriods.map(([key, label]) => `<button type="button" data-leaderboard-period="${key}" aria-current="${key === period ? 'page' : 'false'}">${label}</button>`).join('')}</nav>`;
  const intro = `<p class="leaderboard-lead">${period === 'week' ? 'Play points won in the last 7 days.' : 'Play points won since the tables opened.'} Wins break ties; the welcome bonus does not count.</p>`;
  let body;
  if (view.status === 'error') {
    body = `<div class="leaderboard-state leaderboard-error" role="alert"><strong>Couldn’t load the leaderboard</strong><p>${esc(view.error || 'Check your connection and try again.')}</p><button type="button" class="fg-outline" data-leaderboard-retry>Try again</button></div>`;
  } else if (view.status !== 'ready' || !view.data) {
    body = `<div class="leaderboard-state leaderboard-loading" role="status" aria-live="polite"><span class="visually-hidden">Loading the leaderboard…</span>${'<span class="leaderboard-skeleton" aria-hidden="true"></span>'.repeat(5)}</div>`;
  } else {
    const entries = Array.isArray(view.data.entries) ? view.data.entries : [];
    const me = view.data.me;
    const list = entries.length
      ? `<ol class="leaderboard-list" aria-label="${period === 'week' ? 'This week’s' : 'All-time'} top players">${entries.map(entry => row(entry, esc, number)).join('')}</ol>`
      : `<div class="leaderboard-state leaderboard-empty" role="status"><strong>${period === 'week' ? 'No wins this week yet' : 'No wins yet'}</strong><p>Win a round against registered friends to put your name up here.</p></div>`;
    const ownOutside = me && !entries.some(entry => entry.you);
    const own = ownOutside ? `<section class="leaderboard-own" aria-label="Your position"><span class="eyebrow">Your position</span><ol class="leaderboard-list">${me.rank ? row(me, esc, number) : `<li class="leaderboard-row leaderboard-you leaderboard-unranked" aria-current="true"><span class="leaderboard-rank" aria-label="Not ranked yet">–</span>${portrait(me, esc)}<span class="leaderboard-name"><strong>${esc(me.name)}</strong><small>You</small><span>Not ranked ${period === 'week' ? 'this week' : 'yet'}</span></span><span class="leaderboard-earned"><strong>0</strong><small>pts</small></span></li>`}</ol></section>` : '';
    body = list + own;
  }
  return `<div class="leaderboard-page" data-period="${period}">${tabs}${intro}<div id="leaderboard-body" aria-busy="${view.status === 'loading'}">${body}</div><p class="leaderboard-foot">Free to play · Points have no cash value</p></div>`;
}
