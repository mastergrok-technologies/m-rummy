/** Tambola (Housie): the caller, your ticket, the prizes and the board of numbers. Pure: the server calls the numbers and checks every claim.
 * The phone app shares the names and words. What you marked stays on your device: `local` is { marks: Set, auto, aloud }. */
export const tambolaPrizes = Object.freeze([['five', 'Early Five', 'Any five numbers'], ['top', 'Top Line', 'The five in the first row'], ['middle', 'Middle Line', 'The five in the second row'], ['bottom', 'Bottom Line', 'The five in the third row'], ['house', 'Full House', 'All fifteen numbers']]);
const title = prize => tambolaPrizes.find(([key]) => key === prize)?.[1] || 'a prize';
export const ticketNumbers = state => (state.play?.ticket || []).flat().filter(Boolean);
/** The numbers shown as marked: yours, or every called one with "Mark for me". Only called numbers count. */
export function markedNumbers(state, local) {
  const called = new Set(state.play?.called); return new Set(ticketNumbers(state).filter(n => called.has(n) && (local.auto || local.marks.has(n))));
}
/** Each prize for its button: who has it, and whether I may claim it now. */
export function prizeStates(state) {
  const { wins = {}, open = [], waiting } = state.play || {};
  return tambolaPrizes.map(([key, name, help]) => {
    const win = wins[key], mine = !!win?.ids.includes(state.me), names = win ? win.names.map((who, i) => win.ids[i] === state.me ? 'You' : who) : [];
    return { key, name, help, mine, taken: !!win, names, canClaim: state.status === 'playing' && open.includes(key) && !waiting, share: !!win && open.includes(key) };
  });
}
/** The number as the caller says it. */
export const spokenCall = number => number < 10 ? `Single number ${number}` : String(number);

export const tambola = {
  name: 'Tambola', players: '2–10 players', noDraws: true, manyBots: true, usesLocal: true,
  lead: 'Housie with a caller that never gets tired. Mark your ticket and claim first.',
  rules: ['Everyone gets a ticket with 15 numbers. A new number is called every few seconds.', 'Tap a number on your ticket when it is called, or switch on “Mark for me”.', 'Tap a prize to claim it: Early Five, the three lines, and Full House.', 'A wrong claim is announced, and you wait for the next number to claim again.', 'Players who claim the same prize before the next number share it.', 'Full House ends the game.'],
  status(state) {
    const count = state.play?.called.length || 0;
    if (state.status === 'playing') return count === 90 ? 'All 90 numbers are out. Claim now!' : count ? `Number ${state.play.called.at(-1)}` : 'Get ready…';
    if (state.status !== 'finished' || state.result?.reason === 'left') return '';
    if (state.result.reason === 'unclaimed') return 'Nobody claimed Full House';
    const winners = state.result.winners || [], names = (state.result.names || []).filter(Boolean);
    return winners.includes(state.me) ? winners.length > 1 ? 'Full House! You share the win' : 'Full House! You win' : `Full House for ${names.join(' and ')}`;
  },
  note(state) {
    const last = state.play?.last; if (!last) return '';
    const who = last.id === state.me ? 'You' : last.name;
    return last.what === 'won' ? `${who} won ${title(last.prize)}` : `${who} claimed ${title(last.prize)} too early`;
  },
  badge(state, player) {
    const count = Object.values(state.play?.wins || {}).filter(win => win.ids.includes(player.id)).length;
    return count ? `<span class="tambola-won" role="img" aria-label="${count} ${count === 1 ? 'prize' : 'prizes'} this game">★ ${count}</span>` : '';
  },
  board(state, esc, local = { marks: new Set(), auto: false, aloud: false }) {
    const play = state.play || {}, called = play.called || [], calledSet = new Set(called), marked = markedNumbers(state, local), playing = state.status === 'playing', now = called.at(-1);
    const ticket = `<div class="tambola-ticket" role="group" aria-label="Your ticket">${(play.ticket || []).map(row => row.map(n => n ? `<button type="button" class="tambola-number${marked.has(n) ? ' tambola-marked' : ''}" data-mark="${Number(n)}" aria-pressed="${marked.has(n)}"${playing && !local.auto ? '' : ' disabled'}>${Number(n)}</button>` : '<span class="tambola-blank"></span>').join('')).join('')}</div>`;
    const prizes = `<div class="tambola-prizes" role="group" aria-label="Prizes">${prizeStates(state).map(one => `<button type="button" class="tambola-prize${one.taken && !one.share ? ' tambola-taken' : ''}${one.mine ? ' tambola-mine' : ''}" data-game-move='{"claim":"${one.key}"}'${one.canClaim ? '' : ' disabled'}><strong>${one.name}</strong><small>${one.taken ? `${one.share ? 'Share with ' : ''}${esc(one.names.join(', '))}` : one.help}</small></button>`).join('')}</div>`;
    return `<div class="tambola">${playing ? `<div class="tambola-caller"><span class="tambola-ball" aria-hidden="true">${now ? Number(now) : '…'}</span><div class="tambola-recent"><span>${called.length} of 90 called · next in <b data-deadline-clock></b></span><span class="tambola-last" aria-label="Before that: ${called.slice(-6, -1).reverse().join(', ') || 'none'}">${called.slice(-6, -1).reverse().map(n => `<i>${Number(n)}</i>`).join('')}</span></div></div>` : ''}
      ${ticket}${playing ? `<div class="tambola-options"><button type="button" data-local-toggle="auto" aria-pressed="${!!local.auto}">Mark for me</button><button type="button" data-local-toggle="aloud" aria-pressed="${!!local.aloud}">Read numbers aloud</button></div>` : ''}${prizes}
      <details class="tambola-all" data-keep="numbers"><summary>All numbers</summary><div class="tambola-board">${Array.from({ length: 90 }, (_, i) => `<span class="${calledSet.has(i + 1) ? i + 1 === now ? 'tambola-now' : 'tambola-called' : ''}">${i + 1}</span>`).join('')}</div></details></div>`;
  },
};
