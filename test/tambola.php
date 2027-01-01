<?php
declare(strict_types=1);
require __DIR__ . '/games-helpers.php';
const TICKET = [[1, 0, 20, 0, 40, 0, 60, 0, 80], [0, 11, 0, 31, 0, 51, 0, 71, 81], [2, 12, 0, 32, 0, 52, 61, 0, 0]];
const OTHER = [[3, 0, 21, 0, 41, 0, 62, 0, 82], [0, 13, 0, 33, 0, 53, 0, 72, 83], [4, 14, 0, 34, 0, 54, 63, 0, 0]];
/** a and the others are playing; everyone but a holds the other ticket. */
function tambola_table(array $called = [], array $ids = ['a', 'b'], array $levels = []): array {
    $r = game_make(rummy_create('a', 'Player a'), 'tambola');
    foreach (array_slice($ids, 1) as $id) $r['players'][] = ['level' => $levels[$id] ?? 'medium'] + rummy_player($id, "Player $id", isset($levels[$id]));
    game_start($r, 'a', array_values(array_diff($ids, array_keys($levels)))); foreach ($ids as $id) $r['play']['tickets'][$id] = $id === 'a' ? TICKET : OTHER;
    $r['play']['called'] = $called; return $r;
}
const TOP = [1, 20, 40, 60, 80];
function numbers(array $ticket): array { return array_values(array_filter(array_merge(...$ticket))); }

