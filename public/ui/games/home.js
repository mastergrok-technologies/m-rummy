/** Home: the game tiles, and the page of the chosen game when it is not rummy. The caller owns the choice and requests. */
import { botLevelMarkup } from '../game-modes.js';
import { botCount as countFor, botCounts, games, rummy } from './catalog.js';

export function gamePickerMarkup(chosen) {
  return `<section class="game-picker" aria-labelledby="game-picker-title"><h2 id="game-picker-title">Choose a game</h2><div class="game-tiles">${[rummy, ...Object.values(games)].map(game => `<button type="button" class="game-tile" data-pick-game="${game.key}" aria-pressed="${game.key === chosen}">${game.icon}<strong>${game.name}</strong><small>${game.players}</small></button>`).join('')}</div></section>`;
}
const record = value => ({ played: 0, won: 0, drawn: 0, ...value });
/** How many bots to play against, for games with more than two seats. */
function botCountMarkup(game, saved) {
  const chosen = countFor(game, saved);
  return `<div class="bot-level" role="group" aria-label="Number of bots"><span class="bot-level-label" aria-hidden="true">Bots</span>${botCounts(game).map(count => `<button type="button" data-bot-count="${count}" aria-pressed="${count === chosen}">${count}</button>`).join('')}</div>`;
}
export function gameHomeMarkup(key, account, botLevel, number, botCount = 1) {
  const game = games[key], mine = record(account.games?.[key]);
  return `<section class="quick-play game-intro" aria-labelledby="game-intro-title"><div class="quick-play-head"><h2 id="game-intro-title">${game.name}</h2><span>${game.lead}</span></div>${game.noBots ? '<button type="button" class="quick-play-go" data-home-entry="create">Create a table</button>' : `${botLevelMarkup(botLevel)}${game.manyBots ? botCountMarkup(game, botCount) : ''}<button type="button" class="quick-play-go" data-play-bot>${game.manyBots ? 'Play against bots' : 'Play against a bot'}</button>`}</section>
    <section class="home-stats game-record" aria-labelledby="home-stats-title"><h2 id="home-stats-title">Your ${game.name} record</h2><dl>${[['Played', mine.played], ['Won', mine.won], ...(game.noDraws ? [] : [['Drawn', mine.drawn]])].map(([label, value]) => `<div><dt>${label}</dt><dd>${number(value)}</dd></div>`).join('')}</dl><p class="home-free">${game.points || 'Just for fun: no play points.'}${game.noBots ? ' For people only, without bots.' : ' Games with bots are not counted.'}</p></section>`;
}
export function gameGuideMarkup(key) {
  return `<section class="home-guide"><h2>How to play</h2><ol>${games[key].rules.map(rule => `<li>${rule}</li>`).join('')}</ol><div class="home-guide-links"><button type="button" class="text-button" data-account-view="feedback">Suggestion box →</button></div></section>`;
}
