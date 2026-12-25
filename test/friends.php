<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';

function friends_store(array $ids = ['a', 'b', 'c']): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach ($ids as $id) rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
    return $s;
}
function befriended(array $ids = ['a', 'b', 'c']): array {
    $s = friends_store($ids);
    rummy_friend_request($s, 'a', 'user_b'); rummy_friend_answer($s, 'b', 'user_a', true);
    return $s;
}
/** a hosts a table (optionally with a password); returns its code. */
function friends_table(array &$s, string $password = ''): string {
    $r = rummy_create('a', 'Player a', $password); $s['rooms'][$r['code']] = $r; return $r['code'];
}
const T0 = 1798000200000;

test('Table codes are five digits, and a new table never takes a code still in use or invited to', function() {
    for ($i = 0; $i < 200; $i++) check(preg_match('/^[1-9][0-9]{4}$/D', rummy_code()) === 1, 'Five digits, no leading zero.');
    foreach (['48213' => 1, 'ABCDEF123456' => 1, '4821' => 0, '482135' => 0, '4821A' => 0, "48213\n" => 0] as $code => $valid) same(preg_match(RUMMY_CODE_PATTERN, (string)$code), $valid, (string)$code);
    // Leave exactly one free code: it must be the one picked.
    $s = befriended(); foreach (range(10000, 99999) as $n) $s['rooms'][(string)$n] = [];
    unset($s['rooms']['48213'], $s['rooms']['50001']);
    $s['users']['b']['tableInvites'] = ['x' => ['code' => '50001']];
    same(rummy_free_code($s), '48213');
});
test('A numeric code still works as a key after saving and loading', function() {
    $s = befriended(); $code = friends_table($s, 'secret');
    $s = json_decode(json_encode($s), true);
    same(rummy_joined_codes($s, 'a'), [$code]); same(rummy_tables_view($s, 'a', $code)['active']['code'], $code);
    rummy_friend_invite($s, 'a', 'user_b', $code, T0); $invite = rummy_social_summary($s, 'b', T0)['invites'][0];
    same($invite['code'], $code); rummy_take_invite($s, 'b', $invite['id'], $code, T0);
});
test('Trying table codes is limited, for wrong codes and for tables you do not sit at', function() {
    $s = befriended(); $code = friends_table($s, 'secret'); $now = rummy_now();
    foreach (['a', 'c'] as $id) $s['sessions'][$id] = ['id' => $id, 'csrf' => 'x', 'expires' => $now + 60000, 'accountId' => $id];
    $_GET = ['code' => '1']; $_COOKIE['mr_session'] = 'c';
    $try = function(string $code) use (&$s) { return function() use (&$s, $code) { $_GET['code'] = $code; rummy_handle($s, [], 'room', 'GET', []); }; };
    for ($i = 0; $i < 10; $i++) { rejects($try('00000'), 'not found'); rejects($try($code), 'Join this room first'); }
    rejects($try('00000'), 'Too many'); rejects($try($code), 'Too many');
    $_COOKIE['mr_session'] = 'a'; for ($i = 0; $i < 30; $i++) $try($code)();
    $_GET = []; $_COOKIE = [];
});

