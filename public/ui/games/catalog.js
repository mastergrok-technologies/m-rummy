/** The games besides rummy, for the picker, labels and the X-Games header. Rules live in server/games.php; docs/GAMES.md. */
import { antakshari } from './antakshari.js';
import { ludo } from './ludo.js';
import { mafia } from './mafia.js';
import { tambola } from './tambola.js';
import { teenPatti } from './teenpatti.js';
import { ticTacToe } from './tictactoe.js';

const tile = body => `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">${body}</svg>`;
export const rummy = Object.freeze({ key: 'rummy', name: 'Rummy', players: '2–6 players',
  icon: tile('<rect x="9" y="11" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(-12 18 24)"/><rect x="20" y="10" width="19" height="27" rx="3" fill="#fffdf8" stroke="#d8d3c6" transform="rotate(8 30 24)"/><path d="M30 17c-2.6 3-6 5-6 8a3.2 3.2 0 0 0 5.2 2.4L28 31h4l-1.2-3.600A3.2 3.2 0 0 0 36 25c0-3-3.4-5-6-8z" fill="#232a5c" transform="rotate(8 30 24)"/>') });
/** Each: key, name, players, icon, rules, lead, board(state, esc, local), and if it needs them badge(state, player), status(state), note(state),
 * motion(before, after), noDraws, manyBots (several bots from the home page; botCounts says how many, or one to three), points (what it is played for), noBots (people only), hint(state) (a line for the waiting room) and usesLocal (what this player
 * marked and chose on this device; app/games.js keeps it). */
export const games = Object.freeze({ tictactoe: Object.freeze({ key: 'tictactoe', ...ticTacToe,
  icon: tile('<path d="M19 8v32M30 8v32M8 19h32M8 30h32" stroke="#4b5280" stroke-width="2.5" stroke-linecap="round"/><path d="M10 10l5 5m0-5l-5 5M33 33l5 5m0-5l-5 5" stroke="#c33a2c" stroke-width="3" stroke-linecap="round"/><circle cx="24.5" cy="24.5" r="3.2" fill="none" stroke="#0e6b50" stroke-width="3"/>') }),
  ludo: Object.freeze({ key: 'ludo', ...ludo,
    icon: tile('<path d="M8 8h14v14H8z" fill="#c33a2c"/><path d="M26 8h14v14H26z" fill="#0e7a52"/><path d="M26 26h14v14H26z" fill="#d98c00"/><path d="M8 26h14v14H8z" fill="#2b4fb3"/><path d="M15 11.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM33 11.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM33 29.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM15 29.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z" fill="#fff"/>') }),
  tambola: Object.freeze({ key: 'tambola', ...tambola,
    icon: tile('<rect x="6" y="13" width="36" height="22" rx="3" fill="#fbe3b1" stroke="#d98c00" stroke-width="1.5"/><path d="M15 13v22M24 13v22M33 13v22M6 24h36" stroke="#d98c00"/><circle cx="19.5" cy="18.5" r="3.5" fill="#c33a2c"/><circle cx="37.5" cy="18.5" r="3.5" fill="#0e7a52"/><circle cx="10.5" cy="29.5" r="3.5" fill="#2b4fb3"/><circle cx="28.5" cy="29.5" r="3.5" fill="#c33a2c"/>') }),
  teenpatti: Object.freeze({ key: 'teenpatti', ...teenPatti,
    icon: tile('<g fill="#fffdf8" stroke="#d8d3c6"><rect x="15" y="9" width="17" height="25" rx="3" transform="rotate(-20 23 38)"/><rect x="15" y="9" width="17" height="25" rx="3"/><rect x="15" y="9" width="17" height="25" rx="3" transform="rotate(20 24 38)"/></g><path d="M29.500 17.500c1.500-2.600 5.500-1.200 4.800 2-.5 2.300-3.600 4-6 5-1.200-2.300-2.500-5.500-1.500-7.500 1-1.700 2.700-1 2.700.5z" fill="#c33a2c"/><circle cx="24" cy="39" r="6" fill="#d98c00" stroke="#fbe3b1" stroke-width="2"/>') }),
  mafia: Object.freeze({ key: 'mafia', ...mafia,
    icon: tile('<circle cx="24" cy="24" r="17" fill="#232a5c"/><path d="M31 10.500a9 9 0 1 0 6.500 14A13 13 0 0 1 31 10.500z" fill="#f0a21a"/><path d="M10 33h28c-2 5-7.500 8-14 8s-12-3-14-8z" fill="#c33a2c"/><path d="M13 33c1.500-3 4-4 6-4h8c2 0 4.500 1 6 4z" fill="#8f1f14"/>') }),
  antakshari: Object.freeze({ key: 'antakshari', ...antakshari,
    icon: tile('<rect x="18" y="6" width="12" height="21" rx="6" fill="#c33a2c"/><path d="M12 21a12 12 0 0 0 24 0M24 33v8M17 41h14" fill="none" stroke="#232a5c" stroke-width="2.500" stroke-linecap="round"/><path d="M38 8v9.500M38 8l5-1.500v3L38 11" fill="none" stroke="#d98c00" stroke-width="2" stroke-linejoin="round"/><circle cx="36" cy="17.500" r="2.500" fill="#d98c00"/>') }) });
/** How many bots this game offers, and the saved count if it is one of them. */
export const botCounts = game => game.botCounts || [1, 2, 3];
export const botCount = (game, saved) => botCounts(game).includes(saved) ? saved : botCounts(game)[0];
export const gameKinds = Object.keys(games);
/** A known game key; anything else is rummy. */
export const gameKey = value => Object.hasOwn(games, String(value)) ? String(value) : 'rummy';
/** The name of a table's or an invite's game, or '' for rummy, which has modes instead. */
export const gameName = item => games[item?.kind]?.name || '';
