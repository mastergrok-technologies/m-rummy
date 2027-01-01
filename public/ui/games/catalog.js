/** The games besides rummy, for the picker, labels and the X-Games header. Rules live in server/games.php; docs/GAMES.md. */
import { ticTacToe } from './tictactoe.js';

const tile = body => `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">${body}</svg>`;
export const rummy = Object.freeze({ key: 'rummy', name: 'Rummy', players: '2–6 players',
  icon: tile('<rect x="9" y="11" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(-12 18 24)"/><rect x="20" y="10" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(8 30 24)"/><path d="M30 17c-2.6 3-6 5-6 8a3.2 3.2 0 0 0 5.2 2.4L28 31h4l-1.2-3.600A3.2 3.2 0 0 0 36 25c0-3-3.4-5-6-8z" fill="#232a5c" transform="rotate(8 30 24)"/>') });
/** Each: key, name, players, icon, rules, lead, board(state, esc), status(state). */
export const games = Object.freeze({ tictactoe: Object.freeze({ key: 'tictactoe', ...ticTacToe,
  icon: tile('<path d="M19 8v32M30 8v32M8 19h32M8 30h32" stroke="#4b5280" stroke-width="2.5" stroke-linecap="round"/><path d="M10 10l5 5m0-5l-5 5M33 33l5 5m0-5l-5 5" stroke="#c33a2c" stroke-width="3" stroke-linecap="round"/><circle cx="24.5" cy="24.5" r="3.2" fill="none" stroke="#0e6b50" stroke-width="3"/>') }) });
export const gameKinds = Object.keys(games);
/** A known game key; anything else is rummy. */
export const gameKey = value => Object.hasOwn(games, String(value)) ? String(value) : 'rummy';
/** The name of a table's or an invite's game, or '' for rummy, which has modes instead. */
export const gameName = item => games[item?.kind]?.name || '';
