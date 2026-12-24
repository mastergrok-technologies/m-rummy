<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';

const QT0 = 1798000200000;
function quick_store(array $ids = ['a', 'b', 'c']): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach ($ids as $id) rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
    return $s;
}
function quick_config(array $extra = []): array { return $extra + ['create_room_key' => '', 'max_rooms' => 100, 'app_origin' => '', 'win_points_per_opponent' => 100, 'point_value' => 1]; }
function humans(array $room): array { return array_values(array_map(fn($p) => $p['id'], array_filter($room['players'], fn($p) => !$p['bot']))); }

test('The first player opens a quick table that deals itself in 20 seconds', function() {
    $s = quick_store();
    $code = rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0);
    $room = $s['rooms'][$code];
    same([$room['quick'], $room['quickStartAt'], $room['host'], $room['mode'], $room['status']], [true, QT0 + RUMMY_QUICK_FILL_MS, 'a', 'points', 'lobby']);
    same(rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0 + 1000), $code, 'Asking again returns the same table.');
    same(count($s['rooms']), 1);
});

test('Later players join the busiest open table in their mode; a second player brings the deal forward', function() {
    $s = quick_store(['a', 'b', 'c', 'd']);
    $points = rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0);
    $pool = rummy_quick_play($s, quick_config(), 'b', 'pool', 101, QT0);
    check($pool !== $points, 'Different modes never share a table.');
    same(rummy_quick_play($s, quick_config(), 'c', 'points', 0, QT0 + 2000), $points);
    same(humans($s['rooms'][$points]), ['a', 'c']);
    same($s['rooms'][$points]['quickStartAt'], QT0 + 2000 + RUMMY_QUICK_GATHER_MS);
    same(rummy_quick_play($s, quick_config(), 'd', 'pool', '101', QT0 + 3000), $pool);
    rejects(fn() => rummy_quick_play($s, quick_config(), 'a', 'pool', 150), 'Pool 101');
});

test('Private and password tables are never matched, and a full table is skipped', function() {
    $s = quick_store(['a', 'b', 'c']);
    $private = rummy_create('a', 'Player a'); $s['rooms'][$private['code']] = $private;
    $locked = rummy_create('b', 'Player b', 'secret-pass'); $locked['quick'] = true; $s['rooms'][$locked['code']] = $locked;
    $code = rummy_quick_play($s, quick_config(), 'c', 'points', null, QT0);
    check($code !== $private['code'] && $code !== $locked['code'], 'A fresh quick table was opened.');
    $s['rooms'][$code]['players'] = array_merge($s['rooms'][$code]['players'], array_map(fn($i) => rummy_player("bot-$i", "Bot $i", true), range(1, 5)));
    same(count($s['rooms'][$code]['players']), 6);
    check(!rummy_quick_open($s['rooms'][$code], 'points', 0), 'A full table is not open.');
});

test('A lone player gets two medium bots and the round deals when the timer runs out', function() {
    $s = quick_store(['a']);
    $code = rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0);
    $room = &$s['rooms'][$code];
    rummy_quick_tick($s, $room, quick_config(), QT0 + RUMMY_QUICK_FILL_MS - 1);
    same($room['status'], 'lobby');
    rummy_quick_tick($s, $room, quick_config(), QT0 + RUMMY_QUICK_FILL_MS);
    same([$room['status'], count($room['players']), $room['quickStartAt']], ['playing', 3, null]);
    same(array_map(fn($p) => $p['level'] ?? null, array_values(array_filter($room['players'], fn($p) => $p['bot']))), ['medium', 'medium']);
    unset($room);
});

test('Two players deal without bots; the next round follows 20 seconds after the result', function() {
    $s = quick_store(['a', 'b']);
    $code = rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0);
    rummy_quick_play($s, quick_config(), 'b', 'points', null, QT0 + 1000);
    $room = &$s['rooms'][$code];
    rummy_quick_tick($s, $room, quick_config(), QT0 + 1000 + RUMMY_QUICK_GATHER_MS);
    same([$room['status'], count($room['players']), $room['round']], ['playing', 2, 1]);
    rummy_drop($room, 'b'); rummy_settle($s, $room);
    same($s['users']['a']['points'], 10020, 'Quick rounds pay like any Points round.');
    rummy_quick_tick($s, $room, quick_config(), QT0 + 50000);
    same([$room['status'], $room['quickStartAt']], ['finished', QT0 + 50000 + RUMMY_QUICK_NEXT_MS]);
    $v = $room['version']; rummy_quick_tick($s, $room, quick_config(), QT0 + 51000);
    same([$room['quickStartAt'], $room['version']], [QT0 + 50000 + RUMMY_QUICK_NEXT_MS, $v], 'The result schedules the next deal once.');
    rummy_quick_tick($s, $room, quick_config(), QT0 + 50000 + RUMMY_QUICK_NEXT_MS);
    same([$room['status'], $room['round']], ['playing', 2]);
    unset($room);
});

