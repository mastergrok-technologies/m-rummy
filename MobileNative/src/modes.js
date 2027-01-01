/** Game mode names, shared with the website. Points is the everyday game. */
import { dealCounts, modeDescription, modeFromKey, modeLabel, tableModeLabel } from '../../public/ui/game-modes.js';
export { modeDescription, modeLabel, tableModeLabel };
export const modes = [['points', 'Points'], ['pool-101', 'Pool 101'], ['pool-201', 'Pool 201'], ['deals', 'Deals']];
export const modeKey = ({ mode, target }) => mode === 'pool' ? `pool-${target}` : mode || 'points';
export const fromKey = (key, current) => modeFromKey(key, current);
export const deals = dealCounts.map(count => [count, `${count} deals`]);
/** Friends tables: how many players to wait for, and play points for each card point. */
export const seatChoices = [2, 3, 4, 5, 6].map(count => [count, `${count}`]);
export const valueChoices = [1, 2, 5, 10].map(value => [value, `${value}`]);
export const valueText = value => `Losing with 30 card points costs ${30 * value} play points.`;
export const botLevels = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
