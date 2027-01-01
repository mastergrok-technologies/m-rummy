import { passwordProblem } from '../../../public/ui/account-pages.js';
import { gameName } from '../../../public/ui/games/catalog.js';
import { modeLabel } from '../../../public/ui/game-modes.js';

/** What one line of the points history was for. */
export function eventTitle(event) {
  if (event.admin) return 'From the M Rummy team';
  if (event.type === 'signup') return 'Welcome bonus';
  if (event.type === 'daily') return 'Daily bonus';
  const what = event.kind ? gameName(event) || 'Game' : event.game ? `${modeLabel(event.game.mode, event.game.target)} game` : `Round ${event.round}`;
  return `${what} ${event.type === 'win' ? 'won' : 'played'}`;
}
export function eventDetail(event) {
  if (event.admin) return event.note || '';
  if (event.kind) return event.match ? `${event.match.winner} won the pot of ${event.match.pot}` : '';
  const result = event.game || event.match, penalty = result?.totalPenalty != null && event.game ? result.totalPenalty : result?.penalty;
  if (!result) return '';
  return event.type === 'win' ? `Table ${event.room}` : `${result.winner || 'Nobody'} won${penalty == null ? '' : `, you had ${penalty} penalty points`}`;
}
/** What is wrong with a new password before it is sent, or ''. The website's own checks, after the ones its form fields make. */
export function passwordIssue(current, next, again) {
  if (!current) return 'Enter your current password.';
  if (next.length < 10) return 'Use at least 10 characters for the new password.';
  return passwordProblem({ currentPassword: current, newPassword: next, confirmPassword: again });
}
