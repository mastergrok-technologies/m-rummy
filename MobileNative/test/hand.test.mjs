import test from 'node:test';
import assert from 'node:assert/strict';
import { dropTarget, groupCards, groupCosts, layoutHand, meldType, moveCard, sortBySuit, syncArrangement, ungroup } from '../src/game/hand.js';
import { tableLayout } from '../src/game/layout.js';

const card = id => ({ id, suit: id[0], rank: Number(id.slice(1)) });
const ids = 'S1 S2 S3 H4 H5 H6 D7 D8 D9 C1 C2 C3 J0'.split(' '), hand = ids.map(card), box = { width: 780, cardWidth: 76, left: 10 };
const all = arrangement => [...arrangement.groups.flatMap(g => g.ids), ...arrangement.loose].sort();

test('sorting makes one group for each suit and keeps every card', () => {
  const sorted = sortBySuit(hand);
  assert.deepEqual(sorted.groups.map(g => g.title), ['Spades', 'Hearts', 'Clubs', 'Diamonds', 'Jokers']);
  assert.deepEqual(all(sorted), [...ids].sort());
});
test('a drawn card lands loose at the end and a discarded one leaves its group', () => {
  const next = syncArrangement(sortBySuit(hand), [...hand.filter(c => c.id !== 'S2'), card('H9')]);
  assert.deepEqual(next.groups[0].ids, ['S1', 'S3']); assert.deepEqual(next.loose, ['H9']);
});
test('grouping selected cards takes them out of their old places', () => {
  const next = groupCards(sortBySuit(hand), ['S1', 'H4', 'J0']);
  assert.deepEqual(next.groups.at(-1).ids, ['S1', 'H4', 'J0']); assert.equal(next.groups.length, 5); assert.deepEqual(all(next), [...ids].sort());
});
test('every card stays inside the row, in order, from 14 loose cards to 14 one-card groups', () => {
  const fourteen = [...ids, 'H9'];
  const shapes = [{ groups: [], loose: fourteen }, { groups: fourteen.map(id => ({ title: '', ids: [id] })), loose: [] }, syncArrangement(sortBySuit(hand), fourteen.map(card))];
  for (const width of [340, 560, 780, 1200]) for (const shape of shapes) {
    const { cards } = layoutHand(shape, { ...box, width });
    assert.equal(cards.length, 14);
    assert.ok(cards[0].x >= box.left - 0.01 && cards.at(-1).x + box.cardWidth <= box.left + width + 0.01, `fits ${width}`);
    cards.slice(1).forEach((c, i) => assert.ok(c.x - cards[i].x >= 15, `each card shows at ${width}`));
  }
});
test('a card dropped where it was lifted changes nothing', () => {
  for (const arrangement of [sortBySuit(hand), { groups: [], loose: ids }]) {
    const layout = layoutHand(arrangement, box);
    for (const { id, x } of layout.cards) assert.deepEqual(moveCard(arrangement, id, dropTarget(layout, id, x + box.cardWidth / 2, box.cardWidth)), arrangement, id);
  }
});
test('a card can be dropped at the start or end of another group', () => {
  const arrangement = sortBySuit(hand), layout = layoutHand(arrangement, box), hearts = layout.sections[1];
  assert.deepEqual(moveCard(arrangement, 'D8', dropTarget(layout, 'D8', hearts.x - 4, box.cardWidth)).groups[1].ids, ['D8', 'H4', 'H5', 'H6']);
  assert.deepEqual(moveCard(arrangement, 'D8', dropTarget(layout, 'D8', hearts.x + hearts.width + 4, box.cardWidth)).groups[1].ids, ['H4', 'H5', 'H6', 'D8']);
});
test('nothing on the table overlaps on phones and tablets', () => {
  for (const [w, h] of [[568, 320], [667, 375], [800, 360], [915, 412], [932, 430], [1280, 800], [412, 915]]) {
    const t = tableLayout(w, h, { top: 0, bottom: 20, left: 24, right: 24 }), row = [t.declare, t.joker, t.stock, t.open, t.discard];
    row.slice(1).forEach((r, i) => assert.ok(r.x >= row[i].x + row[i].width, `${w}x${h} place ${i}`));
    assert.ok(t.open.y >= t.felt.y && t.open.y + t.open.height + 16 <= t.felt.y + t.felt.height + 1, `${w}x${h} piles fit`);
    assert.ok(t.hand.y - t.tools.y - t.tools.height >= 16 && t.hand.y + t.hand.height <= h, `${w}x${h} hand`);
    assert.ok(t.declare.height >= 60, `${w}x${h} zones`);
  }
});

test('group names follow the rules in server/rules.php', () => {
  const type = (spec, wild = 6) => meldType(spec.split(' ').map(card), wild);
  for (const [spec, expected] of Object.entries({
    'H3 H4 H5': 'pure', 'S12 S13 S1': 'pure', 'S1 S2 S3': 'pure', 'S13 S1 S2': null, 'H3 H4': null, 'H3 H4 S5': null,
    'H5 H6 H7': 'pure', 'S7 S8 J0': 'sequence', 'S7 J0 S9': 'sequence', 'S7 D6 S9': 'sequence', 'S7 J0 S10': null, 'S12 S1 J0': 'sequence',
    'H9 S9 C9': 'set', 'H9 S9 J0': 'set', 'H9 H9 C9': null, 'H9 S9 C9 D9': 'set', 'H9 S9 C9 D9 J0': null, 'J0 J0 D6': null,
  })) assert.equal(type(spec), expected, spec);
});
test('breaking a group up returns its cards to the loose end', () => {
  const next = ungroup(sortBySuit(hand), 0);
  assert.deepEqual(next.loose, ['S1', 'S2', 'S3']); assert.deepEqual(all(next), [...ids].sort());
});
test('groups spread out to use the whole row', () => {
  for (let width = 700; width < 760; width += 0.7) {
    const { sections } = layoutHand(sortBySuit(hand), { width, cardWidth: 90 }), last = sections.at(-1);
    assert.ok(last.x + last.width - sections[0].x > width - 1, `row of ${width}`);
  }
});
test('each group shows what it would cost: everything until there is a pure sequence, then only the unsafe groups', () => {
  const costs = (...groups) => groupCosts(groups.map(group => group.split(' ').map(card)), 6).map(group => group.points);
  const pure = 'S3 S4 S5', withJoker = 'H7 H8 J0', set = 'C9 D9 S9', rest = 'H1 D13 C6';
  assert.deepEqual(costs(withJoker, set, rest), [15, 27, 20]);
  assert.deepEqual(costs(pure, set, rest), [0, 27, 20]);
  assert.deepEqual(costs(pure, withJoker, set, rest), [0, 0, 0, 20]);
});
