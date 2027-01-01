/** Antakshari: the letter, whose song it is, the vote and the scores. Pure: the singing is on voice or in the room, the server counts the votes.
 * The phone app shares the names and words. */
export const songLetters = Object.freeze([...'ABCDEFGHIJKLMNOPRSTUVWYZ']);
const songs = number => `${number} ${number === 1 ? 'song' : 'songs'}`;
const nameOf = (state, id) => id === state.me ? 'You' : state.players.find(p => p.id === id)?.name || 'A player';
/** What I can do now: sing, vote, or nothing. */
export const songPart = state => state.status !== 'playing' ? '' : state.play.singer === state.me ? state.phase === 'sing' ? 'sing' : '' : state.phase === 'vote' ? 'vote' : '';
/** One line on what to do. */
export function songPrompt(state) {
  if (state.status !== 'playing') return '';
  const { letter, next, singer, votes } = state.play, mine = singer === state.me, who = nameOf(state, singer);
  if (state.phase === 'sing') return mine ? `Sing a song that starts with ${letter}. Then tap the letter it ended on.` : `Listen to ${who}. You vote when the song is over.`;
  if (mine) return `The others decide whether your song counts. It ended on ${next}.`;
  return state.me in votes ? `You voted ${votes[state.me] ? 'yes' : 'no'}. Waiting for the others.` : `Did ${who} sing a song from ${letter}, ending on ${next}?`;
}
/** One result in words. */
export function songNews(state, item) {
  const who = item.id === state.me ? 'You' : item.name, votes = item.yes || item.no ? ` (${item.yes} yes, ${item.no} no)` : '';
  return { song: `${who} sang from ${item.from}. It counts${votes}, next letter ${item.to}.`, no: `${who} sang from ${item.from}, but it did not count${votes}.`, pass: `${who} passed on ${item.from}.`, late: `${who} ran out of time on ${item.from}.` }[item.what] || '';
}
/** Before the start: how to hear each other. */
export const songVoice = state => state.status !== 'lobby' ? '' : state.voiceEnabled ? 'Join voice before you start, or sit together in one room.' : 'Voice is not switched on here, so sit together in one room.';
export const songScore = (state, player) => state.play?.songs[player.id] === undefined ? '' : songs(Math.max(0, state.play.songs[player.id]));
export const songClock = state => state.phase === 'vote' ? 'Vote ends in' : 'Time left';
export const songRound = state => `Turn ${Math.min(state.play.of, (state.play.turns[state.play.singer] || 0) + 1)} of ${state.play.of}`;

export const antakshari = {
  name: 'Antakshari', players: '3–10 players', noDraws: true, noBots: true, hint: songVoice,
  lead: 'Sing from the letter the last song ended on. Join voice, or sit together in one room.',
  rules: ['You need voice for this game, unless you are all in one room. Join voice before you start.', 'On your turn sing a few lines of a song that starts with the letter shown. You have 90 seconds.', 'When you finish, tap the letter your song ended on.', 'The others vote on whether it counts. On equal votes it does.', 'If it counts you get a point, and the next player sings from your last letter.', 'If it does not count, or you pass, the next player gets the same letter.', 'Please do not repeat a song. If you hear one again, vote no.', 'Everyone sings three times. The most songs win.'],
  status(state) {
    if (state.status === 'playing') {
      const mine = state.play.singer === state.me, who = nameOf(state, state.play.singer);
      return state.phase === 'vote' ? mine ? 'Your song is being judged' : 'Does it count?' : mine ? 'Your turn to sing' : `${who} is singing`;
    }
    if (state.status !== 'finished' || state.result?.reason === 'left') return '';
    if (state.result.reason === 'nobody') return 'No song counted, so nobody wins';
    const { winners = [], names = [] } = state.result, score = songs(state.play.songs[winners[0]]);
    return winners.includes(state.me) ? winners.length > 1 ? `You share the win with ${score}` : `You win with ${score}!` : `${names.join(' and ')} ${winners.length > 1 ? 'share the win' : 'wins'} with ${score}`;
  },
  note(state) { const last = state.play?.news.at(-1); return last ? songNews(state, last) : ''; },
  badge(state, player) {
    const score = songScore(state, player), singing = state.status === 'playing' && state.play.singer === player.id, vote = state.status === 'playing' && state.phase === 'vote' ? state.play.votes[player.id] : undefined;
    return score ? `<span class="song-badge${singing ? ' song-singing' : ''}">${singing ? '<span aria-hidden="true">♪ </span><span class="sr-only">Singing, </span>' : ''}${score}${vote === undefined ? '' : vote ? ' · yes' : ' · no'}</span>` : '';
  },
  board(state, esc) {
    const play = state.play || {}, playing = state.status === 'playing', part = songPart(state), vote = play.votes?.[state.me];
    return `<div class="song">${playing ? `<div class="song-letter" role="img" aria-label="Sing from ${esc(play.letter)}">${esc(play.letter)}</div><p class="song-clock">${songRound(state)} · ${songClock(state)} <b data-deadline-clock></b></p><p class="song-prompt" role="status">${esc(songPrompt(state))}</p>` : ''}
      ${part === 'sing' ? `<div class="song-keys" role="group" aria-label="The letter your song ended on">${songLetters.map(letter => `<button type="button" data-game-move='{"letter":"${letter}"}' aria-label="Ended on ${letter}">${letter}</button>`).join('')}</div><button type="button" class="button felt-outline" data-game-move='{"pass":true}'>Pass</button>` : ''}
      ${part === 'vote' ? `<div class="song-vote" role="group" aria-label="Does the song count?"><button type="button" class="button felt-outline" aria-pressed="${vote === false}" data-game-move='{"vote":false}'>No</button><button type="button" class="button cream" aria-pressed="${vote === true}" data-game-move='{"vote":true}'>Yes, it counts</button></div>` : ''}
      ${play.news?.length > 1 ? `<details class="song-news" data-keep="news"><summary>Songs so far</summary><ol>${play.news.map(item => `<li>${esc(songNews(state, item))}</li>`).join('')}</ol></details>` : ''}</div>`;
  },
};
