<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const OLD = 'test-password-long';
function security_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a', 'b', 'c'] as $id) {
        rummy_register($s, $id, "player_$id", "Player $id", OLD);
        $s['sessions']["$id-here"] = ['id' => $id, 'accountId' => $id, 'csrf' => 'csrf', 'expires' => rummy_now() + 60000];
    }
    $s['sessions']['a-other'] = $s['sessions']['a-here'];
    $s['push'] = [str_repeat('p', 30) => ['user' => 'a', 'time' => 1], str_repeat('q', 30) => ['user' => 'b', 'time' => 1]];
    $_COOKIE['mr_session'] = 'a-here'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'csrf'; $_SERVER['HTTP_ORIGIN'] = 'http://localhost'; $_SERVER['HTTP_HOST'] = 'localhost'; $_GET = [];
    return $s;
}
function call(array &$s, string $route, array $input, string $method = 'POST'): array { return @rummy_handle($s, ['app_origin' => '', 'secure_cookies' => false], $route, $method, $input); }
function sessions_of(array $s, string $id): array { return array_keys(array_filter($s['sessions'], fn($one) => $one['id'] === $id)); }

test('A new password replaces the old one and signs out every other device', function() {
    $s = security_store(); $before = $s;
    $view = call($s, 'password', ['currentPassword' => OLD, 'newPassword' => 'a-better-password']);
    same([$view['id'], $view['account']['username'], $view['account']['points']], ['a', 'player_a', 10000]);
    same(rummy_verify_login($s, 'player_a', 'a-better-password'), 'a'); rejects(fn() => rummy_verify_login($s, 'player_a', OLD), 'Incorrect');
    $mine = sessions_of($s, 'a'); same(count($mine), 1); check(!in_array($mine[0], ['a-here', 'a-other'], true)); same($s['sessions'][$mine[0]]['csrf'], $view['csrf']);
    same(array_keys($s['push']), [str_repeat('q', 30)]); same(sessions_of($s, 'b'), ['b-here']);
    same([$s['users']['b'], $s['pointEvents'], $s['usernames']], [$before['users']['b'], $before['pointEvents'], $before['usernames']]);
});
test('A password change is refused without the right password, a usable new one, or exactly two fields', function() {
    foreach ([[['currentPassword' => 'wrong-password', 'newPassword' => 'a-better-password'], 'Incorrect current password'], [['currentPassword' => OLD, 'newPassword' => 'short'], '10'], [['currentPassword' => OLD, 'newPassword' => OLD], 'different'],
        [['currentPassword' => OLD], 'new one'], [['currentPassword' => OLD, 'newPassword' => 'a-better-password', 'points' => 9], 'new one'], [['currentPassword' => [], 'newPassword' => 'a-better-password'], 'Incorrect current password']] as [$input, $why]) {
        $s = security_store(); $before = $s; rejects(function() use (&$s, $input) { call($s, 'password', $input); }, $why); same([$s['users'], $s['sessions']], [$before['users'], $before['sessions']]);
    }
});
test('Both need a signed-in account, a POST and the request token, and share five tries', function() {
    foreach (['password', 'deleteaccount'] as $route) {
        $s = security_store(); rejects(function() use (&$s, $route) { call($s, $route, [], 'GET'); }, 'Method');
        $_SERVER['HTTP_X_CSRF_TOKEN'] = 'bad'; rejects(function() use (&$s, $route) { call($s, $route, []); }, 'verification');
        $s = security_store(); unset($s['sessions']['a-here']['accountId']); rejects(function() use (&$s, $route) { call($s, $route, []); }, 'Sign in');
    }
    $s = security_store();
    for ($i = 0; $i < 5; $i++) rejects(function() use (&$s, $i) { call($s, $i % 2 ? 'password' : 'deleteaccount', ['currentPassword' => 'wrong-password'] + ($i % 2 ? ['newPassword' => 'a-better-password'] : ['confirm' => true])); }, 'Incorrect current password');
    rejects(function() use (&$s) { call($s, 'deleteaccount', ['currentPassword' => OLD, 'confirm' => true]); }, 'Too many'); check(isset($s['users']['a']));
});
test('Deleting an account removes the player and everything only they had', function() {
    $s = security_store(); $now = rummy_now(); rummy_befriend($s, 'a', 'b', $now);
    foreach (['a', 'b'] as $id) rummy_submit_feedback($s, $id, ['id' => str_repeat($id, 32), 'category' => 'idea', 'message' => 'Hello']);
    foreach ([['currentPassword' => 'wrong-password', 'confirm' => true], ['currentPassword' => OLD], ['currentPassword' => OLD, 'confirm' => 'yes']] as $input) { rejects(function() use (&$s, $input) { call($s, 'deleteaccount', $input); }); check(isset($s['users']['a'])); }
    $view = call($s, 'deleteaccount', ['currentPassword' => OLD, 'confirm' => true]);
    same([$view['account'], $view['room']], [null, null]); check($view['id'] !== 'a');
    same([isset($s['users']['a']), isset($s['usernames']['player_a']), sessions_of($s, 'a'), array_keys($s['push'])], [false, false, [], [str_repeat('q', 30)]]);
    same(array_filter($s['pointEvents'], fn($event) => $event['userId'] === 'a'), []); same(array_keys($s['feedback']), [str_repeat('b', 32)]); same(rummy_friends_view($s, 'b')['friends'], []);
    check(!str_contains(json_encode($s), 'player_a')); same($s['adminLog'][0]['text'], 'A player deleted their own account.');
    rejects(fn() => rummy_verify_login($s, 'player_a', OLD), 'Incorrect'); rummy_register($s, 'new', 'player_a', 'Someone else', OLD); same($s['users']['new']['points'], 10000);
});
foreach (['points', 'pool'] as $mode) test("Deleting an account in the middle of a $mode round lets the others finish", function() use ($mode) {
    $s = security_store(); $r = rummy_create('a', 'Player a'); if ($mode === 'pool') rummy_set_mode($r, 'a', 'pool', 101);
    foreach (['b', 'c'] as $id) rummy_join($r, $id, "Player $id", '');
    rummy_start($r, 'a', array_keys($s['users'])); $code = $r['code']; $s['rooms'][$code] = $r;
    call($s, 'deleteaccount', ['currentPassword' => OLD, 'confirm' => true]);
    same(rummy_find($s['rooms'][$code], 'a'), null); same($s['rooms'][$code]['status'], 'playing'); check(in_array($s['rooms'][$code]['host'], ['b', 'c'], true));
    rummy_drop($s['rooms'][$code], 'b'); rummy_settle($s, $s['rooms'][$code]); same($s['rooms'][$code]['status'], 'finished');
    foreach (['b', 'c'] as $id) { rummy_tables_view($s, $id, $code); rummy_profile($s, $id); rummy_round_list($s, $id, 0); check($s['users'][$id]['points'] >= 0); }
    check(!isset($s['users']['a'])); same($s['users']['b']['points'] + $s['users']['c']['points'], 20000);
});
echo "\n$passed account security tests passed.\n";
