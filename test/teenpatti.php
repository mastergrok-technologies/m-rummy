<?php
declare(strict_types=1);
require __DIR__ . '/games-helpers.php';
/** Three friends (or $ids) at a table for play points, $purses each, with the hands given as card specs. */
function patti(array $hands = [], array $purses = [], array $ids = ['a', 'b', 'c'], array $bots = []): array {
    $r = game_make(rummy_create('a', 'Player a'), 'teenpatti');
    foreach (array_slice($ids, 1) as $id) $r['players'][] = ['level' => 'medium'] + rummy_player($id, "Player $id", in_array($id, $bots, true));
    foreach ($r['players'] as &$p) $p['purse'] = $p['bot'] ? null : ($purses[$p['id']] ?? 5000); unset($p);
    game_start($r, 'a', array_values(array_diff($ids, $bots)));
    foreach ($hands as $id => $spec) $r['play']['hands'][$id] = plain($spec);
    return $r;
}
function plain(string $spec): array { return array_map(fn($c) => ['suit' => $c['suit'], 'rank' => $c['rank']], cards($spec)); }
function play(array &$r, string $id, string $move): void { game_move($r, $id, ['move' => $move]); }
function turn(array $r): string { return $r['players'][$r['turn']]['id']; }
const LOW = 'S2 H5 D9';
const PAIR = 'S8 H8 D3';
const TRAIL = 'S7 H7 D7';

