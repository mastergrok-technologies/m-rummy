<?php
declare(strict_types=1);
require __DIR__ . '/games-helpers.php';
/** A game in which everyone is ready: seats a, b… with the given token places; a's turn to roll. */
function ludo_table(array $tokens, array $bots = []): array {
    $r = game_make(rummy_create('a', 'Player a'), 'ludo');
    foreach (array_slice(array_keys($tokens), 1) as $id) { $r['players'][] = rummy_player($id, "Player $id", in_array($id, $bots, true)); }
    game_start($r, 'a', array_keys($tokens)); foreach ($tokens as $id => $places) $r['play']['tokens'][$id] = $places; return $r;
}
const YARD = [-1, -1, -1, -1];
test('Four friends sit at a Ludo table; colours follow the seats and two players sit opposite', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'ludo'])['code']; foreach (['b', 'c', 'd'] as $id) call($s, $id, 'join', ['code' => $code]);
    $view = act($s, 'a', $code, 'start'); same([$view['phase'], $view['turn'], $view['play']['colors'], $view['play']['tokens']['c'], $view['play']['moves']], ['roll', 'a', ['a' => 0, 'b' => 1, 'c' => 2, 'd' => 3], YARD, []]);
    same(ludo_table(['a' => YARD, 'b' => YARD])['play']['colors'], ['a' => 0, 'b' => 2]); same(rummy_capacity($s['rooms'][$code]), 4);
    rejects(function() use (&$s, $code) { act($s, 'b', $code, 'move', ['roll' => true]); }, 'Wait for your turn'); rejects(function() use (&$s, $code) { act($s, 'a', $code, 'move', ['token' => 0]); }, 'Roll the dice first');
    $view = act($s, 'a', $code, 'move', ['roll' => true, 'dice' => 6]); check(in_array($view['play']['rolls']['a'], range(1, 6), true)); // The server rolls; a number sent along means nothing.
});
test('A token leaves the yard with a six, and a six rolls again', function() {
    $r = ludo_table(['a' => YARD, 'b' => YARD]); ludo_roll($r, 0, 5); same([$r['turn'], $r['play']['last']['what'], $r['play']['tokens']['a']], [1, 'none', YARD]);
    ludo_roll($r, 1, 6); same([$r['turn'], $r['phase'], $r['play']['tokens']['b'], $r['play']['last']['what'], $r['play']['dice']], [1, 'roll', [0, -1, -1, -1], 'out', null]); // One choice only, so it moved by itself.
    ludo_roll($r, 1, 4); same([$r['turn'], $r['play']['tokens']['b']], [0, [4, -1, -1, -1]]);
});
test('With a choice the player picks the token, and only one that can move', function() {
    $r = ludo_table(['a' => [3, 10, 54, -1], 'b' => YARD]); ludo_roll($r, 0, 4); same([$r['phase'], $r['play']['dice'], ludo_public($r, 0)['moves']], ['move', 4, [0, 1]]);
    foreach ([2, 3, 4, '0', null] as $token) rejects(function() use (&$r, $token) { ludo_move($r, 0, ['token' => $token]); }, 'cannot move');
    rejects(function() use (&$r) { ludo_move($r, 0, ['roll' => true]); }, 'Choose a token'); ludo_move($r, 0, ['token' => 1]); same([$r['play']['tokens']['a'], $r['turn'], $r['phase']], [[3, 14, 54, -1], 1, 'roll']);
});
test('Three sixes in a row lose the turn', function() {
    $r = ludo_table(['a' => [5, -1, -1, -1], 'b' => YARD]);
    foreach ([0, 0] as $token) { ludo_roll($r, 0, 6); ludo_move($r, 0, ['token' => $token]); }
    same($r['play']['tokens']['a'][0], 17); ludo_roll($r, 0, 6); same([$r['turn'], $r['play']['sixes'], $r['play']['last']['what'], $r['play']['tokens']['a'][0]], [1, 0, 'sixes', 17]);
});
test('Landing on another player sends the token back and rolls again, except on safe squares', function() {
    // b is yellow, so b's place 30 is square 4 and place 34 is the star on square 8.
    $r = ludo_table(['a' => [1, -1, -1, -1], 'b' => [30, 30, 20, -1]]); ludo_roll($r, 0, 3);
    same([$r['play']['tokens']['b'], $r['play']['last']['what'], $r['play']['last']['hit'], $r['turn'], $r['phase']], [[-1, -1, 20, -1], 'hit', ['b'], 0, 'roll']);
    $r = ludo_table(['a' => [5, -1, -1, -1], 'b' => [34, -1, -1, -1]]); ludo_roll($r, 0, 3); same([$r['play']['tokens']['b'][0], $r['turn']], [34, 1]);
    $r = ludo_table(['a' => [50, -1, -1, -1], 'b' => [25, -1, -1, -1]]); ludo_roll($r, 0, 2); same([$r['play']['tokens']['a'][0], $r['play']['tokens']['b'][0]], [52, 25]); // The home path is private.
});
test('Every square is shared as on a real board: starts are 13 apart and the home path begins after 51 squares', function() {
    foreach ([0, 1, 2, 3] as $color) { same(ludo_square($color, 0), $color * 13); check(in_array(ludo_square($color, 0), LUDO_SAFE, true) && in_array(ludo_square($color, 8), LUDO_SAFE, true)); same(count(array_unique(array_map(fn($place) => ludo_square($color, $place), range(0, 50)))), 51); same([ludo_square($color, 51), ludo_square($color, -1)], [null, null]); }
});
test('Home needs the exact number, rolls again, and four tokens home win', function() {
    $r = ludo_table(['a' => [56, 56, 54, 50], 'b' => YARD]); ludo_roll($r, 0, 2); same($r['phase'], 'move'); ludo_move($r, 0, ['token' => 2]); same([$r['play']['last']['what'], $r['turn'], $r['phase']], ['home', 0, 'roll']);
    ludo_roll($r, 0, 6); same([$r['status'], $r['result']['winner'], $r['result']['reason'], $r['players'][0]['total']], ['finished', 'a', 'home', 1]);
    $r = ludo_table(['a' => [56, 56, 56, 54], 'b' => YARD]); ludo_roll($r, 0, 3); same([$r['play']['last']['what'], $r['play']['tokens']['a'][3], $r['turn']], ['none', 54, 1]);
});
test('Leaving takes the tokens away and play goes on; the last player left wins', function() {
    foreach ([['a', 'b'], ['b', 'a'], ['c', 'a']] as [$gone, $turn]) {
        $r = ludo_table(['a' => [5, -1, -1, -1], 'b' => YARD, 'c' => YARD]); game_leave($r, $gone);
        same([$r['status'], $r['players'][$r['turn']]['id'], count($r['play']['tokens']), count($r['players'])], ['playing', $turn, 2, 2]);
    }
    $r = ludo_table(['a' => YARD, 'b' => YARD, 'c' => YARD]); ludo_roll($r, 0, 1); ludo_roll($r, 1, 1); same($r['turn'], 2); game_leave($r, 'c'); same($r['turn'], 0); game_leave($r, 'a'); same([$r['status'], $r['result']['winner'], $r['host']], ['finished', 'b', 'b']);
});
test('A player who keeps missing turns gets short ones until they play again', function() {
    $r = ludo_table(['a' => YARD, 'b' => YARD, 'c' => YARD]); $waits = [];
    while (count($waits) < 3) { if ($r['turn'] === 0) { if (($r['players'][0]['missed'] ?? 0) > count($waits) - 1 || !$waits) $waits[] = $r['deadline'] - rummy_now(); game_tick($r, $r['deadline']); } else { $r['phase'] = 'roll'; ludo_roll($r, $r['turn'], 1); } }
    check($waits[0] > 50000 && end($waits) <= GAME_ABSENT_MS, json_encode($waits)); while ($r['turn'] !== 0) ludo_roll($r, $r['turn'], 1);
    $r['phase'] = 'roll'; game_move($r, 'a', ['roll' => true]); same($r['players'][0]['missed'], 0);
});
test('One tap starts a game against one to three bots, and bots of every level finish it', function() {
    $s = game_store(); rejects(function() use (&$s) { call($s, 'a', 'create', ['game' => 'ludo', 'bot' => 'easy', 'bots' => 4]); }, 'how many bots'); rejects(function() use (&$s) { call($s, 'a', 'create', ['game' => 'tictactoe', 'bot' => 'easy', 'bots' => 2]); }, 'how many bots');
    same(count(call($s, 'a', 'create', ['game' => 'ludo', 'bot' => 'hard', 'bots' => 3])['players']), 4);
    $r = ludo_table(['a' => YARD, 'x' => YARD, 'y' => YARD, 'z' => YARD], ['a', 'x', 'y', 'z']); foreach (['easy', 'medium', 'hard', 'hard'] as $i => $level) $r['players'][$i] = ['bot' => true, 'level' => $level] + $r['players'][$i];
    for ($turns = 0; $r['status'] === 'playing' && $turns < 5000; $turns++) { game_tick($r, $r['deadline']); foreach ($r['play']['tokens'] as $tokens) foreach ($tokens as $place) check($place >= -1 && $place <= 56); }
    same([$r['status'], array_sum($r['play']['tokens'][$r['result']['winner']])], ['finished', 224]);
});
test('Medium takes a capture, and hard keeps a token out of reach', function() {
    $play = ['colors' => ['a' => 0, 'b' => 2], 'tokens' => ['a' => [1, 20, -1, -1], 'b' => [30, -1, -1, -1]], 'dice' => 3]; same(ludo_choice($play, 'a', 'medium'), 0);
    // b stands on square 17: moving token 1 from 9 to 19 steps in front of it, token 0 stays clear.
    $play = ['colors' => ['a' => 0, 'b' => 2], 'tokens' => ['a' => [4, 15, -1, -1], 'b' => [43, -1, -1, -1]], 'dice' => 4]; same([ludo_choice($play, 'a', 'medium'), ludo_choice($play, 'a', 'hard')], [1, 0]);
});
test('A finished game counts for everyone who sat down, even one who left', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'ludo'])['code']; foreach (['b', 'c'] as $id) call($s, $id, 'join', ['code' => $code]); act($s, 'a', $code, 'start'); act($s, 'c', $code, 'leave');
    $s['rooms'][$code]['play']['tokens']['a'] = [56, 56, 56, 56]; $s['rooms'][$code]['play']['tokens']['a'][3] = 55; $s['rooms'][$code]['turn'] = 0; ludo_roll($s['rooms'][$code], 0, 1); call($s, 'b', 'room', ['code' => $code], 'GET');
    same(array_map(fn($id) => $s['users'][$id]['games']['ludo']['won'], ['a', 'b', 'c']), [1, 0, 0]); same($s['users']['c']['games']['ludo']['played'], 1); same($s['users']['a']['points'], 10000);
});
echo "\n$passed Ludo tests passed.\n";