test('A friends table waits for everyone, takes no bots, deals by itself and uses its own points value', function() {
    $s = friends_store(); $s['sessions'] = []; $_GET = []; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'x'; $_SERVER['HTTP_ORIGIN'] = '';
    foreach (['a', 'b', 'c'] as $id) $s['sessions'][$id] = ['id' => $id, 'csrf' => 'x', 'expires' => rummy_now() + 60000, 'accountId' => $id];
    $config = ['create_room_key' => '', 'max_tables' => 3, 'max_rooms' => 100, 'app_origin' => '', 'point_value' => 1];
    $as = function(string $id, string $route, array $input) use (&$s, $config) { $_COOKIE['mr_session'] = $id; return rummy_handle($s, $config, $route, 'POST', $input); };
    foreach ([['seats' => 1], ['seats' => 7], ['seats' => 'x'], ['value' => 0], ['value' => 101], ['value' => '1.5']] as $bad) rejects(fn() => $as('a', 'create', $bad), 'Choose');
    $table = $as('a', 'create', ['seats' => '3', 'value' => '5']); $code = $table['code'];
    same([$table['seats'], $table['value'], $table['status']], [3, 5, 'lobby']);
    rejects(fn() => $as('a', 'action', ['code' => $code, 'action' => 'addBot', 'version' => $table['version']]), 'friends only');
    $table = $as('b', 'join', ['code' => $code]); same($table['status'], 'lobby');
    rejects(fn() => $as('a', 'action', ['code' => $code, 'action' => 'start', 'version' => $table['version']]), 'everyone has joined');
    $table = $as('c', 'join', ['code' => $code]); same([$table['status'], count($table['players'])], ['playing', 3]);
    $room = &$s['rooms'][$code]; rummy_drop($room, 'a'); rummy_drop($room, 'b'); rummy_settle($s, $room); unset($room);
    same(array_map(fn($id) => $s['users'][$id]['points'], ['a', 'b', 'c']), [9900, 9900, 10200]);
    unset($_COOKIE['mr_session']);
});
test('A request reads the same whether or not the username exists', function() {
    $s = friends_store(); $before = $s;
    foreach (['nobody_here', 'user_a', '@User_A'] as $name) same(rummy_friend_request($s, 'a', $name), ['sent' => true]);
    same($s['users'], $before['users'], 'Unknown names and yourself change nothing.');
    same(rummy_friend_request($s, 'a', ' @USER_B '), ['sent' => true]);
    same(array_keys($s['users']['b']['friendIn']), ['a']);
    rejects(fn() => rummy_friend_request($s, 'a', 'x'), '3–24 letters');
    rejects(fn() => rummy_friend_request($s, 'a', ['user_b']), '3–24 letters');
});

test('Accepting makes both players friends; declining forgets the request', function() {
    $s = friends_store();
    rummy_friend_request($s, 'a', 'user_b'); rummy_friend_request($s, 'c', 'user_b');
    same(rummy_social_summary($s, 'b')['requests'], 2);
    rummy_friend_answer($s, 'b', 'user_a', true, T0);
    same([$s['users']['a']['friends'], $s['users']['b']['friends']], [['b' => T0], ['a' => T0]]);
    rummy_friend_answer($s, 'b', 'user_c', false);
    same($s['users']['b']['friendIn'], []); check(!rummy_are_friends($s, 'b', 'c'));
    rejects(fn() => rummy_friend_answer($s, 'b', 'user_c', true), 'no longer waiting');
    rejects(fn() => rummy_friend_answer($s, 'b', 'nobody_here', true), 'no longer waiting');
});

test('Asking someone who already asked you makes you friends at once', function() {
    $s = friends_store();
    rummy_friend_request($s, 'a', 'user_b'); rummy_friend_request($s, 'b', 'user_a');
    check(rummy_are_friends($s, 'a', 'b') && rummy_are_friends($s, 'b', 'a'));
    same([$s['users']['a']['friendIn'] ?? [], $s['users']['b']['friendIn']], [[], []]);
    $again = $s; rummy_friend_request($s, 'a', 'user_b'); same($s, $again, 'Asking a friend again changes nothing.');
});

test('The friends page shows names, usernames and presence only for friends', function() {
    $s = befriended(); rummy_friend_request($s, 'c', 'user_a');
    $s['sessions']['tb'] = ['id' => 'b', 'csrf' => 'x', 'expires' => T0 + 60000, 'accountId' => 'b', 'presenceSeen' => true,
        'presenceClients' => [str_repeat('1', 32) => ['seenAt' => T0 - 1000, 'visible' => true, 'sequence' => 1]]];
    $view = rummy_friends_view($s, 'a', T0);
    same($view['friends'], [['username' => 'user_b', 'name' => 'Player b', 'avatar' => null, 'presence' => 'online', 'since' => $s['users']['a']['friends']['b'], 'seated' => [], 'invited' => []]]);
    same(array_column($view['requests'], 'username'), ['user_c']);
    same(rummy_friends_view($s, 'a', T0 + 30000)['friends'][0]['presence'], 'away');
    same(rummy_friends_view($s, 'a', T0 + 600000)['friends'][0]['presence'], 'offline');
    foreach (['passwordHash', 'points', '"id"', 'friendIn'] as $secret) check(!str_contains(json_encode($view), $secret), $secret);
    same(rummy_friends_view($s, 'c', T0)['friends'], [], 'A pending request shows no presence.');
});

