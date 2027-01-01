/** Ludo: the board, its tokens and its words. Pure: the server rolls the dice and decides every move. The phone app shares this file. */
export const ludoColors = Object.freeze([
  { name: 'Red', fill: '#c33a2c', soft: '#f3cdc7', mark: '<circle cx="12" cy="12" r="5"/>' },
  { name: 'Green', fill: '#0e7a52', soft: '#c4e6d6', mark: '<path d="M12 6.5l6 10.5H6z"/>' },
  { name: 'Yellow', fill: '#d98c00', soft: '#fbe3b1', mark: '<path d="M7.5 7.5h9v9h-9z"/>' },
  { name: 'Blue', fill: '#2b4fb3', soft: '#cbd6f5', mark: '<path d="M12 5.5l6.5 6.5-6.5 6.5L5.5 12z"/>' },
]);
const HOME = 56, run = (n, at) => Array.from({ length: n }, (_, i) => at(i));
/** The 52 shared squares as [column, row] on a 15 by 15 board, from red's start, clockwise. */
const track = [...run(5, i => [1 + i, 6]), ...run(6, i => [6, 5 - i]), [7, 0], ...run(6, i => [8, i]), ...run(6, i => [9 + i, 6]), [14, 7], ...run(6, i => [14 - i, 8]), ...run(6, i => [8, 9 + i]), [7, 14], ...run(6, i => [6, 14 - i]), ...run(6, i => [5 - i, 8]), [0, 7], [0, 6]];
const homePath = [i => [1 + i, 7], i => [7, 1 + i], i => [13 - i, 7], i => [7, 13 - i]];
const yards = [[0, 0], [9, 0], [9, 9], [0, 9]], finish = [[6.45, 7.5], [7.5, 6.45], [8.55, 7.5], [7.5, 8.55]];
const stars = [0, 8, 13, 21, 26, 34, 39, 47];
/** The middle of a place, in squares from the top left. Places count as in server/ludo.php. */
export function ludoPoint(color, token, place) {
  if (place < 0) return [yards[color][0] + 2 + token % 2 * 2, yards[color][1] + 2 + Math.floor(token / 2) * 2];
  if (place >= HOME) return finish[color];
  const [x, y] = place > 50 ? homePath[color](place - 51) : track[(color * 13 + place) % 52];
  return [x + 0.5, y + 0.5];
}
/** Every token with its point; tokens sharing a place stand side by side. */
export function ludoTokens(state) {
  const { colors = {}, tokens = {}, moves = [] } = state.play || {}, all = [];
  for (const player of state.players) for (const [token, place] of (tokens[player.id] || []).entries()) all.push({ key: `${player.id}:${token}`, id: player.id, name: player.name, token, place, color: colors[player.id], point: ludoPoint(colors[player.id], token, place), movable: state.status === 'playing' && state.turn === player.id && moves.includes(token) });
  const shared = new Map();
  for (const one of all) { const key = one.point.join(); shared.set(key, [...(shared.get(key) || []), one]); }
  for (const group of shared.values()) if (group.length > 1) group.forEach((one, i) => { one.crowded = true; one.point = [one.point[0] + (i % 2 ? 0.2 : -0.2), one.point[1] + (group.length > 2 ? Math.floor(i / 2) % 2 ? 0.2 : -0.2 : 0)]; });
  return all;
}
/** The points a token passes from one picture of the table to the next, for tokens that moved. */
export function ludoMotion(before, after) {
  const moved = [];
  for (const [id, tokens] of Object.entries(after.play?.tokens || {})) for (const [token, place] of tokens.entries()) {
    const from = before.play?.tokens?.[id]?.[token], color = after.play.colors[id]; if (from === undefined || from === place) continue;
    const steps = place > from ? run(place - from, i => from + 1 + i) : [place];
    moved.push({ key: `${id}:${token}`, points: [from, ...steps].map(step => ludoPoint(color, token, step)), sentBack: place < from });
  }
  return moved.sort((a, b) => a.sentBack - b.sentBack);
}
const star = ([x, y]) => { const points = run(10, i => { const r = i % 2 ? 0.16 : 0.38, a = Math.PI * (i / 5 - 0.5); return `${(x + 0.5 + r * Math.cos(a)).toFixed(2)},${(y + 0.5 + r * Math.sin(a)).toFixed(2)}`; }); return `<polygon points="${points.join(' ')}" fill="none" stroke="#4b5280" stroke-width="0.06"/>`; };
const square = ([x, y], fill) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}" stroke="#b9b7cc" stroke-width="0.04"/>`;
export const ludoBoard = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15" aria-hidden="true" focusable="false"><rect width="15" height="15" fill="#fffdf8"/>${yards.map(([x, y], c) => `<rect x="${x}" y="${y}" width="6" height="6" fill="${ludoColors[c].fill}"/><rect x="${x + 0.9}" y="${y + 0.9}" width="4.2" height="4.2" rx="0.6" fill="#fffdf8"/>${run(4, i => { const [cx, cy] = ludoPoint(c, i, -1); return `<circle cx="${cx}" cy="${cy}" r="0.62" fill="${ludoColors[c].soft}"/>`; }).join('')}`).join('')}${track.map((at, i) => square(at, i % 13 === 0 ? ludoColors[i / 13].soft : '#fffdf8')).join('')}${homePath.map((at, c) => run(5, i => square(at(i), ludoColors[c].soft)).join('')).join('')}${stars.map(i => star(track[i])).join('')}${[[6, 6, 6, 9], [6, 6, 9, 6], [9, 6, 9, 9], [6, 9, 9, 9]].map(([a, b, x, y], c) => `<polygon points="${a},${b} ${x},${y} 7.5,7.5" fill="${ludoColors[c].fill}" stroke="#fffdf8" stroke-width="0.06"/>`).join('')}</svg>`;