test('Every ticket is a real one: 15 numbers, 5 a row, 1 to 3 a column, in order and in range', function() {
    $seen = [];
    for ($n = 0; $n < 2000; $n++) {
        $t = tambola_ticket(); same(count(array_unique(numbers($t))), 15); foreach ($t as $row) same(count(array_filter($row)), 5);
        for ($c = 0; $c < 9; $c++) {
            $column = array_values(array_filter(array_column($t, $c))); $sorted = $column; sort($sorted);
            check(count($column) >= 1 && count($column) <= 3 && $column === $sorted, json_encode($t)); foreach ($column as $v) { check($v >= max(1, $c * 10) && $v <= ($c === 8 ? 90 : $c * 10 + 9)); $seen[$v] = true; }
        }
    }
    same(count($seen), 90);
});
test('Up to ten players sit down, see only their own ticket, and nothing tells the next number', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'tambola'])['code']; call($s, 'b', 'join', ['code' => $code]); same(rummy_capacity($s['rooms'][$code]), 10);
    $view = act($s, 'a', $code, 'start'); $room = $s['rooms'][$code]; same([$view['turn'], $view['play']['called'], $view['play']['ticket']], [null, [], $room['play']['tickets']['a']]); check(!str_contains(json_encode($view), json_encode($room['play']['tickets']['b'])));
    same(call($s, 'b', 'tables', ['code' => $code], 'GET')['tables'][0]['yourTurn'], false); same(array_keys($room['play']), ['tickets', 'called', 'wins', 'blocked', 'last']); same(rummy_push_waiting($room), []);
});
test('A number is called each time the clock runs out, never twice, whoever asks', function() {
    $r = tambola_table(); check(!game_tick($r)); for ($n = 1; $n <= 90; $n++) { same(game_tick($r, $r['deadline']), true); same(count(array_unique($r['play']['called'])), $n); }
    check($r['deadline'] - rummy_now() > 15000); same($r['status'], 'playing'); game_tick($r, $r['deadline']); same([$r['status'], $r['result']['winner'], $r['result']['reason'], $r['activity'][0]['text']], ['finished', null, 'unclaimed', 'The game is over.']);
});
test('Each prize needs its own numbers', function() {
    same(array_map(fn($p) => tambola_missing(TICKET, $p, []), array_keys(TAMBOLA_PRIZES)), [5, 5, 5, 5, 15]); same(array_map(fn($p) => tambola_missing(TICKET, $p, TOP), array_keys(TAMBOLA_PRIZES)), [0, 0, 5, 5, 10]);
    same([tambola_missing(TICKET, 'five', [1, 11, 2, 12]), tambola_missing(TICKET, 'five', [...TOP, 11, 2]), tambola_missing(TICKET, 'house', numbers(TICKET))], [1, 0, 0]);
});
test('A right claim wins the prize, once; a wrong one is announced and waits for the next number', function() {
    $r = tambola_table(TOP); $version = $r['version']; game_move($r, 'a', ['claim' => 'top']); same([$r['play']['wins']['top']['ids'], $r['play']['last']['what']], [['a'], 'won']); check($r['version'] > $version);
    rejects(function() use (&$r) { game_move($r, 'a', ['claim' => 'top']); }, 'already won'); game_move($r, 'a', ['claim' => 'five']);
    game_move($r, 'a', ['claim' => 'house']); same([$r['play']['last']['what'], isset($r['play']['wins']['house']), tambola_public($r, 0)['waiting']], ['wrong', false, true]);
    rejects(function() use (&$r) { game_move($r, 'a', ['claim' => 'middle']); }, 'Wait for the next number'); $r['play']['called'] = [...TOP, 11]; game_move($r, 'a', ['claim' => 'middle']); same($r['play']['last']['what'], 'wrong');
    foreach (['corners', null, 3] as $bad) rejects(function() use (&$r, $bad) { game_move($r, 'a', ['claim' => $bad]); }, 'Choose a prize');
});
test('Players who claim on the same number share the prize; a number later it is gone', function() {
    $both = [...TOP, 3, 21, 41, 62, 82]; $r = tambola_table($both, ['a', 'b', 'c']); game_move($r, 'a', ['claim' => 'top']); same(tambola_public($r, 1)['open'][1], 'top'); game_move($r, 'b', ['claim' => 'top']);
    same([$r['play']['wins']['top']['ids'], tambola_public($r, 1)['open']], [['a', 'b'], ['five', 'middle', 'bottom', 'house']]); $r['play']['called'][] = 90; rejects(function() use (&$r) { game_move($r, 'c', ['claim' => 'top']); }, 'already won');
    $r = tambola_table(TOP); $r['deadline'] = rummy_now() + 100; game_move($r, 'a', ['claim' => 'top']); check($r['deadline'] - rummy_now() > 3000);
});
test('A Full House ends the game at the next tick, and everyone who shared it has won', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'tambola'])['code']; foreach (['b', 'c'] as $id) call($s, $id, 'join', ['code' => $code]); act($s, 'a', $code, 'start'); $room = &$s['rooms'][$code];
    $room['play']['tickets'] = ['a' => TICKET, 'b' => OTHER, 'c' => OTHER]; $room['play']['called'] = [...numbers(TICKET), ...numbers(OTHER)];
    // Claims carry an old version: two players can claim at the same moment.
    foreach (['a', 'b'] as $id) call($s, $id, 'action', ['code' => $code, 'version' => 0, 'action' => 'move', 'claim' => 'house']); same($room['status'], 'playing');
    $room['deadline'] = 0; $view = call($s, 'c', 'room', ['code' => $code], 'GET'); same([$view['status'], $view['result']['winners'], $view['result']['winner']], ['finished', ['a', 'b'], 'a']);
    same(array_map(fn($id) => $s['users'][$id]['games']['tambola'], ['a', 'b', 'c']), [['played' => 1, 'won' => 1, 'drawn' => 0], ['played' => 1, 'won' => 1, 'drawn' => 0], ['played' => 1, 'won' => 0, 'drawn' => 0]]); same($s['users']['a']['points'], 10000);
});
test('Bots claim what they have, the hard one at once and the others later', function() {
    $r = tambola_table([3, 21, 41, 62, 82], ['a', 'e', 'h'], ['e' => 'easy', 'h' => 'hard']); game_tick($r, $r['deadline']); same([$r['play']['wins']['top']['ids'], $r['play']['wins']['five']['ids']], [['h'], ['h']]);
    $r = tambola_table([3, 21, 41, 62, 82], ['a', 'e'], ['e' => 'easy']); game_tick($r, $r['deadline']); same($r['play']['wins'], []); for ($n = 0; $n < 4; $n++) game_tick($r, $r['deadline']); check(isset($r['play']['wins']['top']));
    $r = tambola_table([...array_diff(range(1, 90), [83]), 83], ['a', 'e'], ['e' => 'easy']); game_tick($r, $r['deadline']); same([$r['status'], $r['result']['winner']], ['finished', 'e']); // Full House on the very last number.
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'tambola', 'bot' => 'medium', 'bots' => 3])['code']; $room = &$s['rooms'][$code]; same(count($room['players']), 4);
    for ($n = 0; $room['status'] === 'playing' && $n < 100; $n++) game_tick($room, $room['deadline']); same([$room['result']['reason'], count($room['play']['wins'])], ['house', 5]);
});
test('Leaving keeps the prizes, and the last player left wins', function() {
    $r = tambola_table(TOP, ['a', 'b', 'c']); game_move($r, 'a', ['claim' => 'top']); game_leave($r, 'a'); same([$r['status'], $r['play']['wins']['top']['names'], count($r['play']['tickets']), $r['host']], ['playing', ['Player a'], 2, 'b']);
    game_tick($r, $r['deadline']); same(count($r['play']['called']), 6); game_leave($r, 'c'); same([$r['status'], $r['result']['winner']], ['finished', 'b']);
    $r = tambola_table(numbers(TICKET), ['a', 'b', 'c']); game_move($r, 'a', ['claim' => 'house']); game_leave($r, 'a'); game_tick($r, $r['deadline']); same([$r['status'], $r['result']['winner'], $r['result']['names']], ['finished', null, ['Player a']]);
});
echo "\n$passed Tambola tests passed.\n";
