<?php
declare(strict_types=1);
require __DIR__ . '/games-helpers.php';
function singers(array $ids = ['a', 'b', 'c', 'd']): array {
    $r = game_make(rummy_create('a', 'Player a'), 'antakshari'); foreach (array_slice($ids, 1) as $id) $r['players'][] = rummy_player($id, "Player $id", false);
    game_start($r, 'a', $ids); $r['play']['letter'] = 'M'; return $r;
}
function sing(array &$r, string $letter): void { game_move($r, $r['players'][$r['turn']]['id'], ['letter' => $letter]); }
function votes(array &$r, array $votes): void { foreach ($votes as $id => $yes) game_move($r, $id, ['vote' => $yes]); }
function singer(array $r): string { return $r['players'][$r['turn']]['id']; }
/** A whole turn: the singer's song counts, or not. */
function whole(array &$r, bool $counts): void { $who = singer($r); sing($r, 'K'); foreach ($r['players'] as $p) if ($p['id'] !== $who && $r['phase'] === 'vote') game_move($r, $p['id'], ['vote' => $counts]); }

test('It needs three people, never a bot, and opens on an easy letter', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'antakshari'])['code']; rejects(function() use (&$s, $code) { act($s, 'a', $code, 'addBot', ['level' => 'easy']); }, 'without bots'); rejects(function() { $s = game_store(); call($s, 'a', 'create', ['game' => 'antakshari', 'bot' => 'easy', 'bots' => 3]); }, 'without bots');
    call($s, 'b', 'join', ['code' => $code]); rejects(function() use (&$s, $code) { act($s, 'a', $code, 'start'); }, 'Invite a friend'); call($s, 'c', 'join', ['code' => $code]); $view = act($s, 'a', $code, 'start');
    same([$view['turn'], $view['phase'], $view['play']['singer'], strlen($view['play']['letter'])], ['a', 'sing', 'a', 1]); check(str_contains(ANTAKSHARI_START, $view['play']['letter'])); check($view['deadline'] - rummy_now() > 80000);
});
test('A song that most accept scores and hands on its last letter', function() {
    $r = singers(); sing($r, 'K'); same([$r['phase'], $r['play']['next'], game_public($r, 'b')['turn'], game_public($r, 'b')['play']['singer'], rummy_push_waiting($r)], ['vote', 'K', null, 'a', []]);
    rejects(function() use (&$r) { game_move($r, 'a', ['vote' => true]); }, 'The others decide'); rejects(function() use (&$r) { game_move($r, 'a', ['letter' => 'B']); }, 'voting on your song');
    votes($r, ['b' => false]); same($r['phase'], 'vote'); votes($r, ['c' => true, 'd' => true]); same([$r['phase'], singer($r), $r['play']['letter'], $r['play']['songs'], end($r['play']['news'])], ['sing', 'b', 'K', ['a' => 1, 'b' => 0, 'c' => 0, 'd' => 0], ['what' => 'song', 'id' => 'a', 'name' => 'Player a', 'from' => 'M', 'to' => 'K', 'yes' => 2, 'no' => 1]]);
    votes($r, ['d' => false, 'b' => true]); same([$r['phase'], $r['play']['votes']], ['sing', []]); // Too late, also from the next singer.
});
test('A song voted down, a pass or running out of time keeps the letter for the next player', function() {
    $r = singers(); sing($r, 'K'); votes($r, ['b' => false, 'c' => false]); same([singer($r), $r['play']['letter'], $r['play']['songs']['a'], end($r['play']['news'])['what']], ['b', 'M', 0, 'no']);
    game_move($r, 'b', ['pass' => true]); same([singer($r), $r['play']['letter'], end($r['play']['news'])['what']], ['c', 'M', 'pass']); game_tick($r, $r['deadline']); same([singer($r), $r['play']['letter'], end($r['play']['news'])['what'], $r['players'][2]['missed']], ['d', 'M', 'late', 1]);
    foreach (['Q', 'k', 'KA', '', 5, null] as $bad) rejects(function() use (&$r, $bad) { game_move($r, 'd', ['letter' => $bad]); }, 'Choose the letter'); rejects(function() use (&$r) { game_move($r, 'a', ['letter' => 'K']); }, 'Wait for your turn');
});
test('Equal votes count for the singer, and so does silence', function() {
    $r = singers(); sing($r, 'K'); votes($r, ['b' => false, 'c' => true]); game_tick($r, $r['deadline']); same([$r['play']['songs']['a'], $r['players'][0]['missed']], [1, 0]); sing($r, 'P'); game_tick($r, $r['deadline']); same([$r['play']['songs']['b'], $r['play']['letter']], [1, 'P']);
    sing($r, 'R'); votes($r, ['a' => false]); game_tick($r, $r['deadline']); same([$r['play']['songs']['c'], $r['play']['letter']], [0, 'P']);
});
test('Votes may come at the same moment, a singer needs the newest table', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'antakshari'])['code']; foreach (['b', 'c'] as $id) call($s, $id, 'join', ['code' => $code]); act($s, 'a', $code, 'start'); rejects(function() use (&$s, $code) { call($s, 'a', 'action', ['code' => $code, 'version' => 1, 'action' => 'move', 'letter' => 'K']); }, 'The table changed');
    act($s, 'a', $code, 'move', ['letter' => 'K']); same(call($s, 'a', 'tables', ['code' => $code], 'GET')['tables'][0]['yourTurn'], false); same(call($s, 'b', 'action', ['code' => $code, 'version' => 1, 'action' => 'move', 'vote' => true])['turn'], 'b');
});
test('After three turns each the most songs win, and equal singers share it', function() {
    $r = singers(['a', 'b', 'c']); for ($n = 0; $n < 9; $n++) { same($r['status'], 'playing'); whole($r, $n % 3 !== 2); } same([$r['status'], $r['result']['winners'], $r['result']['reason'], array_column($r['players'], 'total'), $r['play']['turns']], ['finished', ['a', 'b'], 'songs', [1, 1, 0], ['a' => 3, 'b' => 3, 'c' => 3]]);
    $s = game_store(); game_settle($s, $r); same([$s['users']['b']['games']['antakshari'], $s['users']['c']['games']['antakshari']['won'], $s['users']['b']['points']], [['played' => 1, 'won' => 1, 'drawn' => 0], 0, 10000]); game_start($r, 'c', ['a', 'b', 'c']); same(singer($r), 'b');
    for ($n = 0; $n < 9; $n++) whole($r, false); same([$r['status'], $r['result']['winner'], $r['result']['winners'], $r['result']['reason']], ['finished', null, [], 'nobody']);
});
test('Someone away gets short turns, and everyone else the full time', function() {
    $r = singers(['a', 'b', 'c']); for ($round = 0; $round < 2; $round++) { game_tick($r, $r['deadline']); foreach ([1, 2] as $_) { sing($r, 'K'); game_tick($r, $r['deadline']); } } same(singer($r), 'a'); check($r['deadline'] - rummy_now() <= GAME_ABSENT_MS); game_tick($r, $r['deadline']); check($r['deadline'] - rummy_now() > 80000);
});
test('Leaving hands on the turn, settles a vote, and cannot win', function() {
    $r = singers(); game_leave($r, 'a'); same([singer($r), $r['phase'], $r['play']['letter'], $r['host']], ['b', 'sing', 'M', 'b']); sing($r, 'K'); game_leave($r, 'b'); same([singer($r), $r['phase'], $r['play']['letter']], ['c', 'sing', 'M']); game_leave($r, 'd'); same([$r['status'], $r['result']['winner'], $r['result']['reason']], ['finished', 'c', 'left']);
    $r = singers(); sing($r, 'K'); votes($r, ['b' => true]); game_leave($r, 'd'); same([singer($r), $r['play']['songs']['a']], ['b', 1]); $r = singers(); sing($r, 'K'); votes($r, ['c' => false]); game_leave($r, 'd'); same($r['phase'], 'vote'); votes($r, ['b' => false]); same([singer($r), $r['play']['songs']['a']], ['b', 0]);
    $r = singers(); whole($r, true); for ($n = 0; $n < 10; $n++) whole($r, false); same(singer($r), 'd'); game_leave($r, 'd'); same([$r['status'], $r['result']['winners']], ['finished', ['a']]);
    $r = singers(); for ($n = 0; $n < 4; $n++) whole($r, $n === 1); for ($n = 0; $n < 7; $n++) whole($r, false); $r['play']['songs']['d'] = 3; game_leave($r, 'd'); same($r['result']['winners'], ['b']);
});
echo "\n$passed Antakshari tests passed.\n";
