<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const GOOD = ['signups' => true, 'newTables' => true, 'quickPlay' => false, 'pointValue' => 5, 'maxRooms' => 50, 'turnSeconds' => 30, 'arrangeSeconds' => 90, 'signupPoints' => 500, 'dailyBonus' => 50];
function admin_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a', 'b'] as $id) rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
    $s['sessions']['t'] = ['id' => 'a', 'csrf' => 'c', 'expires' => rummy_now() + 60000, 'accountId' => 'a'];
    $_COOKIE['mr_session'] = 't'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'c'; $_SERVER['HTTP_ORIGIN'] = ''; return $s;
}
test('Settings are checked, and win over the config file', function() {
    $s = admin_store(); rummy_admin_settings($s, GOOD);
    $config = rummy_admin_config(['point_value' => 1, 'max_rooms' => 100, 'data_dir' => 'x'], $s);
    same([$config['point_value'], $config['max_rooms'], $config['quick_play'], $config['data_dir']], [5, 50, false, 'x']);
    same([rummy_rule('turn_seconds'), rummy_rule('arrange_seconds'), rummy_bonus_amount(3)], [30, 90, 150]); rummy_register($s, 'n', 'newcomer', 'New one', 'test-password-long'); same($s['users']['n']['points'], 500);
    $s['settings'] = ['point_value' => 5]; rummy_admin_config([], $s); same([rummy_rule('turn_seconds'), rummy_rule('signup_points')], [60, 10000]);
    foreach ([['turnSeconds' => 5], ['pointValue' => 0], ['pointValue' => '5'], ['pointValue' => 101], ['maxRooms' => 501], ['signups' => 1]] as $bad) rejects(fn() => rummy_admin_settings($s, $bad + GOOD));
    rejects(fn() => rummy_admin_settings($s, GOOD + ['data_dir' => '/tmp']), 'every setting'); rejects(fn() => rummy_admin_settings($s, null)); same($s['settings']['point_value'], 5);
});
test('Switched-off features refuse players', function() {
    $s = admin_store(); $base = ['app_origin' => '', 'create_room_key' => '', 'max_rooms' => 9, 'secure_cookies' => false];
    $try = fn(array $off, string $route) => function() use ($s, $base, $off, $route) { rummy_handle($s, $off + $base, $route, 'POST', ['mode' => 'points']); };
    rejects($try(['new_tables' => false], 'create'), 'New tables are closed'); rejects($try(['new_tables' => false], 'quickplay'), 'Quick Play is closed'); rejects($try(['quick_play' => false], 'quickplay'), 'Quick Play is closed');
    $try([], 'create')();
    unset($s['sessions']['t']['accountId']); $s['sessions']['t']['id'] = 'new';
    rejects(function() use ($s, $base) { rummy_handle($s, ['signups' => false] + $base, 'register', 'POST', []); }, 'New accounts are closed');
});
test('A message reaches every phone once, and the website until it is removed or old', function() {
    $s = admin_store(); $now = rummy_now();
    foreach (['a' => 'phone-of-a-0123456789', 'b' => 'phone-of-b-0123456789'] as $id => $token) rummy_push_route($s, $id, ['token' => $token, 'on' => true], $now);
    $before = $s; rummy_admin_notify($s, ['title' => " Diwali\ntable ", 'body' => 'Join us at 8 ♣'], $now);
    $news = rummy_push_news($before, $s, $now); same(array_column($news, 'token'), ['phone-of-a-0123456789', 'phone-of-b-0123456789']); same([$news[0]['title'], $news[0]['tag']], ['Diwali table', 'news']);
    same(rummy_push_news($s, $s, $now), []);
    same(rummy_tables_view($s, 'a')['notice']['body'], 'Join us at 8 ♣'); same(rummy_notice($s, $now + RUMMY_NOTICE_MS + 1), null);
    foreach ([['title' => '', 'body' => 'x'], ['title' => 'x', 'body' => str_repeat('x', 241)], ['title' => ['x'], 'body' => 'x']] as $bad) rejects(fn() => rummy_admin_notify($s, $bad, $now), 'Write a');
    $before = $s; $s['notices'][0]['removed'] = true; same([rummy_notice($s, $now), rummy_push_news($before, $s, $now)], [null, []]);
});
test('Without its file the admin page stays closed', function() {
    $s = admin_store(); same(rummy_admin_account($s, ['data_dir' => '/nowhere']), null);
    same(rummy_handle($s, ['data_dir' => '/nowhere'], 'admin', 'GET', []), ['signedIn' => false]);
    rejects(function() use ($s) { rummy_handle($s, ['data_dir' => '/nowhere'], 'admin', 'POST', ['action' => 'login', 'username' => '', 'password' => '']); }, 'not set up');
});
echo "\n$passed admin tests passed.\n";