test('The Players list shows who you can still add, without usernames; its key asks them', function() {
    $s = befriended(); $people = rummy_friend_people($s, 'a');
    same(array_column($people, 'name'), ['Player c']); same($people[0]['asked'], false); check(!str_contains(json_encode($people), 'user_c'));
    rummy_friend_request($s, 'a', rummy_player_username($s, $people[0]['key']));
    same([isset($s['users']['c']['friendIn']['a']), rummy_friend_people($s, 'a')[0]['asked']], [true, true]);
    same(array_column(rummy_friend_people($s, 'c'), 'name'), ['Player b'], 'Someone who asked you is under Friend requests.');
    rejects(fn() => rummy_player_username($s, 'nobody'), 'no longer here');
});
test('Removing a friend works both ways and drops their invites', function() {
    $s = befriended(); $code = friends_table($s);
    rummy_friend_invite($s, 'a', 'user_b', $code, T0);
    same(count(rummy_social_summary($s, 'b', T0)['invites']), 1);
    rummy_friend_remove($s, 'b', 'user_a');
    check(!rummy_are_friends($s, 'a', 'b') && !rummy_are_friends($s, 'b', 'a'));
    same(rummy_social_summary($s, 'b', T0)['invites'], []);
    rejects(fn() => rummy_friend_remove($s, 'b', 'user_a'), 'not on your friends list');
});

test('Invites need a friend and your own table; a repeat invite replaces the old one', function() {
    $s = befriended(); $code = friends_table($s);
    rejects(fn() => rummy_friend_invite($s, 'a', 'user_c', $code, T0), 'friends list');
    rejects(fn() => rummy_friend_invite($s, 'b', 'user_a', $code, T0), 'one of your tables');
    rejects(fn() => rummy_friend_invite($s, 'a', 'user_b', 'nope', T0), 'one of your tables');
    rummy_friend_invite($s, 'a', 'user_b', strtolower($code), T0);
    rummy_friend_invite($s, 'a', 'user_b', $code, T0 + 5000);
    $invites = rummy_social_summary($s, 'b', T0 + 6000)['invites'];
    same(count($invites), 1);
    same([$invites[0]['fromName'], $invites[0]['code'], $invites[0]['mode'], $invites[0]['expiresAt']], ['Player a', $code, 'points', T0 + 5000 + RUMMY_TABLE_INVITE_MS]);
    check(!isset($invites[0]['from']), 'The sender’s account ID is never sent.');
    same(rummy_social_summary($s, 'b', T0 + 5000 + RUMMY_TABLE_INVITE_MS)['invites'], [], 'Invites expire after 15 minutes.');
    rummy_join($s['rooms'][$code], 'b', 'Player b', '');
    rejects(fn() => rummy_friend_invite($s, 'a', 'user_b', $code, T0), 'already at this table');
});

test('An invite stands in for the table password, once, for its own table only', function() {
    $s = befriended(); $code = friends_table($s, 'secret-pass'); $other = friends_table($s);
    rummy_friend_invite($s, 'a', 'user_b', $code, T0);
    $inviteId = rummy_social_summary($s, 'b', T0)['invites'][0]['id'];
    rejects(fn() => rummy_take_invite($s, 'b', $inviteId, $other, T0), 'expired');
    rejects(fn() => rummy_take_invite($s, 'c', $inviteId, $code, T0), 'expired');
    rejects(fn() => rummy_take_invite($s, 'b', $inviteId, $code, T0 + RUMMY_TABLE_INVITE_MS), 'expired');
    rejects(fn() => rummy_join($s['rooms'][$code], 'b', 'Player b', ''), 'Incorrect room password');
    rummy_take_invite($s, 'b', $inviteId, $code, T0);
    rummy_join($s['rooms'][$code], 'b', 'Player b', '', true);
    check(rummy_find($s['rooms'][$code], 'b') !== null);
    rejects(fn() => rummy_take_invite($s, 'b', $inviteId, $code, T0), 'expired');
});

