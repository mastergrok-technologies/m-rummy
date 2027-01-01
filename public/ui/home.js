/** Private-table lobby. The caller owns sessions, polling and navigation. */
import { avatarSource } from './avatars.js';
import { tableModeLabel } from './game-modes.js';
import { homeInvitesMarkup } from './friends.js';
import { quickPlayMarkup } from './quick-play.js';
import { gameGuideMarkup, gameHomeMarkup, gamePickerMarkup } from './games/home.js';

const svg = (body, size = 20) => `<svg class="home-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
const icons = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  join: svg('<path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>', 24),
  info: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5M12 7.6v.1"/>', 22),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 14),
  clockLarge: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 44),
  player: '<svg class="home-icon" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><circle cx="6" cy="3.4" r="2.4" fill="currentColor"/><path d="M1.4 11c0-2.6 2-4.3 4.6-4.3s4.6 1.7 4.6 4.3z" fill="currentColor"/></svg>',
};
const count = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function homeMarkup(account, tables, limit, tab, esc, number, filter = 'all', quickChoice = { mode: 'points', target: 0 }, game = 'rummy', botLevel = 'medium', botCount = 1) {
  const other = game !== 'rummy' && tab !== 'joined' ? game : '';
  const joined = tab === 'joined';
  const full = tables.length >= limit;
  const tabIcon = name => `<img src="/assets/figma/home/${name}.svg" alt="" width="24" height="24">`;
  const figure = (key, label, value) => `<div><dt>${label}</dt><dd data-account-figure="${key}">${number(count(value))}</dd></div>`;
  return `<div class="home-shell home-tab-${joined ? 'joined' : 'points'}"><header class="home-heading"><button type="button" class="home-menu" data-home-menu aria-label="Open menu" aria-haspopup="dialog" aria-controls="menu-dialog" aria-expanded="false">${icons.menu}</button><button type="button" class="home-avatar" data-home-profile aria-label="Your profile">${homeAvatarMarkup(account, esc)}</button><h1 tabindex="-1"><small>Welcome,</small> <span>${esc(account.name)}</span></h1><button type="button" class="home-balance" data-home-profile><span class="home-balance-mark" aria-hidden="true">♣</span><span data-account-figure="points">${number(account.points)}</span><small class="visually-hidden">play points</small></button></header>
    <div class="home-dock"><nav class="home-tabs" aria-label="Lobby sections"><button type="button" data-home-tab="points" aria-current="${joined ? 'false' : 'page'}">${tabIcon(joined ? 'points-outline' : 'points')}Play</button><button type="button" data-home-tab="joined" aria-current="${joined ? 'page' : 'false'}">${tabIcon(joined ? 'joined' : 'joined-outline')}Joined <span${tables.length ? '' : ' hidden'}>${tables.length}</span></button></nav><div class="home-actions"><button type="button" class="home-create" data-add-table data-home-entry="create" ${full ? 'disabled' : ''}>${icons.plus}Create table</button><button type="button" class="home-join" data-home-entry="join" ${full ? 'disabled' : ''}>${icons.join}Join table</button></div></div>
    <div class="home-body"><div id="home-invites">${homeInvitesMarkup(account.social, esc)}</div>${!joined ? gamePickerMarkup(game) : ''}${other ? gameHomeMarkup(other, account, botLevel, number, botCount) : !joined ? quickPlayMarkup(quickChoice) : ''}${!joined ? `<div id="home-bonus">${dailyBonusMarkup(account.bonus, number)}</div>` : ''}${!joined && !other ? `<section class="home-stats" aria-labelledby="home-stats-title"><h2 id="home-stats-title">Your play record</h2><dl>${figure('points', 'Play points', account.points)}${figure('wins', 'Wins', account.wins)}${figure('roundsPlayed', 'Rounds', account.roundsPlayed)}</dl><p class="home-free">Free to play · Points have no cash value</p></section>` : ''}
    <section class="home-games" aria-labelledby="home-games-title"><div class="home-section-heading"><h2 id="home-games-title">${joined ? 'Joined tables' : 'Your tables'}</h2><span>${tables.length} / ${limit} joined</span><button type="button" class="home-rules" data-home-rules aria-haspopup="dialog" aria-label="Learn Rummy">${icons.info}</button></div><p class="home-live-note">Your other rounds keep running while you browse.</p><p id="home-limit-note" class="home-limit-note" ${full ? '' : 'hidden'}>You’re already at a table. Finish and leave it before you start or join another game.</p>${joined ? `<nav class="home-filters" aria-label="Joined table filters">${[['all','All'],['your-turn','Your turn'],['lobby','Waiting'],['finished','Completed']].map(([value,label])=>`<button type="button" data-home-filter="${value}" aria-current="${filter===value?'page':'false'}">${label}</button>`).join('')}</nav><div id="home-turn-attention">${homeAttentionMarkup(tables,esc)}</div>` : ''}<div id="home-table-list">${homeTablesMarkup(tables, esc, joined ? filter : 'all')}</div></section>
    ${other ? gameGuideMarkup(other) : !joined ? `<section class="home-guide"><h2>Make it a game night</h2><ol><li>Create a table or use a friend’s invite.</li><li>Invite your people, or add a practice bot.</li><li>Build two sequences, including one pure.</li></ol><div class="home-guide-links"><button type="button" class="text-button" data-action="tutorial">Learn rummy →</button><button type="button" class="text-button" data-account-view="feedback">Suggestion box →</button></div></section>` : ''}</div></div>`;
}

/** The top-bar portrait; app.js patches it in place when the avatar changes. */
export function homeAvatarMarkup(account, esc) {
  const avatar = avatarSource(account.avatar);
  return avatar ? `<img src="${avatar}" alt="" width="40" height="40">` : `<span>${esc(String(account.name || '?').slice(0, 1).toUpperCase())}</span>`;
}

export function homeTablesMarkup(tables, esc, filter = 'all') {
  if (!tables.length) return `<div class="home-empty home-empty-none">${icons.clockLarge}<strong>No joined tables</strong><p>Create a table, or join your friends with their invite.</p></div>`;
  const visible = tables.map((table,index)=>({table,index})).filter(({table})=>filter==='all'||(filter==='your-turn'?table.yourTurn&&table.status==='playing':table.status===filter)).sort((a,b)=>Number(!!b.table.yourTurn)-Number(!!a.table.yourTurn)||a.index-b.index);
  if(!visible.length) return `<div class="home-empty">${icons.clockLarge}<strong>No tables match this filter</strong><p>Try another filter or return to all your joined tables.</p><button type="button" class="text-button" data-home-filter="all">Show all tables</button></div>`;
  return visible.map(({table,index}) => {
    const seats = Math.max(1, Math.min(20, Number(table.max) || 6)), seated = Math.max(0, Math.min(seats, Number(table.playerCount) || 0));
    const urgent = !!table.yourTurn && table.status === 'playing' && !table.dropped;
    const status = table.status === 'lobby' ? 'Waiting for players' : table.status === 'finished' ? table.gameOver ? 'Game over' : 'Round complete' : table.dropped ? 'Watching' : table.yourTurn ? 'Your turn' : 'Round in progress';
    const action = table.status === 'playing' && !table.dropped ? 'Play' : 'Open';
    return `<article class="home-table ${urgent ? 'home-table-urgent' : ''}"><div class="home-table-details"><div class="home-table-head"><span class="home-players">${icons.player}${seated}/${seats}<span class="visually-hidden"> seated</span></span><h3>Table ${index + 1}</h3><span class="home-table-state">${status}</span></div><div class="home-table-meta"><span class="home-table-mode" data-table-mode-label>${esc(tableModeLabel(table))}</span><span class="home-table-code">${esc(table.code)}</span><span class="home-table-clock">${icons.clock}<span data-table-clock="${esc(table.code)}"></span></span></div><span class="home-seats" aria-hidden="true">${Array.from({ length: seats }, (_, i) => `<i class="${i < seated ? 'occupied' : ''}"></i>`).join('')}</span></div><div class="home-table-return"><button type="button" data-switch-table="${esc(table.code)}" aria-label="${action} table ${index + 1}, ${esc(table.code)}">${action}</button></div></article>`;
  }).join('');
}

export function homeAttentionMarkup(tables, esc) {
  const index=tables.findIndex(table=>table.yourTurn&&table.status==='playing');
  if(index<0)return '<p class="home-attention-quiet">No turns need your attention right now.</p>';
  const count=tables.filter(table=>table.yourTurn&&table.status==='playing').length;
  return `<div class="home-attention"><p><strong>${count===1?'Your turn at one table':`${count} tables need your move`}</strong><span>Timers keep running while you browse.</span></p><button type="button" data-attention-table="${esc(tables[index].code)}">Go to table ${index+1} →</button></div>`;
}

/**
 * Daily bonus card (Play tab). bonus comes from the server's account summary:
 * { available, streak, day, amount, nextAmount, capDay, resetsAt }. Empty when absent.
 */
export function dailyBonusMarkup(bonus, number) {
  if (!bonus || typeof bonus !== 'object') return '';
  const cap = Math.max(1, Number(bonus.capDay) || 7);
  const streak = Math.max(0, Number(bonus.streak) || 0), day = Math.max(1, Number(bonus.day) || 1);
  const filled = Math.min(streak, cap), current = bonus.available ? Math.min(day, cap) : 0;
  const steps = Array.from({ length: cap }, (_, i) => `<li class="bonus-step${i < filled ? ' done' : ''}${i + 1 === current ? ' today' : ''}"><span aria-hidden="true">${i + 1}</span></li>`).join('');
  const streakText = streak ? `${number(streak)}-day streak` : 'Start a streak today';
  const action = bonus.available
    ? `<button type="button" class="bonus-claim" data-claim-bonus>Claim +${number(bonus.amount)}</button>`
    : `<p class="bonus-done" role="status"><strong>+${number(bonus.amount)} claimed today</strong><span>Come back tomorrow for +${number(bonus.nextAmount)}</span></p>`;
  return `<section class="home-bonus${bonus.available ? ' ready' : ''}" aria-labelledby="home-bonus-title"><div class="bonus-head"><h2 id="home-bonus-title" tabindex="-1">Daily bonus</h2><span class="bonus-streak">${streakText}</span></div><ol class="bonus-steps" aria-label="${bonus.available ? `Day ${number(day)} of your streak` : `${number(streak)} days in a row`}; the bonus grows each day up to day ${number(cap)}">${steps}</ol>${action}<p class="bonus-note">Claim once a day (resets at midnight India time). Miss a day and the streak starts again.</p></section>`;
}
