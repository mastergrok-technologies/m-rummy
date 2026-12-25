/** Your hand's arrangement and where each card sits. Plain calculations: no React, no network. */
import { insertionIndex, looseCardIds, moveCardInHand, reconcileGroups } from '../../../public/board-state.js';

const SUITS = [['S', 'Spades'], ['H', 'Hearts'], ['C', 'Clubs'], ['D', 'Diamonds'], ['J', 'Jokers']];
export const emptyArrangement = { groups: [], loose: [] };

/** Keep your groups when the hand changes: played cards go, a drawn card lands at the end. */
export function syncArrangement({ groups, loose }, hand) {
  const kept = reconcileGroups(groups, hand);
  return { groups: kept, loose: looseCardIds(hand, kept, loose) };
}
export function sortBySuit(hand) {
  const groups = SUITS.map(([suit, title]) => ({ title, ids: hand.filter(card => card.suit === suit).sort((a, b) => a.rank - b.rank).map(card => card.id) }));
  return { groups: groups.filter(group => group.ids.length), loose: [] };
}
export function groupCards({ groups, loose }, ids) {
  const picked = new Set(ids);
  const rest = groups.map(group => ({ ...group, ids: group.ids.filter(id => !picked.has(id)) })).filter(group => group.ids.length);
  return { groups: [...rest, { title: 'Group', ids: [...ids] }], loose: loose.filter(id => !picked.has(id)) };
}
/** Break one group up; its cards go back to the loose end of your hand. */
export function ungroup({ groups, loose }, index) {
  return { groups: groups.filter((_, i) => i !== index), loose: [...loose, ...(groups[index]?.ids || [])] };
}

/** One suit, no gaps left once `length` cards are counted; an ace is low or high, never both. */
function isRun(cards, length) {
  if (!cards.length || cards.some(card => card.suit !== cards[0].suit)) return false;
  return [1, 14].some(ace => {
    const ranks = cards.map(card => card.rank === 1 ? ace : card.rank), low = Math.min(...ranks), high = Math.max(...ranks);
    return new Set(ranks).size === ranks.length && high - low < length && length <= 13;
  });
}
/** 'pure', 'sequence', 'set' or null: the same tests as rummy_meld in server/rules.php. A label only; the server decides. */
export function meldType(cards, wildRank) {
  if (cards.length < 3) return null;
  if (cards.every(card => card.rank) && isRun(cards, cards.length)) return 'pure';
  const natural = cards.filter(card => card.rank && card.rank !== wildRank);
  if (isRun(natural, cards.length)) return 'sequence';
  const alike = natural.length && natural.every(card => card.rank === natural[0].rank) && new Set(natural.map(card => card.suit)).size === natural.length;
  return alike && cards.length <= 4 ? 'set' : null;
}
const cardPoints = (card, wildRank) => !card.rank || card.rank === wildRank ? 0 : card.rank === 1 ? 10 : Math.min(10, card.rank);
/**
 * What each group would cost you if someone declared now: the rules of rummy_grouped_penalty in server/showdown.php.
 * A pure sequence is always safe; every other set and sequence only beside a pure one and a second sequence.
 */
export function groupCosts(lists, wildRank) {
  const groups = lists.map(cards => ({ type: meldType(cards, wildRank), points: cards.reduce((sum, card) => sum + cardPoints(card, wildRank), 0) }));
  const allSafe = groups.some(group => group.type === 'pure') && groups.filter(group => group.type && group.type !== 'set').length >= 2;
  return groups.map(group => ({ ...group, points: group.type === 'pure' || (group.type && allSafe) ? 0 : group.points }));
}
export const moveCard = (arrangement, id, drop) => (drop && moveCardInHand(arrangement.groups, arrangement.loose, id, drop)) || arrangement;

const GAP = 14, MIN_STEP = 20;
/**
 * One row, centred: cards overlap inside a group and groups stand apart. A crowded hand tightens the overlap first,
 * then the space between groups, so every card stays on screen. `skip` leaves out a card that is on its way to a pile.
 */
export function layoutHand({ groups, loose }, { width, cardWidth, left = 0, skip = null }) {
  const lists = [...groups.map((group, index) => ({ key: index, title: group.title, ids: group.ids })), { key: 'loose', title: '', ids: loose }]
    .map(list => ({ ...list, ids: list.ids.filter(id => id !== skip) })).filter(list => list.ids.length);
  const count = lists.reduce((sum, list) => sum + list.ids.length, 0), inside = count - lists.length, between = lists.length - 1;
  if (!count) return { cards: [], sections: [] };
  let step = cardWidth * 0.8, apart = cardWidth + GAP;
  if (inside) step = Math.min(step, Math.max(MIN_STEP, (width - cardWidth - between * apart) / inside));
  if (between && inside * step + between * apart + cardWidth > width + 0.5) {
    if (inside) step = Math.min(step, MIN_STEP);
    apart = Math.min(apart, (width - cardWidth - inside * step) / between);
  }
  let x = left + (width - (inside * step + between * apart + cardWidth)) / 2;
  const cards = [], sections = [];
  for (const list of lists) {
    const start = x;
    list.ids.forEach((id, i) => { if (i) x += step; cards.push({ id, x, section: sections.length }); });
    sections.push({ key: list.key, title: list.title, ids: list.ids, x: start, width: x - start + cardWidth });
    x += apart;
  }
  return { cards, sections };
}
/** Where a card dropped at `x` (its centre) belongs, measured on the layout it was lifted from so the answer never jitters. */
export function dropTarget(layout, id, x, cardWidth) {
  if (!layout.sections.length) return null;
  const distance = section => Math.max(section.x - x, x - section.x - section.width, 0);
  const at = layout.sections.reduce((best, section, i) => distance(section) < distance(layout.sections[best]) ? i : best, 0);
  const cards = layout.cards.filter(card => card.section === at && card.id !== id);
  if (!cards.length) return null; // Back over its own one-card group: nothing changes.
  const index = insertionIndex(cards.map(card => ({ left: card.x, width: cardWidth })), x);
  return { group: layout.sections[at].key, before: cards[index]?.id, after: cards[index - 1]?.id };
}
