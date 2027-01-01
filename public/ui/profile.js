import { avatars, avatarSource } from './avatars.js';
import { modeLabel } from './game-modes.js';
import { gameName } from './games/catalog.js';
import { statsMarkup } from './stats.js';

/** Account presentation uses only the authenticated player's own ledger. */
const svg = (body, size = 24) => `<svg class="fg-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
const icons = {
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 16),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/>'),
  learn: svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M10.5 9.5v5l4-2.5z" fill="currentColor"/><path d="M7 3h10"/>'),
  feedback: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>'),
  signOut: svg('<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16l-4-4 4-4M6 12h10"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2"/>'),
  chevron: svg('<path d="M9 6l6 6-6 6"/>', 20),
  win: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>'),
  loss: svg('<rect x="4" y="6" width="10" height="14" rx="1.5"/><path d="M10 4.5l.5-.3a1.5 1.5 0 0 1 2 .5l6 10.4a1.5 1.5 0 0 1-.5 2l-2 1.2"/><path d="M9 11.5l-1.5 2 1.5 2 1.5-2z"/>'),
  signup: svg('<rect x="3.5" y="9" width="17" height="11" rx="1.5"/><path d="M12 9v11M3.5 13h17"/><path d="M12 9c-1.5-3-5-3.5-5-1.2C7 9 9.5 9 12 9zm0 0c1.5-3 5-3.5 5-1.2C17 9 14.5 9 12 9z"/>'),
  points: svg('<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/><path d="M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>', 26),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 16),
};
const portraitSource = profile => avatarSource(profile.avatar) || avatars[0];

/** My Account (Figma "My Account – Default"): identity, play-points card and account rows. */
export function accountMarkup(profile, escapeHtml, formatNumber) {
  const esc = escapeHtml, number = formatNumber;
  return `<section class="profile-identity" aria-labelledby="profile-name"><div class="profile-portrait-wrap"><img class="profile-portrait" src="${portraitSource(profile)}" alt="Your avatar" width="80" height="80"><button type="button" class="profile-avatar-edit" data-avatar-sheet aria-haspopup="dialog" aria-label="Change avatar">${icons.pencil}</button></div><div class="profile-id-text"><h2 id="profile-name">${esc(profile.name)}</h2><div class="profile-username-field"><span class="profile-handle">@${esc(profile.username)}</span><button type="button" data-account-view="username" aria-label="Edit username">Edit</button></div></div></section>
    <section class="profile-wallet" aria-label="Your play points"><div class="points-total" aria-label="Current play points"><span class="profile-wallet-icon">${icons.points}</span><p><span>Play points</span><strong data-account-figure="points">${number(profile.points)}</strong></p></div>
    <div class="profile-stats" aria-label="Player statistics"><div><span>Wins</span><strong data-account-figure="wins">${number(profile.wins)}</strong></div><div><span>Human rounds</span><strong data-account-figure="roundsPlayed">${number(profile.roundsPlayed)}</strong></div><div><span>Points earned</span><strong data-account-figure="earned">${number(profile.points - 10000)}</strong></div></div>
    <p class="profile-wallet-note">Free to play · points have no cash value. Saved to your account on every device.</p></section>
    <nav class="profile-options" aria-label="Account options"><button type="button" data-profile-view="stats">${icons.win}<span>Stats &amp; badges</span>${icons.chevron}</button><button type="button" data-profile-view="history">${icons.history}<span>Points history</span>${icons.chevron}</button><button type="button" data-open-rounds>${icons.loss}<span>My rounds</span>${icons.chevron}</button><button type="button" data-learn>${icons.learn}<span>Learn Rummy</span>${icons.chevron}</button><button type="button" data-account-view="password">${icons.lock}<span>Change password</span>${icons.chevron}</button><button type="button" data-account-view="feedback">${icons.feedback}<span>Suggestion Box</span>${icons.chevron}</button></nav>
    <div class="profile-sign-out-row"><button id="sign-out" type="button" class="profile-sign-out">${icons.signOut}<span>Sign out</span></button></div><p class="entry-note">Your balance and history stay saved when you sign out.</p>
    <div class="profile-delete-row"><button type="button" class="text-button" data-account-view="delete">Delete account</button></div>
    <p class="profile-explainer">Welcome points, once per account. Points rummy: each loser pays their round penalty to the winner. Pool and Deals: everyone pays their final total to the game winner. Teen Patti with friends: the winner takes the pot. You never pay more than you hold. Bot-only practice moves no profile points.</p>`;
}

const eventTitle = (event, number) => event.admin ? 'From the M Rummy team' : event.type === 'signup' ? 'Welcome bonus' : event.type === 'daily' ? 'Daily bonus' : event.kind ? `${gameName(event) || 'Game'} ${event.type === 'win' ? 'win' : 'played'}` : event.game ? `${modeLabel(event.game.mode, event.game.target)} game ${event.type === 'win' ? 'win' : 'played'}` : event.type === 'win' ? `Round ${number(event.round)} win` : `Round ${number(event.round)} played`;
/** Points-round entries name their round: "round:<roundId>:<account>". Older rounds may have left the history. */
export const eventRoundId = event => { const m = /^round:([a-f0-9]{32}):/.exec(String(event?.id || '')); return m ? m[1] : null; };
const roundLink = event => eventRoundId(event) ? `<button type="button" class="fg-outline profile-event-round" data-open-round="${eventRoundId(event)}">See every hand</button>` : '';
const eventLabel = event => event.admin && event.amount < 0 ? 'Taken from your play points' : event.amount > 0 ? 'Added to your play points' : event.amount < 0 ? event.kind ? 'Paid into the pot' : 'Paid to the winner' : 'No change';
/** Local calendar-day key and heading for the Passbook date headers. */
export function passbookDay(time) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return { key: 'unknown', label: 'Date not recorded' };
  return { key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`, label: date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) };
}
/** Credits are green "+100", payments to a winner a red "−45" (true minus sign), rounds that moved nothing a grey "0". */
export function passbookAmount(amount, number) {
  const value = Number(amount) || 0;
  if (value > 0) return `<span class="event-amount credit">+${number(value)}<span class="visually-hidden"> play points</span></span>`;
  if (value < 0) return `<span class="event-amount debit">−${number(-value)}<span class="visually-hidden"> play points paid</span></span>`;
  return '<span class="event-amount none">0<span class="visually-hidden"> play points, no change</span></span>';
}

