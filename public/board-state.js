// Presentation helpers only. The PHP engine remains authoritative.
export function remainingSeconds(deadline, serverOffset, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now - serverOffset) / 1000));
}

export function reconcileGroups(value, hand) {
  const available = new Set(hand.map(card => card.id));
  const used = new Set();
  if (!Array.isArray(value)) return [];
  return value.flatMap(group => {
    if (!group || !Array.isArray(group.ids)) return [];
    const ids = group.ids.filter(id => {
      if (!available.has(id) || used.has(id)) return false;
      used.add(id); return true;
    });
    return ids.length ? [{ ids, title: ids.length === group.ids.length && typeof group.title === 'string' ? group.title : 'Group' }] : [];
  });
}

export function tableStandings(players) {
  // A tie stays a tie; sorting must not manufacture a winner.
  const sorted = [...players].sort((a, b) => a.total - b.total || a.name.localeCompare(b.name));
  return sorted.map((player, index) => ({ ...player, place: sorted.findIndex(p => p.total === player.total) + 1 }));
}

export function presencePresentation(value) {
  const labels = { online: 'Connected', away: 'Away', offline: 'Not responding', unknown: 'Status unknown', bot: 'Practice bot', reconnecting: 'Reconnecting' };
  const status = Object.hasOwn(labels, value) ? value : 'unknown';
  return { status, label: labels[status] };
}

