/** Tic Tac Toe: the board and its words. Pure: the server decides every move. */
const marks = {
  X: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M9 9l22 22M31 9L9 31" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>',
  O: '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="12" fill="none" stroke="currentColor" stroke-width="6"/></svg>',
};
const place = cell => `Row ${Math.floor(cell / 3) + 1}, column ${cell % 3 + 1}`;

export const ticTacToe = {
  name: 'Tic Tac Toe', players: '2 players',
  lead: 'Three in a row wins. Quick games against a friend or a bot.',
  rules: ['Take turns placing your mark on an empty square.', 'Three in a row wins: across, down or diagonally.', 'If the board fills up first, it’s a draw.', 'X goes first, and the first turn changes hands every game.'],
  /** The mark beside a player's name. */
  badge: (state, player) => { const mark = state.play?.marks?.[player.id]; return marks[mark] ? `<span class="ttt-badge ttt-${mark}" role="img" aria-label="Plays ${mark}">${marks[mark]}</span>` : ''; },
  board(state) {
    const cells = state.play?.cells || Array(9).fill(''), mine = state.status === 'playing' && state.turn === state.me, line = state.result?.line || [];
    return `<div class="ttt-board" role="group" aria-label="Tic Tac Toe board">${cells.map((mark, cell) => {
      const known = marks[mark] ? mark : '';
      return `<button type="button" class="ttt-cell${known ? ` ttt-${known}` : ''}${line.includes(cell) ? ' ttt-win' : ''}${state.play?.last === cell ? ' ttt-last' : ''}" data-game-move='{"cell":${cell}}' aria-label="${place(cell)}: ${known || 'empty'}"${known || !mine ? ' disabled' : ''}>${marks[known] || ''}</button>`;
    }).join('')}</div>`;
  },
};