test('Hands rank from trail down to high card, with A-K-Q and then A-2-3 the best runs', function() {
    $order = ['S1 H1 D1', 'S2 H2 D2', 'S1 S13 S12', 'H1 H2 H3', 'D13 D12 D11', 'S4 S3 S2', 'S1 H13 D12', 'S1 H2 D3', 'S13 H12 D11', 'S4 H3 D2', 'S1 S13 S9', 'H9 H5 H2', 'S1 H1 D13', 'S1 H1 D2', 'S2 H2 D1', 'S2 H2 D3', 'S1 H13 D11', 'S5 H3 D2'];
    for ($i = 1; $i < count($order); $i++) check((teenpatti_score(plain($order[$i - 1])) <=> teenpatti_score(plain($order[$i]))) === 1, "{$order[$i - 1]} should beat {$order[$i]}");
    same(teenpatti_score(plain('S9 H5 D2')) <=> teenpatti_score(plain('D9 C5 H2')), 0); same(teenpatti_score(plain('S13 S1 S2'))[0], 2);
    same(array_map(fn($h) => TEENPATTI_RANKS[teenpatti_score(plain($h))[0]], ['S1 H1 D1', 'H1 H2 H3', 'S1 H2 D3', 'S1 S13 S9', 'S2 H2 D1', LOW]), array_reverse(TEENPATTI_RANKS));
});
test('Everyone puts in the boot and gets three different cards, and the first turn moves round', function() {
    $r = patti(); same([teenpatti_pot($r['play']), $r['play']['real'], turn($r), $r['phase']], [30, true, 'a', 'bet']);
    $all = array_merge(...array_values($r['play']['hands'])); same(count(array_unique(array_map('json_encode', $all))), 9);
    play($r, 'a', 'pack'); play($r, 'b', 'pack'); same([$r['status'], $r['result']['winner'], $r['result']['hands']], ['finished', 'c', []]); game_start($r, 'b', ['a', 'b', 'c']); same(turn($r), 'b');
});
test('Seen players pay double, a raise doubles the stake, and it stops at 80', function() {
    $r = patti(); play($r, 'a', 'bet'); same($r['play']['put']['a'], 20); play($r, 'b', 'raise'); same([$r['play']['put']['b'], $r['play']['stake']], [30, 20]);
    play($r, 'c', 'see'); same(turn($r), 'c'); play($r, 'c', 'bet'); same($r['play']['put']['c'], 50); play($r, 'a', 'raise'); play($r, 'b', 'raise'); same($r['play']['stake'], 80);
    same(isset(teenpatti_options($r, 2)['raise']), false); rejects(function() use (&$r) { play($r, 'c', 'raise'); }, 'cannot do that now'); rejects(function() use (&$r) { play($r, 'c', 'fold'); }, 'Choose what to do');
    rejects(function() use (&$r) { play($r, 'a', 'bet'); }, 'Wait for your turn'); rejects(function() use (&$r) { play($r, 'c', 'show'); }, 'cannot do that now'); rejects(function() use (&$r) { play($r, 'c', 'accept'); }, 'Nobody has asked');
});
test('You may look at your cards at any time, and only then are they sent', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'teenpatti'])['code']; foreach (['b', 'c'] as $id) call($s, $id, 'join', ['code' => $code]);
    $view = act($s, 'a', $code, 'start'); same([$view['turn'], $view['play']['hand'], $view['play']['dealt'], $view['play']['left']], ['a', null, true, 9990]); check(!str_contains(json_encode($view), '"suit"') && !str_contains(json_encode($view), 'purse'), json_encode($view));
    $view = call($s, 'c', 'action', ['code' => $code, 'version' => 1, 'action' => 'move', 'move' => 'see']); same($view['play']['hand'], $s['rooms'][$code]['play']['hands']['c']); check(is_string($view['play']['handName']));
    $other = call($s, 'b', 'room', ['code' => $code], 'GET'); check(!str_contains(json_encode($other), '"suit"')); same((array)$other['play']['seen'], ['c' => true]); same((array)$other['play']['options'], []);
    rejects(function() use (&$s, $code) { call($s, 'a', 'action', ['code' => $code, 'version' => 1, 'action' => 'move', 'move' => 'bet']); }, 'The table changed');
    same(array_column(call($s, 'a', 'tables', ['code' => $code], 'GET')['tables'], 'yourTurn'), [true]);
});
test('With two left either can pay for a show; the better hand wins, and the asker loses a tie', function() {
    $r = patti(['a' => LOW, 'b' => TRAIL, 'c' => PAIR]); play($r, 'a', 'pack'); play($r, 'b', 'see'); play($r, 'b', 'show');
    same([$r['result']['winner'], $r['result']['reason'], $r['result']['pot'], array_keys($r['result']['hands'])], ['b', 'show', 50, ['b', 'c']]); same($r['result']['hands']['c']['name'], 'Pair'); same(teenpatti_public($r, 0)['hand'], plain(LOW));
    $r = patti(['a' => LOW, 'b' => 'S9 H5 D2', 'c' => 'D9 C5 H2']); play($r, 'a', 'pack'); play($r, 'b', 'show'); same($r['result']['winners'], ['c']);
});
test('A side show is between two seen players: the lower hand packs, and only they see the cards', function() {
    $r = patti(['a' => PAIR, 'b' => LOW, 'c' => TRAIL]); play($r, 'a', 'see'); play($r, 'a', 'bet'); same(isset(teenpatti_options($r, 1)['side']), false); play($r, 'b', 'see'); play($r, 'b', 'side');
    same([$r['phase'], turn($r), $r['play']['put']['b'], teenpatti_options($r, 0)], ['side', 'a', 30, ['answer' => true]]); rejects(function() use (&$r) { play($r, 'a', 'bet'); }, 'Answer the side show');
    play($r, 'a', 'accept'); same([isset($r['play']['packed']['b']), $r['phase'], turn($r)], [true, 'bet', 'c']); same((array)teenpatti_public($r, 0)['compared'], ['b' => plain(LOW)]); same((array)teenpatti_public($r, 1)['compared'], ['a' => plain(PAIR)]); same((array)teenpatti_public($r, 2)['compared'], []);
    $r = patti(['a' => LOW, 'b' => PAIR]); foreach (['a', 'b'] as $id) play($r, $id, 'see'); play($r, 'a', 'bet'); play($r, 'b', 'side'); play($r, 'a', 'decline'); same([$r['play']['packed'], $r['play']['shown'], turn($r)], [[], [], 'c']);
    $r = patti(['a' => 'S9 H5 D2', 'b' => 'D9 C5 H2']); foreach (['a', 'b'] as $id) play($r, $id, 'see'); play($r, 'a', 'bet'); play($r, 'b', 'side'); play($r, 'a', 'accept'); same(array_keys($r['play']['packed']), ['b']);
});
test('The pot never passes 1,000: then everyone still in shows, and equal hands share it', function() {
    $r = patti(['a' => 'S9 H5 D2', 'b' => 'D9 C5 H2', 'c' => 'S3 H4 D8']); foreach (['a', 'b', 'c'] as $id) play($r, $id, 'see');
    for ($n = 0; $r['status'] === 'playing'; $n++) { check($n < 60 && teenpatti_pot($r['play']) < 1000); play($r, turn($r), isset(teenpatti_options($r, $r['turn'])['raise']) ? 'raise' : 'bet'); }
    same([teenpatti_pot($r['play']), $r['result']['reason'], $r['result']['winners'], count($r['result']['hands'])], [1000, 'limit', ['a', 'b'], 3]);
});
test('Nobody bets more than they have: a last bet makes everyone show, and without the boot you sit out', function() {
    $r = patti(['a' => TRAIL, 'b' => PAIR, 'c' => LOW], ['a' => 15]); same(teenpatti_options($r, 0), ['pack' => true, 'bet' => 5, 'all' => true]); play($r, 'a', 'bet'); same([$r['play']['put']['a'], $r['result']['reason'], $r['result']['winner']], [15, 'all', 'a']);
    $r = patti([], ['a' => 9]); same([turn($r), teenpatti_pot($r['play']), $r['rewardParticipants'], teenpatti_public($r, 0)['dealt'], teenpatti_public($r, 0)['left']], ['b', 20, ['b', 'c'], false, 9]); rejects(function() use (&$r) { play($r, 'a', 'see'); }, 'out of this round');
    rejects(fn() => patti([], ['a' => 9, 'b' => 0]), 'At least two players need 10');
});
test('Play points move once, exactly what was put in, and never below zero', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'teenpatti'])['code']; foreach (['b', 'c'] as $id) call($s, $id, 'join', ['code' => $code]); act($s, 'a', $code, 'start');
    foreach (['a' => LOW, 'b' => TRAIL, 'c' => PAIR] as $id => $spec) $s['rooms'][$code]['play']['hands'][$id] = plain($spec);
    act($s, 'a', $code, 'move', ['move' => 'bet']); act($s, 'b', $code, 'move', ['move' => 'bet']); act($s, 'c', $code, 'move', ['move' => 'pack']); same($s['users']['a']['points'], 10000); $s['users']['a']['points'] = 25;
    $view = act($s, 'a', $code, 'move', ['move' => 'show']); same($view['result']['deltas'], ['a' => -25, 'b' => 35, 'c' => -10]); for ($n = 0; $n < 3; $n++) call($s, 'b', 'room', ['code' => $code], 'GET');
    same(array_map(fn($id) => $s['users'][$id]['points'], ['a', 'b', 'c']), [0, 10035, 9990]); same(count(array_filter($s['pointEvents'], fn($e) => ($e['kind'] ?? '') === 'teenpatti')), 3);
    same([$s['users']['b']['games']['teenpatti'], $s['users']['a']['games']['teenpatti']['played']], [['played' => 1, 'won' => 1, 'drawn' => 0], 1]);
    $mine = call($s, 'b', 'profile', [], 'GET')['history'][0]; same([$mine['kind'], $mine['type'], $mine['amount'], $mine['match']['pot'], $mine['match']['winner']], ['teenpatti', 'win', 35, 55, 'Player b']); same(rummy_leaderboard($s, 'b', 'all')['entries'], []);
});
test('A shared pot is split exactly, and the odd point is not lost', function() {
    $s = game_store(); $r = patti([], [], ['a', 'b', 'c']); $r['play']['put'] = ['a' => 400, 'b' => 401, 'c' => 200]; $before = array_sum(array_column($s['users'], 'points'));
    teenpatti_end($r, [0, 1], 'limit', ['a', 'b', 'c']); game_settle($s, $r); same($r['result']['deltas'], ['a' => 101, 'b' => 99, 'c' => -200]); same(array_sum(array_column($s['users'], 'points')), $before);
});
test('With a bot at the table it is pretend chips, and no play points move', function() {
    $s = game_store(); $view = call($s, 'a', 'create', ['game' => 'teenpatti', 'bot' => 'hard', 'bots' => 3]); $code = $view['code']; same([$view['status'], $view['play']['real'], $view['play']['left'], count($view['players'])], ['playing', false, 990, 4]);
    act($s, 'a', $code, 'move', ['move' => 'pack']); $room = &$s['rooms'][$code]; for ($n = 0; $room['status'] === 'playing' && $n < 400; $n++) { $room['deadline'] = 0; call($s, 'a', 'room', ['code' => $code], 'GET'); }
    same([$room['status'], $s['users']['a']['points'], isset($room['result']['deltas'])], ['finished', 10000, false]); rejects(function() { $s = game_store(); call($s, 'a', 'create', ['game' => 'teenpatti', 'bot' => 'easy', 'bots' => 1]); }, 'Invite a friend');
});
test('Running out of time packs, or declines a side show', function() {
    $r = patti(); game_tick($r, $r['deadline']); same([array_keys($r['play']['packed']), turn($r), $r['play']['last']['what']], [['a'], 'b', 'pack']);
    $r = patti(); foreach (['a', 'b'] as $id) play($r, $id, 'see'); play($r, 'a', 'bet'); play($r, 'b', 'side'); game_tick($r, $r['deadline']); same([$r['play']['packed'], $r['phase'], turn($r)], [[], 'bet', 'c']);
});
test('Leaving packs, and what you put in stays in the pot', function() {
    $r = patti(); play($r, 'a', 'bet'); game_leave($r, 'a'); same([turn($r), teenpatti_pot($r['play']), $r['status']], ['b', 40, 'playing']); game_leave($r, 'b'); same([$r['status'], $r['result']['winner'], $r['result']['names'], $r['result']['pot']], ['finished', 'c', ['Player c'], 40]);
    $s = game_store(); game_settle($s, $r); same($r['result']['deltas'], ['a' => -20, 'b' => -10, 'c' => 30]);
    foreach ([['a', 'c'], ['b', 'c'], ['c', 'a']] as [$who, $next]) { $r = patti([], [], ['a', 'b', 'c', 'd']); foreach (['a', 'b'] as $id) play($r, $id, 'see'); play($r, 'a', 'bet'); play($r, 'b', 'side'); game_leave($r, $who); same([turn($r), $r['phase'], $r['play']['side'] === null], [$next, $who === 'c' ? 'side' : 'bet', $who !== 'c'], $who); }
});
test('Bots finish every round within the limits, and never read a hand they have not looked at', function() {
    $wins = ['easy' => 0, 'hard' => 0];
    for ($n = 0; $n < 3000; $n++) {
        $r = patti([], [], ['a', 'x', 'y', 'z'], ['x', 'y', 'z']); $r['players'][1]['level'] = 'easy'; $r['players'][2]['level'] = 'hard'; play($r, 'a', 'pack');
        for ($i = 0; $r['status'] === 'playing'; $i++) { check($i < 400); game_tick($r, $r['deadline']); } check(teenpatti_pot($r['play']) <= 1000); foreach ($r['play']['put'] as $id => $put) check($put <= 1000);
        foreach ([1 => 'easy', 2 => 'hard'] as $seat => $level) $wins[$level] += ($r['result']['winner'] === $r['players'][$seat]['id'] ? $r['result']['pot'] : 0) - $r['play']['put'][$r['players'][$seat]['id']];
    }
    check($wins['hard'] > $wins['easy'], json_encode($wins));
    // What a bot does before it looks must not depend on the cards.
    $r = patti(['x' => TRAIL], [], ['a', 'x', 'y'], ['x', 'y']); play($r, 'a', 'bet'); $count = fn($r) => count(array_filter(range(1, 4000), fn() => teenpatti_choice($r, 1) === 'raise')); $good = $count($r); $r['play']['hands']['x'] = plain(LOW); check(abs($good - $count($r)) < 200);
});
echo "\n$passed Teen Patti tests passed.\n";