/** Move one card to group `target` (an index, 'new' or 'loose'). Returns the same array for a no-op. */
export function moveCardToGroup(groups, cardId, target) {
  const from = groups.findIndex(group => group.ids.includes(cardId));
  const index = Number.isInteger(target) && target >= 0 && target < groups.length ? target : null;
  if (index === null && target !== 'new' && target !== 'loose') return groups;
  if (index !== null && index === from) return groups;
  if (target === 'loose' && from < 0) return groups;
  if (target === 'new' && from >= 0 && groups[from].ids.length === 1) return groups;
  const next = groups.map((group, i) => {
    const ids = group.ids.filter(id => id !== cardId);
    return { ...group, ids: i === index ? [...ids, cardId] : ids };
  });
  if (target === 'new') next.push({ ids: [cardId] });
  return next.filter(group => group.ids.length);
}
export const handIdentity = hand => JSON.stringify(hand.map(card => card.id).sort());
export function cardDescription(card) {
  if (!card) return '';
  if (card.rank === 0) return 'Printed joker';
  const rank = ({ 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' })[card.rank] || String(card.rank);
  return `${rank} of ${({ H: 'hearts', D: 'diamonds', C: 'clubs', S: 'spades' })[card.suit] || 'cards'}`;
}
/** How long to wait before asking the server again: quickly while someone else is playing, so their move shows at once. */
export const pollDelay = room => (room?.status === 'playing' && room.turn && room.turn !== room.me ? 500 : 1200);
/** Out of the round: the friend whose cards you chose to see, and who the Watch button shows next (null: your own cards). */
export function watching(room, id) {
  const friends = room?.watch || [], at = friends.findIndex(friend => friend.id === id);
  return { any: friends.length > 0, friend: friends[at] || null, next: friends[at + 1] || null };
}
/** After someone declares in Points: whether the table waits for your cards. */
export const arranging = room => !!room?.showdown?.waiting.includes(room.me);
/** Describe only the selected player's current, server-supplied phase. */
export function gameplayGuidance(room, selected) {
  const me = room.players.find(player => player.id === room.me);
  const picked = room.hand.filter(card => selected.has(card.id));
  const card = picked.length === 1 ? picked[0] : null;
  const base = { selectedCard: card, selectedCount: picked.length, canDiscard: false };
  if (room.status !== 'playing') return { ...base, step: 'finished', title: 'Round complete', detail: 'Review the results or wait for the next deal.' };
  if (me?.eliminated) return { ...base, step: 'watching', title: 'You’re out of this game', detail: 'Your total reached the pool limit. Watch the rest of the game, or leave the table.' };
  if (me?.spectator) return { ...base, step: 'watching', title: 'Sitting out this tie-break', detail: 'Only the tied players play this deal. The game ends when one of them has the lowest total.' };
  if (room.showdown) {
    if (arranging(room)) return { ...base, step: 'arrange', title: `${room.showdown.name} declared. Arrange your cards`, detail: 'Group your sequences and sets, then submit. Cards outside a valid group count against you.' };
    return { ...base, step: 'waiting', title: room.showdown.id === room.me ? 'You declared! Waiting for the others' : 'Waiting for the others', detail: 'The round is scored when everyone has submitted their cards.' };
  }
  if (me?.dropped && me.late) return { ...base, step: 'watching', title: 'You join at the next deal', detail: 'You start with the highest total at the table.' };
  if (me?.dropped) return { ...base, step: 'watching', title: 'You are watching this round', detail: 'You will rejoin when the next round starts.' };
  if (room.turn !== room.me) return { ...base, step: 'waiting', title: `${room.players.find(player => player.id === room.turn)?.name || 'Another player'} is playing`, detail: 'You can select and arrange your cards while you wait.' };
  if (room.phase === 'draw') return { ...base, step: 'draw', title: 'Your turn · Draw one card', detail: 'Choose the closed deck or an eligible card from the open deck.' };
  if (room.phase !== 'discard') return { ...base, step: 'waiting', title: 'Waiting for your table', detail: 'Actions resume after the next table update.' };
  if (!card) return { ...base, step: 'select', title: picked.length ? 'Choose just one discard' : 'Select your discard', detail: picked.length ? `${picked.length} cards selected. Tap cards again to unselect them, then pick one card to discard.` : 'Tap one card in your hand. Discard it, or declare when the rest of your hand is valid.' };
  if (card.id === room.drawnOpen) return { ...base, step: 'blocked', title: 'Choose a different discard', detail: 'You just picked this card from the open deck. It cannot be your discard on this turn.' };
  return { ...base, canDiscard: true, step: 'ready', title: `Selected: ${cardDescription(card)}`, detail: 'Discard this card to end your turn, or declare if the remaining 13 cards form a valid hand.' };
}
/** Why the selected card cannot be discarded now, in the player's words; '' when it can. */
export function discardBlocker(room, selected) {
  const guide = gameplayGuidance(room, selected);
  if (guide.canDiscard) return '';
  if (['finished', 'watching', 'waiting'].includes(guide.step)) return 'You can discard on your turn.';
  if (guide.step === 'draw') return 'Draw a card before you discard.';
  return guide.step === 'blocked' ? guide.detail : 'Drag a card here, or select one card first.';
}

export function recentChatState(previous, messages, me, read = false) {
  const keys=messages.map((m,i)=>m.id || `${m.time}:${m.playerId || m.name}:${i}`);
  const known=new Set(previous?.known || []), available=new Set(keys);
  const unread=new Set((previous?.unread || []).filter(key=>available.has(key)));
  if(previous) messages.forEach((message,i)=>{if(!known.has(keys[i])&&message.playerId!==me)unread.add(keys[i]);});
  return {known:keys,unread:read?[]:[...unread]};
}
export function roundOutcome(state) {
  if(state.status!=='finished'||!state.result)return null;
  const own=state.result.scores.find(score=>score.id===state.me);
  const award=state.result.pointsAward;
  return {won:state.result.winner===state.me,dropped:!!own?.dropped,penalty:own?.penalty??null,total:own?.total??null,reward:pointsDelta(award,state.me)};
}
/** Your signed play-points change from a settled award: + for the winner, − for a loser who paid. Older awards paid only the winner. */
export function pointsDelta(award, me) {
  if (!award?.eligible || award.deferred) return 0;
  if (award.deltas && typeof award.deltas === 'object' && !Array.isArray(award.deltas)) return Number(award.deltas[me]) || 0;
  return award.winner === me ? Number(award.amount) || 0 : 0;
}
/** Drop confirmation sentence. In pool, a drop that reaches the limit puts you out of the game. */
export function dropConsequence(state) {
  const me = state?.players?.find(player => player.id === state.me), cost = dropCost(state, me?.turns);
  if (state?.mode === 'pool' && me) {
    const total = (Number(me.total) || 0) + cost, target = Number(state.target) || 101;
    return total >= target ? `You’ll take ${cost} points, reach ${total} of ${target} and be out of this game.` : `You’ll take ${cost} points (${total} of ${target}) and play the next deal.`;
  }
  return `You’ll take ${cost} points and rejoin the next deal.`;
}
/** Leave confirmation: during a round it costs what a drop does. */
export function leaveConsequence(state) {
  const me = state?.players?.find(player => player.id === state.me);
  if (state?.status !== 'playing' || !me || me.spectator || me.dropped) return 'Your seat will be released. If you’re the host, another friend takes over.';
  if (state.kind) return 'You give up this game and leave the table.';
  if (state.showdown) return state.showdown.id === state.me ? 'You declared, so you still win this round.' : 'Your cards are scored as they best fit together, and you leave the table.';
  return `This round counts as a drop: you’ll take ${dropCost(state, me.turns)} points and leave the table.`;
}
/** Drop penalty: [first, middle] from the server, else 20/40. */
export function dropCost(state, turns) {
  const [first, middle] = Array.isArray(state?.dropPenalties) && state.dropPenalties.length === 2 ? state.dropPenalties : [20, 40];
  return (turns || 0) === 0 ? first : middle;
}
/** Groups for the local hand from the server's arrange result, plus a short toast. Only ids from `hand` are kept. */
export function arrangedGroups(result, hand, wildRank = 0) {
  const byId = new Map(hand.map(card => [card.id, card]));
  const titles = { pure: 'Pure sequence', sequence: 'Sequence', set: 'Set' };
  const groups = (Array.isArray(result?.groups) ? result.groups : []).map(group => {
    const cards = (group.ids || []).map(id => byId.get(id)).filter(Boolean);
    // Jokers (printed, or the wild rank outside a pure run) go last; an ace is high only beside natural high cards.
    const joker = card => card.rank === 0 || (group.type !== 'pure' && card.rank === wildRank);
    const highAce = group.type !== 'set' && cards.some(card => !joker(card) && card.rank >= 10);
    const rank = card => joker(card) ? 99 : card.rank === 1 && highAce ? 14 : card.rank;
    return { ids: cards.sort((a, b) => rank(a) - rank(b)).map(card => card.id), title: titles[group.type] || 'Group', type: group.type };
  }).filter(group => group.ids.length);
  const count = type => groups.filter(group => group.type === type).length;
  const pure = count('pure'), sequences = pure + count('sequence'), sets = count('set');
  const placed = new Set(groups.flatMap(group => group.ids)), loose = hand.filter(card => !placed.has(card.id)).length;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  let message = `Arranged: ${plural(sequences, 'sequence')}${pure && pure !== sequences ? ` (${pure} pure)` : ''}, ${plural(sets, 'set')}, ${loose} to place`;
  if (result?.valid && hand.length === 13) message += '. Your 13 cards form a valid declaration.';
  return { groups: groups.map(({ ids, title }) => ({ ids, title })), message, counts: { pure, sequences, sets, loose } };
}
/** Ungrouped card ids in display order: the stored manual order first, then any other ungrouped card in hand order
 * (a fresh draw lands at the end). Ids that left the hand, are grouped or repeat are dropped. */
export function looseCardIds(hand, groups, order) {
  const grouped = new Set((groups || []).flatMap(group => group.ids)), inHand = new Set(hand.map(card => card.id)), ids = [];
  for (const id of [...(Array.isArray(order) ? order : []), ...hand.map(card => card.id)]) {
    if (inHand.has(id) && !grouped.has(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
/**
 * Move one card to a drop position in your local arrangement. `drop` is { group, before, after }: `group` is a group
 * index, 'loose' or 'new'; `before`/`after` name the neighbouring card at the insertion point. A neighbour wins over
 * the index, so a drop measured on a slightly stale hand still lands beside the right card; a missing neighbour
 * falls back to the end of `group`. Returns { groups, loose } or null when nothing would change.
 */
export function moveCardInHand(groups, loose, cardId, drop = {}) {
  const lists = [...groups.map(group => [...group.ids]), [...loose]], looseAt = groups.length;
  const from = lists.findIndex(ids => ids.includes(cardId));
  if (from < 0) return null;
  if (drop.group === 'new' && from !== looseAt && lists[from].length === 1) return null;
  lists[from] = lists[from].filter(id => id !== cardId);
  const anchor = id => id != null && id !== cardId ? lists.findIndex(ids => ids.includes(id)) : -1;
  let target = -1, index = 0;
  if (drop.group === 'new') { lists.splice(looseAt, 0, [cardId]); groups = [...groups, { ids: [] }]; target = looseAt; }
  else if ((target = anchor(drop.before)) >= 0) index = lists[target].indexOf(drop.before);
  else if ((target = anchor(drop.after)) >= 0) index = lists[target].indexOf(drop.after) + 1;
  else if (drop.group === 'loose') { target = lists.length - 1; index = lists[target].length; }
  else if (Number.isInteger(drop.group) && drop.group >= 0 && drop.group < groups.length) { target = drop.group; index = lists[target].length; }
  else return null;
  if (drop.group !== 'new') lists[target].splice(index, 0, cardId);
  const nextLoose = lists.pop();
  const nextGroups = groups.map((group, i) => ({ ...group, ids: lists[i] })).filter(group => group.ids.length);
  const same = nextGroups.length === groups.length && nextGroups.every((group, i) => group.ids.join('\n') === groups[i].ids.join('\n')) && nextLoose.join('\n') === loose.join('\n');
  return same ? null : { groups: nextGroups, loose: nextLoose };
}
/** Insertion index for a pointer at `x` among fanned cards, given each card's left edge and width in order.
 * A fanned card shows only its left strip, so the split point is the middle of the visible part. */
export function insertionIndex(cards, x) {
  let index = 0;
  cards.forEach((card, i) => { const visible = i + 1 < cards.length ? Math.max(1, Math.min(card.width, cards[i + 1].left - card.left)) : card.width; if (x > card.left + visible / 2) index = i + 1; });
  return index;
}
/** Sound and vibration are on unless this browser turned them off. */
export function feedbackPreferences(preferences) {
  const value = preferences && typeof preferences === 'object' ? preferences : {};
  return { sound: value.sound !== false, vibration: value.vibration !== false };
}
/** Identity of your current turn ('' when it is not your turn). The deadline is reset only when a turn starts. */
export function turnKey(room) {
  const me = room?.players?.find(player => player.id === room.me);
  if (room?.showdown) return arranging(room) ? `${room.code}:${room.round}:${room.deadline}` : '';
  return room?.status === 'playing' && room.turn === room.me && me && !me.dropped ? `${room.code}:${room.round}:${room.deadline}` : '';
}
/** Feedback cues for one accepted snapshot of the table already shown: 'turn' when your turn has just started,
 * 'win' when you have just won the round or the game. A first load, a reload, switching tables or repeating a
 * snapshot plays nothing. */
export function feedbackCues(previous, next) {
  if (!previous || !next || previous.code !== next.code || next.version < previous.version) return [];
  const cues = [], turn = turnKey(next);
  if (turn && turn !== turnKey(previous)) cues.push('turn');
  const wonRound = previous.status === 'playing' && next.status === 'finished' && (next.result?.winners || [next.result?.winner]).includes(next.me);
  const wonGame = !previous.game?.over && next.game?.over && next.game.winner === next.me;
  if (wonRound || wonGame) cues.push('win');
  return cues;
}
