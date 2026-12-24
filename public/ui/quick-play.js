/** Quick Play card (home Play tab) and the countdown line on quick tables. The caller owns the choice and the request. */
export const quickModes = Object.freeze([['points', 0, 'Points'], ['pool', 101, 'Pool 101'], ['pool', 201, 'Pool 201'], ['deals', 2, 'Deals 2']]);
export const quickKey = (mode, target) => `${mode}-${mode === 'points' ? 0 : target}`;

export function quickPlayMarkup(choice = { mode: 'points', target: 0 }) {
  const chosen = quickKey(choice.mode, choice.target);
  const pills = quickModes.map(([mode, target, label]) => `<button type="button" data-quick-mode="${quickKey(mode, target)}" aria-pressed="${quickKey(mode, target) === chosen}">${label}</button>`).join('');
  return `<section class="quick-play" aria-labelledby="quick-play-title"><div class="quick-play-head"><h2 id="quick-play-title">Quick Play</h2><span>Join players now, or bots fill the seats</span></div><div class="quick-play-modes" role="group" aria-label="Game mode for Quick Play">${pills}</div><button type="button" class="quick-play-go" data-quick-play>Play now</button></section>`;
}
/** Seconds until a quick table deals, never negative. now is the server-aligned clock. */
export function quickSeconds(startAt, now) {
  return Number.isFinite(startAt) ? Math.max(0, Math.ceil((startAt - now) / 1000)) : null;
}
/** "Dealing in 12 s" banner for a table that deals itself: a quick table, or any Points table between rounds. */
export function quickBannerMarkup(state, now) {
  if (!(state?.quick || state?.quickStartAt) || state.status === 'playing') return '';
  const seconds = quickSeconds(state.quickStartAt, now);
  const lone = state.players.filter(p => !p.bot).length === 1;
  const what = state.status === 'lobby' ? 'First deal' : 'Next deal';
  const text = seconds === null ? `${what} starts when the table is ready` : `${what} in <strong data-quick-countdown>${seconds}</strong> s`;
  return `<p class="quick-banner" role="status">${state.quick ? '<span class="quick-banner-tag">Quick Play</span>' : ''}<span>${text}${lone && state.status === 'lobby' ? ' · practice bots fill empty seats' : ''}</span></p>`;
}
