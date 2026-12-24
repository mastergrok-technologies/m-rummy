/** Shared fixtures and helpers for the ui-modules tests. */

export const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
export const gameplayHelpers = {
  esc,
  number: String,
  card: c => `<span class="card">${c?.id || ''}</span>`,
  seatAvatar: () => 'A',
  turnText: () => 'Your turn',
  ranks: { 5: '5' }
};
export const gameplayState = () => ({
  status: 'playing', phase: 'draw', me: 'me', host: 'me', turn: 'me', code: 'ABC123', round: 1,
  hand: Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, rank: i + 1, suit: 'H' })),
  players: [{ id: 'me', name: 'Me', total: 0, turns: 0, count: 13 }, { id: 'friend', name: '<Friend>', total: 5, count: 13 }],
  indicator: { id: 'joker', rank: 5, suit: 'C' }, wildRank: 5, stockCount: 70,
  topDiscard: { id: 'discard', rank: 7, suit: 'S' }, messages: [], activity: [], history: []
});
export const numberIN = value => Number(value || 0).toLocaleString('en-IN');
export const roundNumber = n => Number(n).toLocaleString('en-IN');
export const savedRound = (extra = {}) => ({ id: 'a'.repeat(32), time: Date.UTC(2026, 11, 20, 10), room: 'ABCDEF123456', round: 4, mode: 'points', target: 0, deal: 0,
  winnerName: 'Priya <b>', reason: 'declaration', won: false, players: 3, practice: false, penalty: 34, total: 52, dropped: false, earned: 0,
  gameOver: false, gameWinnerName: '', wonGame: false, ...extra });
