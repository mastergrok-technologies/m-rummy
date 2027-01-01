/** Teen Patti: the pot, your three cards, what you can do and the hands at a show. Pure: the server deals, counts and decides.
 * The phone app shares the names and words. */
const ranks = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }, suits = { S: ['♠', 'spades'], H: ['♥', 'hearts'], D: ['♦', 'diamonds'], C: ['♣', 'clubs'] };
const long = { 1: 'ace', 11: 'jack', 12: 'queen', 13: 'king' };
export const cardWords = card => `${long[card.rank] || card.rank} of ${suits[card.suit]?.[1]}`;
const amount = value => Number(value || 0).toLocaleString('en-IN');
export const pattiUnit = state => state.play?.real ? 'play points' : 'pretend chips';
const nameOf = (state, id) => id === state.me ? 'You' : state.players.find(p => p.id === id)?.name || 'A player';
/** My buttons in order: { move, label, main }. */
export function pattiActions(state) {
  const can = state.status === 'playing' && state.play?.options || {}, seen = !!state.play?.seen[state.me];
  if (can.answer) return [{ move: 'decline', label: 'Decline' }, { move: 'accept', label: 'Accept side show', main: true }];
  return [can.pack && { move: 'pack', label: 'Pack' }, can.side && { move: 'side', label: `Side show · ${amount(can.side)}` }, can.show !== undefined && { move: 'show', label: `Show · ${amount(can.show)}` },
    can.raise && { move: 'raise', label: `Raise · ${amount(can.raise)}` }, can.bet !== undefined && { move: 'bet', label: can.all ? `Everyone shows · ${amount(can.bet)}` : `${seen ? 'Chaal' : 'Blind'} · ${amount(can.bet)}`, main: true }].filter(Boolean);
}
/** One word on a player's part in the round, and what they put in. */
export function pattiSeat(state, player) {
  const { packed, seen, put } = state.play || {}; if (!put || put[player.id] === undefined) return null;
  const out = !!packed[player.id];
  return { word: out ? put[player.id] ? 'Packed' : 'Sitting out' : seen[player.id] ? 'Seen' : 'Blind', put: amount(put[player.id]), out };
}
/** The hands on the table: everyone's at a show, or the one I compared in a side show. */
export function pattiHands(state) {
  const shown = state.status === 'finished' && state.result?.hands || {}, compared = state.play?.compared || {};
  const open = Object.entries(shown).map(([id, hand]) => ({ id, name: nameOf(state, id), cards: hand.cards, rank: hand.name, won: !!state.result.winners?.includes(id) }));
  return [...open, ...Object.entries(compared).filter(([id]) => !shown[id]).map(([id, cards]) => ({ id, name: nameOf(state, id), cards, rank: 'Side show', won: false }))].filter(hand => hand.id !== state.me || state.status === 'finished');
}
/** What the round did to my balance, or ''. */
export function pattiChange(state) {
  if (state.status !== 'finished' || !state.result) return '';
  if (!state.result.real) return 'Pretend chips: no play points moved.';
  const change = state.result.deltas?.[state.me]; if (change === undefined) return '';
  return change > 0 ? `+${amount(change)} play points` : change < 0 ? `−${amount(-change)} play points` : 'No change to your play points.';
}
export const teenPatti = {
  name: 'Teen Patti', players: '3–6 players', noDraws: true, manyBots: true, botCounts: [2, 3, 5],
  lead: 'Three cards, one pot. Play blind, or look and pay double.',
  points: 'With friends the pot is play points, which have no cash value. With a bot at the table it is pretend chips, and your play points are safe.',
  rules: ['Everyone puts 10 in the pot and gets three cards.', 'On your turn bet to stay in, raise to double the stake, or pack.', 'You can look at your cards at any time. Once you have looked, you pay double.', 'From best to worst: trail (three of a kind), pure sequence, sequence, colour, pair, high card. A-K-Q is the best sequence, then A-2-3.', 'With two players left, either can pay for a show. If the hands are equal, the player who asked loses.', 'If you and the player before you have both looked, you can ask for a side show. The lower hand packs.', 'When the pot reaches 1,000, or someone bets their last points, everyone left shows.', 'When your time runs out you pack.', 'With friends you play for play points, never more than you have. With a bot at the table it is pretend chips.'],
  status(state) {
    const play = state.play; if (!play) return '';
    if (state.status === 'playing') {
      if (!play.side) return '';
      const asker = nameOf(state, play.side.from);
      return play.side.to === state.me ? `${asker} asks you for a side show` : `${asker} asked ${nameOf(state, play.side.to)} for a side show`;
    }
    if (state.status !== 'finished') return '';
    const { winners = [], names = [], pot } = state.result, mine = winners.includes(state.me);
    if (winners.length > 1) return mine ? 'You share the pot' : `${names.join(' and ')} share the pot`;
    return mine ? `You win the pot of ${amount(pot)}` : `${names[0]} wins the pot of ${amount(pot)}`;
  },
  note(state) {
    const last = state.play?.last, over = state.status === 'finished' && state.result;
    if (over && over.reason === 'limit') return 'The pot was full, so everyone showed.';
    if (over && over.reason === 'all') return 'A last bet, so everyone showed.';
    if (over && over.reason === 'packed') return 'Everyone else packed.';
    if (!last || state.play.side) return '';
    const who = last.id === state.me ? 'You' : last.name, paid = amount(last.amount);
    return { seen: `${who} looked at ${last.id === state.me ? 'your' : 'their'} cards`, pack: `${who} packed`, left: `${who} left and packed`, bet: `${who} bet ${paid}`, raise: `${who} raised to ${paid}`, show: `${who} asked for a show`, side: `${who} asked for a side show`, declined: `${who} declined the side show`, 'side-lost': `${who} lost the side show and packed` }[last.what] || '';
  },
  badge(state, player) {
    const seat = pattiSeat(state, player); return seat ? `<span class="patti-badge${seat.out ? ' patti-out' : ''}"><b>${seat.word}</b> ${seat.put}</span>` : '';
  },
  board(state, esc) {
    const play = state.play || {}, playing = state.status === 'playing', packed = !!play.packed?.[state.me], buttons = pattiActions(state), hands = pattiHands(state), change = pattiChange(state);
    const face = card => `<span class="patti-card${'HD'.includes(card.suit) ? ' patti-red' : ''}" role="img" aria-label="${cardWords(card)}"><b>${ranks[card.rank] || Number(card.rank)}</b><i>${suits[card.suit]?.[0]}</i></span>`, back = '<span class="patti-card patti-back"></span>';
    const own = play.hand ? play.hand.map(face).join('') : back.repeat(3);
    const mine = play.dealt && (playing || !hands.some(hand => hand.id === state.me)) ? `<div class="patti-mine${packed ? ' patti-packed' : ''}"><div class="patti-cards" role="group" aria-label="${play.hand ? 'Your cards' : 'Your cards, face down'}">${own}</div><p class="patti-hand-name">${play.hand ? esc(play.handName) : ''}${packed && playing ? `${play.hand ? ' · ' : ''}You packed` : ''}</p>${playing && !play.hand && !packed ? '<button type="button" class="button felt-outline patti-see" data-game-move=\'{"move":"see"}\'>See my cards</button>' : ''}</div>` : playing ? '<p class="patti-hand-name">You sit this round out: you need 10 play points.</p>' : '';
    return `<div class="patti"><div class="patti-pot"><span>Pot</span><strong>${amount(play.pot)}</strong><small>${pattiUnit(state)}${playing ? ` · everyone shows at ${amount(play.limit)}` : ''}</small></div>
      ${change ? `<p class="patti-change">${change}</p>` : ''}
      ${hands.length ? `<ul class="patti-hands" aria-label="Cards shown">${hands.map(hand => `<li class="${hand.won ? 'patti-won' : ''}"><span class="patti-who"><strong>${esc(hand.name)}</strong><small>${esc(hand.rank)}${hand.won ? ' · wins' : ''}</small></span><span class="patti-cards patti-small">${hand.cards.map(face).join('')}</span></li>`).join('')}</ul>` : ''}
      ${mine}${buttons.length ? `<div class="patti-actions" role="group" aria-label="Your turn">${buttons.map(one => `<button type="button" class="button ${one.main ? 'cream' : 'felt-outline'}" data-game-move='{"move":"${one.move}"}'>${one.label}</button>`).join('')}</div>` : ''}
      ${playing && play.dealt && !packed ? `<p class="patti-left">You have ${amount(play.left)} ${pattiUnit(state)} left</p>` : ''}</div>`;
  },
};