test('Friends picked in Create table are asked at once, and the list says who is asked or seated', function() {
    $s = befriended(); $config = ['create_room_key' => '', 'max_tables' => 1, 'max_rooms' => 100, 'app_origin' => '', 'point_value' => 1];
    $as = function(string $id) use (&$s) { $s['sessions']["t-$id"] = ['id' => $id, 'csrf' => 'c', 'expires' => rummy_now() + 60000, 'accountId' => $id]; $_COOKIE['mr_session'] = "t-$id"; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'c'; $_SERVER['HTTP_ORIGIN'] = ''; $_GET = []; };
    $as('a'); $code = rummy_handle($s, $config, 'create', 'POST', ['password' => 'secret-pass', 'seats' => 3, 'invite' => ['user_b', 'user_c', 'nobody', 7]])['code'];
    $friend = function() use (&$s) { return array_column(rummy_friends_view($s, 'a')['friends'], null, 'username')['user_b']; };
    same([$friend()['invited'], $friend()['seated']], [[$code], []]); same(rummy_social_summary($s, 'c')['invites'], [], 'Only friends are asked.');
    $as('b'); $invite = rummy_social_summary($s, 'b')['invites'][0]; rummy_handle($s, $config, 'join', 'POST', ['code' => $code, 'invite' => $invite['id']]);
    same([$friend()['invited'], $friend()['seated']], [[], [$code]]);
    foreach (['yes', null, [['x']]] as $odd) { $t = befriended(); rummy_invite_all($t, 'a', $odd, friends_table($t)); same(rummy_social_summary($t, 'b')['invites'], []); }
});

test('An invite hides while its table is closed or full, or once you sit there', function() {
    $s = befriended(); $code = friends_table($s); $s['rooms'][$code]['seats'] = 2; rummy_friend_invite($s, 'a', 'user_b', $code, T0);
    $seen = function() use (&$s) { return count(rummy_social_summary($s, 'b', T0)['invites']); }; same($seen(), 1);
    rummy_join($s['rooms'][$code], 'c', 'Player c', ''); same($seen(), 0); rummy_leave($s['rooms'][$code], 'c'); same($seen(), 1);
    rummy_join($s['rooms'][$code], 'b', 'Player b', ''); same($seen(), 0); rummy_leave($s['rooms'][$code], 'b'); unset($s['rooms'][$code]); same($seen(), 0);
});

test('The friends and join routes: methods, ops, invite joins and quiet requests', function() {
    $s = befriended(); $code = friends_table($s, 'secret-pass');
    $config = ['create_room_key' => '', 'max_tables' => 3, 'max_rooms' => 100, 'app_origin' => '', 'win_points_per_opponent' => 100, 'point_value' => 1];
    $as = function(string $id) use (&$s) {
        $s['sessions']["t-$id"] = ['id' => $id, 'csrf' => 'c', 'expires' => rummy_now() + 60000, 'accountId' => $id];
        $_COOKIE['mr_session'] = "t-$id"; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'c'; $_SERVER['HTTP_ORIGIN'] = ''; $_GET = [];
    };
    $as('a');
    same(rummy_handle($s, $config, 'friends', 'POST', ['op' => 'request', 'username' => 'nobody_here'])['sent'], true);
    rejects(fn() => rummy_handle($s, $config, 'friends', 'POST', ['op' => 'hack']), 'friends action');
    same(rummy_handle($s, $config, 'friends', 'POST', ['op' => 'invite', 'username' => 'user_b', 'code' => $code])['invited'], true);
    $as('b');
    $view = rummy_handle($s, $config, 'friends', 'GET', []);
    same(array_column($view['friends'], 'username'), ['user_a']);
    $inviteId = $view['invites'][0]['id'];
    same(rummy_tables_view($s, 'b')['account']['social']['invites'][0]['id'], $inviteId, 'Every poll carries live invites.');
    $room = rummy_handle($s, $config, 'join', 'POST', ['code' => $code, 'invite' => $inviteId]);
    same($room['code'], $code); check(rummy_find($s['rooms'][$code], 'b') !== null);
    same(rummy_handle($s, $config, 'friends', 'GET', [])['invites'], []);
    $as('c');
    rejects(fn() => rummy_handle($s, $config, 'join', 'POST', ['code' => $code, 'invite' => $inviteId]), 'expired');
    rejects(fn() => rummy_handle($s, $config, 'join', 'POST', ['code' => $code, 'password' => 'wrong']), 'Incorrect room password');
    same(rummy_handle($s, $config, 'friends', 'POST', ['op' => 'dismiss', 'invite' => 'whatever'])['invites'], []);
});

test('Profiles never return raw friend data', function() {
    $s = befriended(); rummy_friend_request($s, 'c', 'user_a');
    $p = rummy_profile($s, 'a');
    foreach (['friends', 'friendIn', 'tableInvites'] as $key) check(!array_key_exists($key, $p), $key);
    same($p['social']['requests'], 1);
});

echo "$passed friends tests passed\n";
