/** Stats & badges page inside the profile dialog. Pure: the caller passes the profile's stats. */
const modeNames = [['points', 'Points'], ['pool', 'Pool'], ['deals', 'Deals']];
const badgeIcon = earned => `<svg class="badge-icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path d="M12 2.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 15.9l-5.2 2.7 1-5.8L3.5 8.7l5.9-.9z" fill="${earned ? '#f2b632' : 'none'}" stroke="${earned ? '#c97f00' : 'currentColor'}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

export function statsMarkup(stats, esc, number) {
  if (!stats) return '<p class="profile-history-empty">Stats appear after your first finished round.</p>';
  const day = time => new Date(time).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const figure = (label, value, key) => `<div data-stat="${key}"><dt>${label}</dt><dd>${value}</dd></div>`;
  const figures = [
    figure('Rounds played', number(stats.played), 'played'), figure('Wins', number(stats.won), 'won'), figure('Win rate', `${number(stats.winRate)}%`, 'winRate'),
    figure('Best win streak', number(stats.bestStreak), 'bestStreak'), figure('Current streak', number(stats.streak), 'streak'), figure('Wins by declaration', number(stats.declared), 'declared'),
    figure('Biggest win', stats.biggestWin ? `+${number(stats.biggestWin)}` : '—', 'biggestWin'), figure('Lowest losing hand', stats.lowestPenalty === null ? '—' : number(stats.lowestPenalty), 'lowestPenalty'), figure('Drops', number(stats.dropped), 'dropped'),
  ].join('');
  const modes = modeNames.map(([key, label]) => { const m = stats.modes?.[key] || { played: 0, won: 0 }; return `<tr><th scope="row">${label}</th><td>${number(m.played)}</td><td>${number(m.won)}</td></tr>`; }).join('');
  const badges = Array.isArray(stats.badges) ? stats.badges : [];
  const earned = badges.filter(b => b.earnedAt).length;
  const badgeList = badges.map(b => `<li class="badge${b.earnedAt ? ' earned' : ''}" data-badge="${esc(b.key)}">${badgeIcon(!!b.earnedAt)}<span><strong>${esc(b.title)}</strong><small>${esc(b.detail)}</small>${b.earnedAt ? `<em>Earned ${esc(day(b.earnedAt))}</em>` : '<em class="badge-locked">Not yet</em>'}</span></li>`).join('');
  return `<section class="stats-page" aria-labelledby="stats-figures-title"><h3 id="stats-figures-title" class="visually-hidden">Your stats</h3>
    <dl class="stats-figures">${figures}</dl>
    <table class="stats-modes"><caption>By game mode</caption><thead><tr><th scope="col">Mode</th><th scope="col">Rounds</th><th scope="col">Wins</th></tr></thead><tbody>${modes}</tbody></table>
    <p class="stats-games">Pool and Deals games won: <strong>${number(stats.gamesWon)}</strong></p>
    <section class="stats-badges" aria-labelledby="stats-badges-title"><h3 id="stats-badges-title">Badges <span>${number(earned)} of ${number(badges.length)}</span></h3><ul>${badgeList}</ul></section>
    <p class="profile-explainer">Every finished round counts, practice rounds included. Counting since ${esc(day(stats.since))}; wins and rounds from before then are included.</p></section>`;
}
