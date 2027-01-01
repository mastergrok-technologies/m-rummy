/** The games besides rummy, for the picker, labels and the X-Games header. Rules live in server/games.php; docs/GAMES.md. */
import { ludo } from './ludo.js';
import { ticTacToe } from './tictactoe.js';

const tile = body => `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">${body}</svg>`;
export const rummy = Object.freeze({ key: 'rummy', name: 'Rummy', players: '2–6 players',
  icon: tile('<rect x="9" y="11" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(-12 18 24)"/><rect x="20" y="10" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(8 30 24)"/><path d="M30 17c-2.6 3-6 5-6 8a3.2 3.2 0 0 0 5.2 2.4L28 31h4l-1.2-3.600A3.2 3.2 0 0 0 36 25c0-3-3.4-5-6-8z" fill="#232a5c" transform="rotate(8 30 24)"/>') });
/** Each: key, name, players, icon, rules, lead, board(state, esc), and if it needs them badge(state, player), status(state), note(state),
 * motion(before, after), noDraws and manyBots (one to three bots from the home page). */
export const games = Object.freeze({ tictactoe: Object.freeze({ key: 'tictactoe', ...ticTacToe,
  icon: tile('<path d="M19 8v32M30 8v32M8 19h32M8 30h32" stroke="#4b5280" stroke-width="2.5" stroke-linecap="round"/><path d="M10 10l5 5m0-5l-5 5M33 33l5 5m0-5l-5 5" stroke="#c33a2c" stroke-width="3" stroke-linecap="round"/><circle cx="24.5" cy="24.5" r="3.2" fill="none" stroke="#0e6b50" stroke-width="3"/>') }),
  ludo: Object.freeze({ key: 'ludo', ...ludo,
    icon: tile('<path d="M8 8h14v14H8z" fill="#c33a2c"/><path d="M26 8h14v14H26z" fill="#0e7a52"/><path d="M26 26h14v14H26z" fill="#d98c00"/><path d="M8 26h14v14H8z" fill="#2b4fb3"/><path d="M15 11.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM33 11.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM33 29.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM15 29.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z" fill="#fff"/>') }) });
export const gameKinds = Object.keys(games);
/** A known game key; anything else is rummy. */
export const gameKey = value => Object.hasOwn(games, String(value)) ? String(value) : 'rummy';
/** The name of a table's or an invite's game, or '' for rummy, which has modes instead. */
export const gameName = item => games[item?.kind]?.name || '';