const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
/** A die face, or '' before the first roll. */
export const dieFace = value => pips[value] && value ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${pips[value].map(i => `<circle cx="${6 + i % 3 * 6}" cy="${6 + Math.floor(i / 3) * 6}" r="2.2" fill="#232a5c"/>`).join('')}</svg>` : '';
const nameOf = (state, id) => state.players.find(p => p.id === id)?.name || 'A player';
const tokenState = place => place < 0 ? 'in the yard' : place >= HOME ? 'home' : place > 50 ? `on the home path, ${HOME - place} to go` : `${HOME - place} squares from home`;

export const ludo = {
  name: 'Ludo', players: '2–4 players', noDraws: true, manyBots: true,
  lead: 'Race your four tokens home. Play friends, bots, or both.',
  rules: ['Roll a six to bring a token out of the yard.', 'Move clockwise around the board, then up your own coloured path.', 'Landing on another player’s token sends it back to the yard.', 'Tokens on a star or a coloured start square are safe.', 'A six, a capture or a token reaching home gives you another roll. Three sixes in a row lose the turn.', 'You need the exact number to get home. The first player with all four tokens home wins.'],
  status(state) {
    if (state.status !== 'playing') return ''; // The shared words will do.
    if (state.turn !== state.me) return `${nameOf(state, state.turn)} is playing…`;
    return state.phase === 'move' ? `You rolled ${state.play.dice}. Choose a token` : 'Your turn. Roll the dice';
  },
  /** What just happened, in words. */
  note(state) {
    const last = state.play?.last; if (!last) return '';
    const who = last.id === state.me ? 'You' : nameOf(state, last.id), rolled = `${who} rolled ${last.dice}`;
    if (last.what === 'none') return `${rolled}: no move`;
    if (last.what === 'sixes') return `${who} rolled a third six and lost the turn`;
    if (last.what === 'hit') return `${rolled} and sent ${(last.hit || []).map(id => id === state.me ? 'you' : nameOf(state, id)).join(' and ')} back`;
    if (last.what === 'home') return `${rolled} and brought a token home`;
    return last.what === 'out' ? `${rolled} and brought a token out` : rolled;
  },
  badge(state, player) {
    const color = ludoColors[state.play?.colors?.[player.id]], roll = dieFace(state.play?.rolls?.[player.id]); if (!color) return '';
    return `<span class="ludo-badge ludo-${color.name.toLowerCase()}" role="img" aria-label="${color.name}"><svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true" focusable="false">${color.mark}</svg></span>${roll ? `<span class="ludo-roll" role="img" aria-label="Last roll ${Number(state.play.rolls[player.id])}">${roll}</span>` : ''}`;
  },
  board(state, esc) {
    const mine = state.status === 'playing' && state.turn === state.me, roll = mine && state.phase === 'roll', shown = state.play?.dice || state.play?.last?.dice;
    return `<div class="ludo-board" role="group" aria-label="Ludo board">${ludoBoard}${ludoTokens(state).map(one => {
      const color = ludoColors[one.color], label = esc(`${color.name} token ${one.token + 1}${one.id === state.me ? ', yours' : `, ${one.name}`}: ${tokenState(one.place)}`);
      const classes = `ludo-token ludo-${color.name.toLowerCase()}${one.crowded ? ' ludo-crowded' : ''}`, place = `data-piece="${esc(one.key)}" data-x="${one.point[0] / 0.15}" data-y="${one.point[1] / 0.15}"`, face = `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true" focusable="false">${color.mark}</svg>`;
      return mine && one.movable ? `<button type="button" class="${classes} ludo-movable" ${place} data-game-move='{"token":${one.token}}' aria-label="Move ${label}">${face}</button>` : `<span class="${classes}" ${place} role="img" aria-label="${label}">${face}</span>`;
    }).join('')}</div>${state.status === 'playing' ? `<div class="ludo-dice"><button type="button" class="ludo-die${roll ? ' ludo-die-ready' : ''}" data-game-move='{"roll":true}' aria-label="${roll ? 'Roll the dice' : shown ? `Dice: ${Number(shown)}` : 'Dice'}"${roll ? '' : ' disabled'}>${dieFace(shown) || '<span aria-hidden="true">?</span>'}</button><strong aria-hidden="true">${roll ? 'Tap to roll' : ''}</strong></div>` : ''}`;
  },
  motion: ludoMotion,
};
