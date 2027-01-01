import * as antakshari from './Antakshari.js';
import * as ludo from './Ludo.js';
import * as mafia from './Mafia.js';
import * as tambola from './Tambola.js';
import * as teenpatti from './TeenPatti.js';
import * as tictactoe from './TicTacToe.js';
/** Each game's Board and Badge (on a line of its own with badgeBelow; no seats while playing with ownSeats; stageColor for the felt), under the name the server gives it. Words and rules come from the website (../public/ui/games/). */
export const boards = { tictactoe, ludo, tambola, teenpatti, mafia, antakshari };