/** Passbook (Figma "Passbook – Default"): filter tabs, date headers and expandable entries. */
export function passbookMarkup(profile, offset, escapeHtml, formatNumber, filter = profile.historyFilter || 'all') {
  const esc = escapeHtml, number = formatNumber;
  const filters = [['all', 'All'], ['win', 'Wins'], ['loss', 'Rounds'], ['signup', 'Bonus']];
  const events = profile.history || [];
  const gameDetails = event => `<dl class="profile-event-facts"><dt>Table</dt><dd>${esc(event.room || 'Not recorded')}</dd><dt>Game</dt><dd>${esc(modeLabel(event.game.mode, event.game.target))} · ${number(event.game.deals)} deals</dd><dt>Result</dt><dd>${event.type === 'win' ? 'You won the game' : event.game.left ? 'You left the game' : 'Game played'}</dd><dt>Play points</dt><dd>${passbookAmount(event.amount, number)}</dd><dt>Human opponents</dt><dd>${number(event.opponents)}</dd><dt>Winner</dt><dd>${esc(event.game.winner || 'No winner')}</dd><dt>Your final total</dt><dd>${event.game.totalPenalty === null || event.game.totalPenalty === undefined ? 'Not recorded' : number(event.game.totalPenalty)}</dd>${event.game.eliminated ? `<dt>Out in deal</dt><dd>${number(event.game.eliminated)}</dd>` : ''}<dt>Balance after</dt><dd>${number(event.balance)}</dd></dl><p>Pool and Deals move play points once, when the game ends: every player pays their final total to the winner.</p>`;
  const potDetails = event => `<dl class="profile-event-facts"><dt>Table</dt><dd>${esc(event.room || 'Not recorded')}</dd><dt>Game</dt><dd>${esc(gameName(event) || 'Another game')} · ${number(event.round)}</dd><dt>Pot</dt><dd>${number(event.match?.pot || 0)}</dd><dt>Winner</dt><dd>${esc(event.match?.winner || 'No winner')}</dd><dt>Play points</dt><dd>${passbookAmount(event.amount, number)}</dd><dt>Balance after</dt><dd>${number(event.balance)}</dd></dl><p>The winner takes what everyone put in the pot, their own part included.</p>`;
  const eventDetails = event => event.kind ? potDetails(event) : event.game ? gameDetails(event) : ['signup', 'daily'].includes(event.type) ? `<p>${event.admin ? `${esc(event.note || '')}.` : event.type === 'daily' ? 'Your daily bonus.' : 'Your one-time welcome bonus.'} These points have no cash value.</p><dl class="profile-event-facts"><dt>Balance after</dt><dd>${number(event.balance)}</dd></dl>` : `<dl class="profile-event-facts"><dt>Table</dt><dd>${esc(event.room || 'Not recorded')}</dd><dt>Round</dt><dd>${number(event.round)}</dd><dt>Result</dt><dd>${event.type === 'win' ? 'You won' : 'Round played'}</dd><dt>Play points</dt><dd>${passbookAmount(event.amount, number)}</dd><dt>Human opponents</dt><dd>${event.opponents === undefined ? 'Not recorded' : number(event.opponents)}</dd>${event.match ? `<dt>Winner</dt><dd>${esc(event.match.winner)}</dd><dt>Your round penalty</dt><dd>${event.match.penalty === null ? 'Not recorded' : number(event.match.penalty)}</dd><dt>Your total penalty</dt><dd>${event.match.totalPenalty === null ? 'Not recorded' : number(event.match.totalPenalty)}</dd><dt>Finish</dt><dd>${event.match.reason === 'last-player' ? 'Last player standing' : 'Valid declaration'}</dd>` : ''}<dt>Balance after</dt><dd>${number(event.balance)}</dd></dl>${roundLink(event)}<p>${event.match ? 'Saved when the round finished. In Points rummy each loser pays their round penalty to the winner.' : 'Detailed penalties were not saved for this older round.'}</p>`;
  let day = null;
  const rows = events.map(event => {
    const { key, label } = passbookDay(event.time);
    const header = key !== day ? `${day === null ? '' : '</div>'}<h4 class="passbook-date">${esc(label)}</h4><div class="passbook-day">` : '';
    day = key;
    const type = event.type === 'daily' ? 'signup' : ['win', 'signup'].includes(event.type) ? event.type : 'loss';
    return `${header}<details class="profile-event profile-event-${type}"><summary><span class="passbook-icon">${icons[type]}</span><span class="passbook-text"><strong>${eventTitle(event, number)}</strong><small>${eventLabel(event)}</small></span>${passbookAmount(event.amount, number)}${icons.chevron}</summary><div class="profile-event-detail">${eventDetails(event)}<p class="passbook-time">${icons.clock}<span>${esc(new Date(event.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</span></p></div></details>`;
  }).join('') + (day === null ? '' : '</div>');
  return `<h3 id="points-history-title" class="visually-hidden">Points history &amp; round details</h3><nav class="profile-history-filters" aria-label="History filters">${filters.map(([value, label]) => `<button type="button" data-history-filter="${value}" aria-current="${filter === value ? 'page' : 'false'}">${label}</button>`).join('')}</nav>
    <div class="points-history" role="region" aria-labelledby="points-history-title">${events.length ? rows : '<p class="profile-history-empty">No activity in this category yet. Your completed rounds will appear here.</p>'}</div>
    <div class="history-pages"><button type="button" class="text-button" data-profile-page="newer" data-history="${Math.max(0, offset - 20)}" ${offset === 0 ? 'disabled' : ''}>← Newer</button><span>${events.length ? offset + 1 : 0}–${events.length ? Math.min(offset + events.length, profile.historyTotal) : 0} of ${number(profile.historyTotal)}</span><button type="button" class="text-button" data-profile-page="older" data-history="${offset + 20}" ${offset + 20 >= profile.historyTotal ? 'disabled' : ''}>Older →</button></div>
    <p class="profile-explainer">Wins add the points your opponents paid. A loss takes your round penalty (Pool and Deals: your final total), never more than you hold.</p>`;
}

