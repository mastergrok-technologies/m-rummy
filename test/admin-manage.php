<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
function manage_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a' => 'Asha', 'b' => 'Bala', 'c' => 'Chitra'] as $id => $name) { rummy_register($s, $id, "user_$id", $name, 'test-password-long'); $s['sessions']["s$id"] = ['id' => $id, 'csrf' => 'c', 'expires' => rummy_now() + 60000, 'accountId' => $id]; }
    $r = rummy_create('a', 'Asha', 'secret-door'); foreach (['b' => 'Bala', 'c' => 'Chitra'] as $id => $name) rummy_join($r, $id, $name, 'secret-door');
    rummy_start($r, 'a', ['a', 'b', 'c'], 1); $r['code'] = '12345'; $r['messages'][] = ['text' => 'private chat']; $s['rooms']['12345'] = $r; return $s;
}
test('Lists show players and tables, never cards, passwords or chat', function() {
    $s = manage_store(); $now = rummy_now();
    $all = rummy_admin_page($s, ['view' => 'players'], $now); same($all['total'], 3); same(array_column(rummy_admin_page($s, ['view' => 'players', 'q' => 'BAL'], $now)['players'], 'username'), ['user_b']); same(count(rummy_admin_page($s, ['view' => 'players', 'q' => '@user_'], $now)['players']), 3);
    $tables = rummy_admin_page($s, ['view' => 'tables'], $now)['tables']; same([$tables[0]['code'], $tables[0]['players'][0]['username'], $tables[0]['players'][0]['host']], ['12345', 'user_a', true]);
    $player = rummy_admin_page($s, ['view' => 'player', 'username' => 'user_a'], $now); same([$player['player']['tables'], $player['player']['points']], [['12345'], 10000]);
    $said = json_encode([$all, $tables, $player]); foreach (['passwordHash', '"hand"', 'suit', 'private chat', 'secret', '$2y$'] as $private) check(!str_contains($said, $private), $private);
    rejects(fn() => rummy_admin_page($s, ['view' => 'player', 'username' => 'nobody'], $now), 'no longer here');
});
test('Points are given and taken with a reason, never below zero', function() {
    $s = manage_store(); $act = function(array $input) use (&$s) { return rummy_admin_manage($s, 'points', ['username' => 'user_a'] + $input); };
    same($act(['amount' => 250, 'note' => 'Prize']), 'Gave Asha (@user_a) 250 points: Prize'); $act(['amount' => -10250, 'note' => 'Reset']); same($s['users']['a']['points'], 0);
    foreach ([['amount' => -1, 'note' => 'x'], ['amount' => 0, 'note' => 'x'], ['amount' => '5', 'note' => 'x'], ['amount' => 100001, 'note' => 'x'], ['amount' => 5, 'note' => '']] as $bad) rejects(fn() => $act($bad));
    $history = rummy_profile($s, 'a', 0, 'signup')['history']; same([$history[0]['amount'], $history[0]['admin'], $history[0]['note']], [-10250, true, 'Reset']);
    same(rummy_leaderboard($s, 'a', 'all')['entries'], []);
});
test('Blocking signs a player out, frees the seat and leaves the round fair', function() {
    $s = manage_store(); rummy_push_route($s, 'b', ['token' => 'phone-of-b-0123456789', 'on' => true], rummy_now());
    rummy_admin_manage($s, 'block', ['username' => 'user_b']); same([isset($s['sessions']['sb']), isset($s['sessions']['sa']), count($s['push'])], [false, true, 0]);
    same([rummy_joined_codes($s, 'b'), count($s['rooms']['12345']['players']), $s['rooms']['12345']['status']], [[], 2, 'playing']); same(physical_count($s['rooms']['12345']) <= 106, true);
    rummy_admin_manage($s, 'unblock', ['username' => 'user_b']); same(isset($s['users']['b']['blocked']), false);
    rummy_admin_manage($s, 'unseat', ['username' => 'user_c', 'code' => '12345']); same($s['rooms']['12345']['status'], 'finished'); check($s['users']['a']['points'] > 10000);
    rejects(fn() => rummy_admin_manage($s, 'unseat', ['username' => 'user_c', 'code' => '12345']), 'no longer at that table');
});
test('Closing a table moves no points', function() {
    $s = manage_store(); rummy_admin_manage($s, 'closeTable', ['code' => '12345']); same([$s['rooms'], $s['users']['a']['points'], $s['users']['b']['points']], [[], 10000, 10000]);
    rejects(fn() => rummy_admin_manage($s, 'closeTable', ['code' => '12345']), 'already closed');
});
test('A new password works, the old one stops, and names change at the table too', function() {
    $s = manage_store(); rummy_admin_manage($s, 'resetPassword', ['username' => 'user_a', 'password' => 'fresh-password']); same(isset($s['sessions']['sa']), false);
    same(rummy_verify_login($s, 'user_a', 'fresh-password'), 'a'); rejects(fn() => rummy_verify_login($s, 'user_a', 'test-password-long')); rejects(fn() => rummy_admin_manage($s, 'resetPassword', ['username' => 'user_a', 'password' => 'short']));
    rummy_admin_manage($s, 'rename', ['username' => 'user_b', 'name' => 'Balu']); same([$s['users']['b']['name'], $s['rooms']['12345']['players'][1]['name']], ['Balu', 'Balu']);
});
test('Deleting a player leaves nothing behind that others would trip over', function() {
    $s = manage_store(); $now = rummy_now(); rummy_befriend($s, 'a', 'b', $now); rummy_friend_request($s, 'b', 'user_c'); $s['users']['c']['tableInvites'] = ['x' => ['id' => 'x', 'from' => 'b', 'code' => '12345', 'mode' => 'points', 'target' => 0, 'time' => $now]];
    rummy_admin_manage($s, 'deletePlayer', ['username' => 'user_b']);
    same([isset($s['users']['b']), isset($s['usernames']['user_b']), isset($s['sessions']['sb']), rummy_joined_codes($s, 'b')], [false, false, false, []]);
    foreach (['a', 'c'] as $id) { rummy_tables_view($s, $id, '12345'); rummy_friends_view($s, $id); rummy_profile($s, $id); }
    same([rummy_friends_view($s, 'a')['friends'], $s['users']['c']['friendIn'], $s['users']['c']['tableInvites']], [[], [], []]);
    rummy_register($s, 'new', 'user_b', 'Bala again', 'test-password-long');
});
test('Suggestions can be answered, and unknown actions do nothing', function() {
    $s = manage_store(); $id = str_repeat('a', 32); rummy_submit_feedback($s, 'a', ['id' => $id, 'category' => 'idea', 'message' => 'Add sets']);
    same(rummy_admin_page($s, ['view' => 'suggestions'], 0)['suggestions'][0]['name'], 'Asha'); rummy_admin_manage($s, 'suggestionDone', ['id' => $id, 'done' => true]); same(rummy_admin_page($s, ['view' => 'suggestions'], 0)['suggestions'][0]['done'], true);
    rummy_admin_manage($s, 'deleteSuggestion', ['id' => $id]); same($s['feedback'], []); same(rummy_admin_manage($s, 'explode', ['username' => 'user_a']), null);
    for ($i = 0; $i < 205; $i++) rummy_admin_note($s, "Line $i", 1); same([count($s['adminLog']), $s['adminLog'][0]['text']], [200, 'Line 204']);
});
echo "\n$passed admin-manage tests passed.\n";
