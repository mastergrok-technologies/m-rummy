/** Mafia (Werewolf): your secret role, the town, the night's choice, the talk and the vote. Pure: the server keeps every secret.
 * The phone app shares the names and words. */
export const mafiaRoles = Object.freeze({
  mafia: { name: 'Mafia', help: 'Each night choose someone to kill. By day, do not get caught.', ask: 'Choose someone to kill' },
  doctor: { name: 'Doctor', help: 'Each night choose someone to save. You may save yourself, but nobody two nights running.', ask: 'Choose someone to save' },
  detective: { name: 'Detective', help: 'Each night find out whether one player is Mafia.', ask: 'Choose someone to check' },
  villager: { name: 'Villager', help: 'Sleep at night. By day, work out who the Mafia are and vote them out.', ask: 'You are asleep. Wait for the morning.' },
});
const count = (number, one, many) => `${number} ${number === 1 ? one : many}`;
const nameOf = (state, id) => id === state.me ? 'You' : state.play.town.find(one => one.id === id)?.name || 'A player';
export const mafiaOut = state => !!state.play?.town.find(one => one.id === state.me)?.out;
const byNight = state => state.status === 'playing' && state.phase === 'night';
/** Everyone in the game, with what I may know: { id, name, out, role, tag, votes, chosen, move }. move: what a tap sends, or null. */
export function mafiaTown(state) {
  const { town = [], targets = [], picks = {}, votes = {}, checks = {} } = state.play || {}, voting = state.status === 'playing' && state.phase === 'vote';
  return town.map(one => {
    const partners = Object.entries(picks).filter(([who, target]) => who !== state.me && target === one.id).map(([who]) => nameOf(state, who));
    const tags = [one.role && mafiaRoles[one.role].name, !one.role && one.id in checks && (checks[one.id] ? 'Mafia, you found out' : 'Not Mafia'), one.out && { killed: 'killed', voted: 'voted out', left: 'left' }[one.out], partners.length && `${partners.join(' and ')} chose`].filter(Boolean);
    return { id: one.id, name: one.id === state.me ? `${one.name} (you)` : one.name, out: !!one.out, role: one.role, tag: tags.join(', '), votes: voting ? Object.entries(votes).filter(([, target]) => target === one.id).map(([who]) => nameOf(state, who)) : [],
      chosen: (voting ? votes : picks)[state.me] === one.id, move: targets.includes(one.id) ? { [voting ? 'vote' : 'pick']: one.id } : null };
  });
}
/** What I should do now. */
export function mafiaPrompt(state) {
  const play = state.play; if (state.status !== 'playing' || !play) return '';
  if (mafiaOut(state)) return 'You are out. Watch how it ends, and keep what you know to yourself.';
  if (state.phase === 'day') return 'Who are the Mafia? Talk it over in the chat or on voice.';
  if (state.phase === 'vote') return play.votes[state.me] ? 'You voted. You can change it until everyone has.' : 'Vote for someone, or for nobody.';
  const mine = play.picks[state.me], known = play.checks[mine];
  if (!mine) return play.role !== 'villager' && !play.targets.length ? 'Nothing left for you to do tonight.' : mafiaRoles[play.role].ask;
  if (play.role === 'detective') return `${nameOf(state, mine)} ${known ? 'is Mafia!' : 'is not Mafia.'}`;
  const split = new Set(Object.values(play.picks)).size > 1;
  return `You chose ${mine === state.me ? 'yourself' : nameOf(state, mine)}.${split ? ' The Mafia must agree before the night ends.' : ''}`;
}
/** The buttons below the town: { move, label, on }. */
export function mafiaActions(state) {
  const play = state.play; if (state.status !== 'playing' || !play || mafiaOut(state)) return [];
  if (state.phase === 'day') { const on = play.ready.includes(state.me); return [{ move: { ready: true }, label: `${on ? 'Waiting to vote' : 'Ready to vote'} · ${play.ready.length} of ${play.need}`, on }]; }
  if (state.phase === 'vote') { const nobody = Object.values(play.votes).filter(target => target === 'none').length; return [{ move: { vote: 'none' }, label: `Nobody${nobody ? ` · ${count(nobody, 'vote', 'votes')}` : ''}`, on: play.votes[state.me] === 'none' }]; }
  return [];
}
/** One piece of news in words. */
export function mafiaNews(state, item) {
  const who = item.id === state.me ? 'You' : item.name, was = item.id === state.me ? 'were' : 'was', role = item.role ? ` (${mafiaRoles[item.role].name})` : '';
  return { quiet: 'Nobody died in the night.', nobody: 'The vote sent nobody away.', killed: `${who}${role} ${was} killed in the night.`, voted: `${who}${role} ${was} voted out.`, left: `${who}${role} left the game.` }[item.what] || '';
}
const clockLabel = { night: 'Morning in', day: 'Vote in', vote: 'Vote ends in' };
export const mafiaClock = state => clockLabel[state.phase] || '';

