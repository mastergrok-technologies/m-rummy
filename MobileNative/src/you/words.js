import { modeLabel } from '../../../public/ui/game-modes.js';

/** What one line of the points history was for. */
export function eventTitle(event) {
  if (event.admin) return 'From the M Rummy team';
  if (event.type === 'signup') return 'Welcome bonus';
  if (event.type === 'daily') return 'Daily bonus';
  const what = event.game ? `${modeLabel(event.game.mode, event.game.target)} game` : `Round ${event.round}`;
  return `${what} ${event.type === 'win' ? 'won' : 'played'}`;
}
export function eventDetail(event) {
  if (event.admin) return event.note || '';
  const result = event.game || event.match, penalty = result?.totalPenalty != null && event.game ? result.totalPenalty : result?.penalty;
  if (!result) return '';
  return event.type === 'win' ? `Table ${event.room}` : `${result.winner || 'Nobody'} won${penalty == null ? '' : `, you had ${penalty} penalty points`}`;
}
