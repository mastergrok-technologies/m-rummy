import { tableStandings } from '../board-state.js';
import { modeLabel } from './game-modes.js';

const points = count => `${count} ${Math.abs(count) === 1 ? 'point' : 'points'}`;
/** The table's points as a plain message to share. Names, points and results only: never cards or the table code. */
export function scoreSummary(state) {
  const { result, game } = state, over = state.mode !== 'points' && !!game?.over, last = state.history?.[0];
  const seated = new Set(state.players.map(player => player.id)), gone = (state.status === 'finished' && result?.scores || []).filter(score => !seated.has(score.id));
  const lines = tableStandings(state.players.filter(player => !player.late)).map(player => `${player.place}. ${player.name}: ${points(player.total)}${player.eliminated ? ' (out)' : ''}`);
  lines.push(...gone.map(score => `${score.name}: ${points(score.total)} (left)`));
  const paid = Object.entries(state.status === 'finished' && result?.pointsAward?.deltas || {}).filter(([, delta]) => delta).map(([id, delta]) => [state.players.find(player => player.id === id)?.name || gone.find(score => score.id === id)?.name, delta]).filter(([name]) => name);
  return [`M Rummy, ${modeLabel(state.mode, state.target)}`,
    over ? game.winnerName ? `${game.winnerName} won the game` : 'Game over' : last ? `Round ${last.round}: ${last.winner} won` : '',
    '', ...lines, '', 'Fewer points is better.',
    paid.length ? `Play points: ${paid.map(([name, delta]) => `${name} ${delta > 0 ? '+' : '−'}${Math.abs(delta)}`).join(', ')}` : '',
  ].filter((line, i, all) => line || (i > 1 && i < all.length - 1)).join('\n');
}