export const mafia = {
  name: 'Mafia', players: '5–12 players', noDraws: true, manyBots: true, botCounts: [4, 7, 9],
  lead: 'Secret roles, and someone is lying. Best with friends on voice.',
  rules: ['Everyone gets a secret role. Most are Villagers; with 8 players there are two Mafia, and with 12 there are three.', 'At night the Mafia choose someone to kill, the Doctor someone to save, and the Detective finds out whether one player is Mafia.', 'In the morning you hear who died. Talk it over, then vote.', 'The player with the most votes is out and shows their role. On equal votes nobody goes.', 'The town wins when no Mafia are left. The Mafia win when they are half of those still alive.', 'You win with your side, even if you are out by then.', 'The chat is closed at night, and for players who are out. On voice, please stay quiet then too.'],
  status(state) {
    const day = state.play?.day;
    if (state.status === 'playing') return { night: `Night ${day}`, day: `Day ${day}`, vote: 'Time to vote' }[state.phase] || '';
    if (state.status !== 'finished') return '';
    const mine = state.result.winners?.includes(state.me);
    return state.result.reason === 'mafia' ? `The Mafia win${mine ? '. So do you!' : ''}` : `The town wins${mine ? '. So do you!' : ''}`;
  },
  note(state) { const last = state.play?.news.at(-1); return last ? mafiaNews(state, last) : ''; },
  board(state, esc) {
    const play = state.play || {}, playing = state.status === 'playing', role = mafiaRoles[play.role], actions = mafiaActions(state), prompt = mafiaPrompt(state);
    const person = one => {
      const inside = `<strong>${esc(one.name)}</strong><small>${esc(one.tag)}</small>${one.votes.length ? `<span class="mafia-votes">${count(one.votes.length, 'vote', 'votes')}: ${esc(one.votes.join(', '))}</span>` : ''}`, name = `mafia-person${one.out ? ' mafia-out' : ''}${one.role === 'mafia' ? ' mafia-bad' : ''}${one.chosen ? ' mafia-chosen' : ''}`;
      return `<li>${one.move ? `<button type="button" class="${name}" aria-pressed="${one.chosen}" data-game-move="${esc(JSON.stringify(one.move))}">${inside}</button>` : `<div class="${name}">${inside}</div>`}</li>`;
    };
    return `<div class="mafia${byNight(state) ? ' mafia-night' : ''}">${role ? `<details class="mafia-role" data-keep="role" open><summary>Your role</summary><p><strong>${role.name}</strong>${role.help}</p></details>` : ''}
      ${playing ? `<p class="mafia-clock">${mafiaClock(state)} <b data-deadline-clock></b></p>` : ''}${prompt ? `<p class="mafia-prompt" role="status">${esc(prompt)}</p>` : ''}
      ${actions.map(one => `<button type="button" class="button ${state.phase === 'day' && !one.on ? 'cream' : 'felt-outline'}" aria-pressed="${one.on}" data-game-move='${JSON.stringify(one.move)}'>${one.label}</button>`).join('')}
      <ul class="mafia-town" aria-label="The town">${mafiaTown(state).map(person).join('')}</ul>
      ${play.news?.length > 1 ? `<details class="mafia-news" data-keep="news"><summary>What happened so far</summary><ol>${play.news.map(item => `<li>${esc(mafiaNews(state, item))}</li>`).join('')}</ol></details>` : ''}</div>`;
  },
};