/** The profile dialog shows My Account, or the Passbook when view is "history". */
export function profileMarkup(profile, offset, escapeHtml, formatNumber, filter = profile.historyFilter || 'all', view = 'account') {
  if (view === 'stats') return statsMarkup(profile.stats, escapeHtml, formatNumber);
  return view === 'history' ? passbookMarkup(profile, offset, escapeHtml, formatNumber, filter) : accountMarkup(profile, escapeHtml, formatNumber);
}

/** Change Avatar sheet: big preview, the bundled avatars as a row of circles, Update avatar. */
export function avatarSheetMarkup(profile, selected = profile.avatar) {
  const chosen = avatarSource(selected) ? selected : avatarSource(profile.avatar) ? profile.avatar : 1;
  return `<img class="avatar-preview" src="${avatarSource(chosen)}" alt="" width="140" height="140"><form id="avatar-form"><fieldset><legend class="fg-label">Select avatar</legend><div class="profile-avatar-options">${avatars.map((src, i) => `<label><input type="radio" name="avatar" value="${i + 1}" ${chosen === i + 1 ? 'checked' : ''}><img src="${src}" alt="" width="48" height="48"><span class="visually-hidden">Avatar ${i + 1}</span></label>`).join('')}</div></fieldset><p id="avatar-status" role="status" aria-live="polite">Your choice follows your account across devices.</p><button type="submit" class="button primary full">Update avatar</button></form>`;
}