test('A finished pool game starts a new game on its own; the mode cannot be changed', function() {
    $s = quick_store(['a', 'b']);
    $code = rummy_quick_play($s, quick_config(), 'a', 'pool', 101, QT0);
    rummy_quick_play($s, quick_config(), 'b', 'pool', 101, QT0);
    $room = &$s['rooms'][$code];
    rummy_quick_tick($s, $room, quick_config(), QT0 + RUMMY_QUICK_GATHER_MS);
    same($room['status'], 'playing');
    $room['players'][1]['total'] = 100; rummy_drop($room, 'b'); rummy_settle($s, $room);
    same($room['game']['over'], true);
    rummy_quick_tick($s, $room, quick_config(), QT0 + 60000);
    rummy_quick_tick($s, $room, quick_config(), QT0 + 60000 + RUMMY_QUICK_NEXT_MS);
    same([$room['status'], $room['game']['deal'], $room['game']['over']], ['playing', 1, false]);
    same(array_column($room['players'], 'total'), [0, 0], 'A new game resets totals.');
    $room['status'] = 'finished';
    rejects(fn() => rummy_set_mode($room, 'a', 'points', null), 'keep their game mode');
    unset($room);
});

test('Quick Play respects the table cap and a host access code', function() {
    $s = quick_store(['a', 'b']);
    for ($i = 0; $i < 3; $i++) { $r = rummy_create('a', 'Player a'); $s['rooms'][$r['code']] = $r; }
    rejects(fn() => rummy_quick_play($s, quick_config(), 'a', 'points', null, QT0), 'Leave your current table');
    rejects(fn() => rummy_quick_play($s, quick_config(['create_room_key' => 'host-only']), 'b', 'points', null, QT0), 'No Quick Play table is open');
});

test('Other Points tables also deal 20 seconds after a result, never with bots added; Pool waits for the host', function() {
    $s = quick_store(['a', 'b']); $room = rummy_create('a', 'Asha', '', 'points', 0); rummy_join($room, 'b', 'Bala', '');
    rummy_quick_tick($s, $room, quick_config(), QT0); same([$room['status'], $room['quickStartAt']], ['lobby', null]);
    rummy_start($room, 'a'); rummy_drop($room, 'b');
    rummy_quick_tick($s, $room, quick_config(), QT0); same([$room['status'], $room['quickStartAt']], ['finished', QT0 + 20000]);
    $pool = array_replace($room, ['mode' => 'pool', 'target' => 101]); rummy_quick_tick($s, $pool, quick_config(), QT0 + 20000); same([$pool['status'], $pool['quickStartAt']], ['finished', null]);
    $alone = $room; array_pop($alone['players']); rummy_quick_tick($s, $alone, quick_config(), QT0 + 20000); same([$alone['status'], count($alone['players'])], ['finished', 1]);
    rummy_quick_tick($s, $room, quick_config(), QT0 + 19999); same($room['status'], 'finished');
    rummy_quick_tick($s, $room, quick_config(), QT0 + 20000); same([$room['status'], $room['round'], count($room['players'])], ['playing', 2, 2]);
});
test('A player who leaves during a round is free at once and still pays when it ends', function() {
    $s = quick_store(['a', 'b', 'c']); $room = rummy_create('a', 'Asha', '', 'points', 0); rummy_join($room, 'b', 'Bala', ''); rummy_join($room, 'c', 'Chitra', '');
    rummy_start($room, 'a', ['a', 'b', 'c'], 2); rummy_leave($room, 'b'); rummy_settle($s, $room);
    same([rummy_find($room, 'b'), $s['users']['b']['points']], [null, 10000]);
    rummy_drop($room, 'c'); rummy_settle($s, $room);
    same([$s['users']['a']['points'], $s['users']['b']['points'], $s['users']['c']['points']], [10080, 9960, 9960]);
});
test('The quickplay route needs a signed-in POST and returns the table view', function() {
    $s = quick_store(['a']);
    $s['sessions']['tq'] = ['id' => 'a', 'csrf' => 'c', 'expires' => rummy_now() + 60000, 'accountId' => 'a'];
    $_COOKIE['mr_session'] = 'tq'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'c'; $_SERVER['HTTP_ORIGIN'] = ''; $_GET = [];
    $view = rummy_handle($s, quick_config(), 'quickplay', 'POST', ['mode' => 'deals', 'target' => 2]);
    same([$view['quick'], $view['mode'], $view['target'], $view['status']], [true, 'deals', 2, 'lobby']);
    check(is_int($view['quickStartAt']) && $view['quickStartAt'] > rummy_now());
    same(rummy_tables_view($s, 'a')['tables'][0]['quick'], true);
    try { rummy_handle($s, quick_config(), 'quickplay', 'GET', []); check(false, 'GET must be refused.'); } catch (RummyApiError $e) { same($e->status, 405); }
});

echo "$passed quick play tests passed\n";
