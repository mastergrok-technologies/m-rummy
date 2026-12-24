<?php
declare(strict_types=1);
require __DIR__ . '/helpers.php';

test('Two complete decks with unique physical IDs and unbiased shuffle conservation', function() {
    $d = rummy_deck(); same(count($d), 106); same(count(array_unique(array_column($d, 'id'))), 106);
    $s = rummy_shuffle($d); $a = array_column($d, 'id'); $b = array_column($s, 'id'); sort($a); sort($b); same($a, $b);
});
test('Natural and ace-high/low sequences; no ace wrap', function() {
    same(rummy_meld(cards('S1 S2 S3'), 7), 'pure'); same(rummy_meld(cards('H12 H13 H1'), 7), 'pure');
    same(rummy_meld(cards('H13 H1 H2'), 7), null); same(rummy_meld(cards('S3 S3 S4'), 7), null);
});
test('Wild joker may play its natural position in a pure sequence', function() { same(rummy_meld(cards('C6 C7 C8'), 7), 'pure'); });
test('Joker substitution completes sequences and sets', function() {
    same(rummy_meld(cards('S3 S5 J0'), 7), 'sequence'); same(rummy_meld(cards('D9 C9 H7'), 7), 'set');
    same(rummy_meld(cards('S3 S7 H7'), 7), 'sequence');
});
test('Sets reject duplicate suits and five-card sets; all jokers rejected', function() {
    same(rummy_meld(cards('S9 S9 H9'), 7), null); same(rummy_meld(cards('S9 H9 C9 D9 J0'), 7), null);
    same(rummy_meld(cards('S7 H7 J0'), 7), null); same(rummy_meld(cards('S9 H9 C9 D9'), 7), 'set');
});
test('Exact solver recognizes a complete 13-card declaration', function() {
    $result = rummy_analyze(valid_hand(), 13); same($result['valid'], true); same($result['penalty'], 0);
    $ids = array_merge(...array_column($result['groups'], 'ids')); same(count($ids), 13); same(count(array_unique($ids)), 13);
});
test('Pure sequence plus three sets is not a declaration; only pure sequence exempt', function() {
    $r = rummy_analyze(cards('S1 S2 S3 S4 S6 H6 D6 S8 H8 D8 S10 H10 D10'), 13);
    same($r['valid'], false); same($r['penalty'], 72);
});
test('Two sequences exempt valid melds; only unmatched cards score', function() {
    $r = rummy_analyze(cards('S1 S2 S3 H4 H5 H6 D7 C7 H7 S9 C12 D11 C1'), 13);
    same($r['valid'], false); same($r['penalty'], 39);
});
test('No pure sequence scores all non-jokers, capped at 80', function() {
    $r = rummy_analyze(cards('S10 H10 D10 C10 S12 H12 D12 C12 S1 H1 D1 C1 J0'), 7);
    same($r['valid'], false); same($r['penalty'], 80);
});
test('Physical duplicate card IDs cannot be reused', function() { $h = valid_hand(); $h[1] = $h[0]; rejects(fn() => rummy_analyze($h, 13), 'Invalid hand'); });
test('Jokers and face-card points', function() { same(rummy_points(cards('H1')[0], 7), 10); same(rummy_points(cards('H7')[0], 7), 0); same(rummy_points(cards('J0')[0], 7), 0); });
test('Passwords, clean names, join idempotency, and six-seat limit', function() {
    $r = rummy_create('a', '  Sunil  ', 'secret'); same($r['players'][0]['name'], 'Sunil');
    rejects(function() use (&$r) { rummy_join($r, 'b', 'Friend', 'wrong'); }, 'password');
    rummy_join($r, 'b', 'Friend', 'secret'); rummy_join($r, 'b', 'Friend', 'wrong'); same(count($r['players']), 2);
    for ($i = 2; $i < 6; $i++) rummy_join($r, "p$i", "Friend $i", 'secret');
    rejects(function() use (&$r) { rummy_join($r, 'extra', 'Extra', 'secret'); }, 'full');
    rejects(fn() => rummy_create('a', 'x'), '2 characters');
});
test('Only host starts; requires opponent; no mid-round joins', function() {
    $r = rummy_create('p0', 'Sunil'); rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'friend');
    rummy_join($r, 'p1', 'Friend', ''); rejects(function() use (&$r) { rummy_start($r, 'p1'); }, 'host');
    rummy_start($r, 'p0'); rejects(function() use (&$r) { rummy_join($r, 'p2', 'Late friend', ''); }, 'started');
});
test('Six-player deal conserves all cards and gives everyone 13', function() {
    $r = table(6); same(physical_count($r), 106); same(count($r['stock']), 26);
    foreach ($r['players'] as $p) same(count($p['hand']), 13);
    $ids = array_column(array_merge($r['stock'], $r['discard'], [$r['indicator']], ...array_column($r['players'], 'hand')), 'id');
    same(count(array_unique($ids)), 106);
});
test('Public state hides every opponent hand, stock order, password and bearer tokens', function() {
    $r = table(); $state = rummy_public($r, 'p0');
    same(count($state['hand']), 13); check(!isset($state['stock'], $state['passwordHash']));
    foreach ($state['players'] as $p) check(!isset($p['hand']));
    rejects(fn() => rummy_public($r, 'intruder'), 'Join');
});
test('Server enforces turns and draw/discard order; cannot discard another hand', function() {
    $r = table(); rejects(function() use (&$r) { rummy_draw($r, 'p1', 'stock'); }, 'turn');
    rejects(function() use (&$r) { rummy_discard($r, 'p0', 'no-card'); }, 'Draw');
    rummy_draw($r, 'p0', 'stock'); same(count($r['players'][0]['hand']), 14);
    rejects(function() use (&$r) { rummy_draw($r, 'p0', 'stock'); }, 'Discard');
    rejects(function() use (&$r) { rummy_discard($r, 'p0', $r['players'][1]['hand'][0]['id']); }, 'hand');
    rummy_discard($r, 'p0', $r['players'][0]['hand'][13]['id']); same($r['turn'], 1); same(physical_count($r), 106);
});
test('Open-deck jokers and immediate return are refused', function() {
    $r = table(); $r['wildRank'] = 7; $r['discard'] = cards('H7');
    rejects(function() use (&$r) { rummy_draw($r, 'p0', 'discard'); }, 'Jokers');
    $r['discard'] = [['id' => 'open-test', 'suit' => 'H', 'rank' => 8]]; rummy_draw($r, 'p0', 'discard');
    rejects(function() use (&$r) { rummy_discard($r, 'p0', 'open-test'); }, 'different');
});
test('Stock exhaustion recycles discards while preserving top open card', function() {
    $r = table(); $r['stock'] = []; $r['discard'] = cards('H2 H3 H4');
    rummy_draw($r, 'p0', 'stock'); same(count($r['stock']), 1); same($r['discard'][0]['rank'], 4); same(count($r['players'][0]['hand']), 14);
});
test('Invalid declaration changes no cards or turn', function() {
    $r = table(); rummy_draw($r, 'p0', 'stock'); $r['players'][0]['hand'] = cards('S2 S4 S6 S8 S10 S12 H2 H4 H6 H8 H10 H12 D2 D4'); $r['wildRank'] = 13;
    $before = $r; rejects(function() use (&$r) { rummy_declare($r, 'p0', $r['players'][0]['hand'][13]['id']); }, 'Not a valid'); same($r, $before);
});
test('Valid declaration finishes, publishes result, and rematch resets hand but keeps totals', function() {
    $r = table(); rummy_draw($r, 'p0', 'stock'); $r['wildRank'] = 13;
    $r['players'][0]['hand'] = array_merge(valid_hand(), [['id' => 'last-discard', 'rank' => 2, 'suit' => 'C']]);
    rummy_declare($r, 'p0', 'last-discard'); rummy_submit($r, 'p1', []); same($r['status'], 'finished'); same($r['result']['winner'], 'p0'); same($r['result']['scores'][0]['penalty'], 0);
    $total = $r['players'][1]['total']; rummy_start($r, 'p0'); same($r['round'], 2); same($r['turn'], 1); same($r['players'][1]['total'], $total); same(physical_count($r), 106);
});
function declared_table(int $players = 3): array {
    $r = table($players); rummy_draw($r, 'p0', 'stock'); $r['wildRank'] = 13;
    $r['players'][0]['hand'] = array_merge(valid_hand(), [['id' => 'last-discard', 'rank' => 2, 'suit' => 'C']]);
    for ($i = 1; $i < $players; $i++) $r['players'][$i]['hand'] = cards('S1 S2 S3 H4 H5 H6 D9 C9 H9 S7 D5 C2 H12');
    rummy_declare($r, 'p0', 'last-discard'); return $r;
}
test('After a declaration in Points everyone else groups their own cards, and is scored on those groups', function() {
    $r = declared_table(); same([$r['status'], $r['phase'], $r['deadline'] > rummy_now() + 50000], ['playing', 'arrange', true]);
    $view = rummy_public($r, 'p1'); same($view['showdown'], ['id' => 'p0', 'name' => 'Sunil', 'waiting' => ['p1', 'p2']]); check(!str_contains(json_encode($view['players']), '"hand"'));
    $id = fn(int ...$at) => array_map(fn($i) => $r['players'][1]['hand'][$i]['id'], $at);
    foreach ([fn() => rummy_drop($r, 'p1'), fn() => rummy_submit($r, 'p0', []), fn() => rummy_discard($r, 'p0', 'x')] as $late) rejects($late, '');
    rejects(fn() => rummy_submit($r, 'p1', [['not-mine']]), 'cards in your hand'); rejects(fn() => rummy_submit($r, 'p1', [$id(0, 1, 2), $id(0, 1, 2)]), 'cards in your hand');
    $loose = 7 + 5 + 2 + 10;
    rummy_submit($r, 'p1', [$id(0, 1, 2), $id(3, 4, 5), $id(6, 7, 8), $id(9, 10)]); same([$r['status'], rummy_arranging($r)], ['playing', ['p2']]);
    rejects(fn() => rummy_submit($r, 'p1', []), 'nothing to submit');
    rummy_submit($r, 'p2', [$id(0, 1, 2), $id(6, 7, 8)]);   // One sequence only, so the set saves nothing.
    same([$r['status'], array_column($r['result']['scores'], 'penalty')], ['finished', [0, $loose, $loose + 15 + 27]]);
});
test('A dropped player sees the cards of friends still playing; nobody else does, and never at Quick Play tables', function() {
    $r = table(3); rummy_drop($r, 'p1'); $watch = rummy_public($r, 'p1')['watch'];
    same(array_column($watch, 'id'), ['p0', 'p2']); same(count($watch[0]['hand']), 13);
    same([rummy_public($r, 'p0')['watch'], rummy_public($r, 'p2')['watch']], [null, null]);
    same(rummy_public(['quick' => true] + $r, 'p1')['watch'], null);
    $r['players'][2]['bot'] = true; same(array_column(rummy_public($r, 'p1')['watch'], 'id'), ['p0']);
    $r['players'][2]['bot'] = false; rummy_drop($r, 'p2'); same([$r['status'], rummy_public($r, 'p1')['watch']], ['finished', null]);
});
test('Ungrouped hands count in full up to 80; a player who never submits gets their best arrangement', function() {
    same(rummy_grouped_penalty(cards('S1 S2 S3 H4 H5 H6 D9 C9 H9 S7 D5 C2 J0'), [], 13), 71);
    same(rummy_grouped_penalty(cards('S1 S13 S11 H10 H12 H1 D9 C9 H9 S7 D5 C2 H12'), [], 8), 80);
    // Cards left ungrouped still count when they make a set or sequence by themselves.
    $hand = cards('S1 S2 S3 H4 H5 H6 H7 D9 C9 H9 C4 C5 C6'); $ids = array_column($hand, 'id'); $sent = [array_slice($ids, 0, 3), array_slice($ids, 3, 4), array_slice($ids, 7, 3)];
    same([rummy_grouped_penalty($hand, $sent, 13), rummy_grouped_penalty($hand, array_slice($sent, 0, 2), 13)], [0, 42]);
    $r = declared_table(); rummy_submit($r, 'p1', []); check(!rummy_tick($r)); $r['deadline'] = 0; check(rummy_tick($r));
    same([$r['status'], array_column($r['result']['scores'], 'penalty')], ['finished', [0, 80, 24]]);
    $r = declared_table(2); same($r['phase'], 'arrange'); rummy_submit($r, 'p1', []); rummy_start($r, 'p0'); same([$r['phase'], $r['showdown']], ['draw', null]);
});
test('First and middle drops; final remaining player wins', function() {
    $r = table(3); rummy_drop($r, 'p2'); same($r['players'][2]['penalty'], 20);
    rummy_draw($r, 'p0', 'stock'); rejects(function() use (&$r) { rummy_drop($r, 'p0'); }, 'Discard');
    rummy_discard($r, 'p0', $r['players'][0]['hand'][13]['id']); rummy_drop($r, 'p0');
    same($r['players'][0]['penalty'], 40); same($r['result']['winner'], 'p1'); same($r['result']['scores'][2]['penalty'], 20);
});
test('Timeout advances once, maintains hand sizes and conserves cards', function() {
    $r = table(); check(rummy_tick($r, $r['deadline'] + 1)); same($r['turn'], 1); same(count($r['players'][0]['hand']), 13); same(physical_count($r), 106);
    check(!rummy_tick($r, rummy_now()));
});
test('Bot turn uses same draw/discard flow and preserves deck', function() {
    $r = rummy_create('p0', 'Sunil'); rummy_bot($r, 'p0'); rummy_start($r, 'p0');
    rummy_draw($r, 'p0', 'stock'); rummy_discard($r, 'p0', $r['players'][0]['hand'][13]['id']);
    rummy_tick($r, $r['deadline'] + 1); same(physical_count($r), 106);
    check($r['status'] === 'finished' || ($r['turn'] === 0 && count($r['players'][1]['hand']) === 13));
});
test('Leaving transfers host; only bots may be removed by host', function() {
    $r = rummy_create('p0', 'Sunil'); rummy_join($r, 'p1', 'Friend', ''); rummy_bot($r, 'p0'); rummy_leave($r, 'p0'); same($r['host'], 'p1');
    // The last person to leave loses the round to the bots.
    rummy_start($r, 'p1'); rummy_leave($r, 'p1'); same([$r['status'], $r['result']['reason'], array_column($r['players'], 'bot')], ['finished', 'last-player', [true]]);
});
test('You can leave during a round: it counts as a drop, and the others play on', function() {
    $r = table(4); rummy_draw($r, 'p0', 'stock'); rummy_leave($r, 'p0');   // Even with a card just drawn.
    same([$r['status'], $r['phase'], $r['players'][$r['turn']]['id'], $r['host'], count($r['players'])], ['playing', 'draw', 'p1', 'p1', 3]);
    $turn = $r['players'][$r['turn']]['id']; $r['players'][2]['turns'] = 1; rummy_leave($r, 'p3'); same($r['players'][$r['turn']]['id'], $turn);
    rummy_drop($r, 'p2'); same($r['status'], 'finished');
    same(array_column($r['result']['scores'], 'penalty', 'id'), ['p1' => 0, 'p2' => 20, 'p0' => 20, 'p3' => 40]);
    rummy_start($r, 'p1'); rummy_drop($r, 'p2'); same(count($r['result']['scores']), 2, 'The next round forgets them.');
});
test('Leaving after a declaration: your best arrangement is scored; a declarer who leaves still wins', function() {
    $r = declared_table(); rummy_leave($r, 'p1'); same([$r['status'], rummy_arranging($r)], ['playing', ['p2']]);
    rummy_leave($r, 'p2'); same([$r['status'], array_column($r['result']['scores'], 'penalty', 'id')], ['finished', ['p0' => 0, 'p2' => 24, 'p1' => 24]]);
    $r = declared_table(); rummy_leave($r, 'p0'); same([$r['status'], $r['result']['winner'], rummy_find($r, 'p0')], ['finished', 'p0', null]);
});
echo "\n$passed rule and game tests passed.\n";
