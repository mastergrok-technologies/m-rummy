<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';

function rounds_store(array $ids = ['a', 'b', 'c']): array {
    $store = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach ($ids as $id) rummy_register($store, $id, "user_$id", "Player $id", 'test-password-long');
    return $store;
}
/** A points round between the given accounts (plus optional bots), dealt by the first. */
function rounds_table(array &$s, array $ids, int $bots = 0): array {
    $r = rummy_create($ids[0], 'Player ' . $ids[0]);
    foreach (array_slice($ids, 1) as $id) rummy_join($r, $id, "Player $id", '');
    for ($i = 0; $i < $bots; $i++) rummy_bot($r, $ids[0]);
    rummy_start($r, $ids[0], array_keys($s['users']));
    return $r;
}

test('A finished round is saved once for every registered player dealt in', function() {
    $s = rounds_store(); $r = rounds_table($s, ['a', 'b', 'c']);
    rummy_finish($r, 1, [], 'last-player'); rummy_settle($s, $r);
    $rid = $r['roundId'];
    same(array_keys($s['roundLog']), [$rid]);
    foreach (['a', 'b', 'c'] as $id) same($s['users'][$id]['roundLog'], [$rid]);
    same($s['roundLog'][$rid]['owners'], ['a', 'b', 'c']);
    $pa = $r['result']['scores'][0]['penalty']; $pc = $r['result']['scores'][2]['penalty'];
    same($s['roundLog'][$rid]['award'], ['winner' => 'b', 'amount' => $pa + $pc, 'deltas' => ['a' => -$pa, 'c' => -$pc, 'b' => $pa + $pc]]);
    same(rummy_round_list($s, 'a')['rounds'][0]['delta'], -$pa);
    $before = $s; rummy_settle($s, $r); same($s, $before);
    $r['pointsSettled'] = false; rummy_settle($s, $r); same($s['users']['a']['roundLog'], [$rid]);
});

function seat(array $r, string $id): array { return $r['players'][rummy_find($r, $id)]; }
test('A saved round from before per-player changes still credits only its winner', function() {
    same(rummy_round_delta(['winner' => 'a', 'amount' => 100], 'a'), 100);
    same(rummy_round_delta(['winner' => 'a', 'amount' => 100], 'b'), 0);
    same(rummy_round_delta(['winner' => 'a', 'amount' => 30, 'deltas' => ['b' => -30, 'a' => 30]], 'b'), -30);
    same(rummy_round_delta(null, 'a'), 0);
});

test('Bots are never owners and a bot-only win is still saved for the human', function() {
    $s = rounds_store(['a']); $r = rounds_table($s, ['a'], 1);
    rummy_finish($r, 1, [], 'last-player'); rummy_settle($s, $r);
    $record = $s['roundLog'][$r['roundId']];
    same($record['owners'], ['a']);
    same(array_column($record['scores'], 'bot'), [false, true]);
    $view = rummy_round_list($s, 'a')['rounds'][0];
    same([$view['won'], $view['practice'], $view['earned'], $view['players']], [false, true, 0, 2]);
});

test('The list hides hands and account IDs; the detail hides account IDs', function() {
    $s = rounds_store(['a', 'b']); $r = rounds_table($s, ['a', 'b']);
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    $list = rummy_round_list($s, 'b');
    same([$list['total'], $list['offset']], [1, 0]);
    $row = $list['rounds'][0];
    check(!isset($row['scores']) && !isset($row['groups']), 'Summaries carry no hands.');
    $paid = $r['result']['scores'][1]['penalty'];
    same([$row['won'], $row['winnerName'], $row['earned'], $row['delta'], $row['mode'], $row['round']], [false, 'Player a', 0, -$paid, 'points', 1]);
    same($row['penalty'], $r['result']['scores'][1]['penalty']);
    $detail = rummy_round_detail($s, 'b', $r['roundId']);
    same(array_column($detail['scores'], 'you'), [false, true]);
    same(array_column($detail['scores'], 'winner'), [true, false]);
    same(count($detail['scores'][1]['hand']), 13);
    $json = json_encode($detail);
    check(!str_contains($json, '"id":"a"') && !str_contains($json, '"id":"b"'), 'No account IDs in the detail.');
    same(rummy_round_detail($s, 'a', $r['roundId'])['earned'], $paid);
});

test('Only a player dealt into a round can open it', function() {
    $s = rounds_store(); $r = rounds_table($s, ['a', 'b']);
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    rejects(fn() => rummy_round_detail($s, 'c', $r['roundId']), 'no longer in your history');
    rejects(fn() => rummy_round_detail($s, 'a', 'not-a-round'), 'Choose a round');
    rejects(fn() => rummy_round_detail($s, 'a', ['x']), 'Choose a round');
    rejects(fn() => rummy_round_detail($s, 'a', str_repeat('0', 32)), 'no longer in your history');
});

test('Each player keeps the newest 50 rounds; shared records go when nobody keeps them', function() {
    $s = rounds_store(['a', 'b']);
    $r = rounds_table($s, ['a', 'b']); $first = $r['roundId'];
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    rummy_leave($r, 'b'); rummy_bot($r, 'a');
    for ($i = 0; $i < RUMMY_ROUND_LOG_KEEP; $i++) {
        rummy_start($r, 'a', ['a']); rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    }
    same(count($s['users']['a']['roundLog']), RUMMY_ROUND_LOG_KEEP);
    check(!in_array($first, $s['users']['a']['roundLog'], true), 'The oldest round leaves a\'s list.');
    same($s['users']['b']['roundLog'], [$first], 'b was dealt into the first round only.');
    same($s['roundLog'][$first]['owners'], ['b']);
    same(count($s['roundLog']), RUMMY_ROUND_LOG_KEEP + 1);
    same(rummy_round_list($s, 'a', 40)['total'], RUMMY_ROUND_LOG_KEEP);
    same(count(rummy_round_list($s, 'a', 40)['rounds']), 10);
    rummy_release_round($s, $first, 'b');
    check(!isset($s['roundLog'][$first]), 'The last owner deletes the record.');
});

test('Pool deals are saved one by one and the game win is recorded on the final deal', function() {
    $s = rounds_store(['a', 'b']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_join($r, 'b', 'Player b', '');
    rummy_start($r, 'a', ['a', 'b'], 1); $deal1 = $r['roundId'];
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    same($s['roundLog'][$deal1]['award'], null);
    same([$s['roundLog'][$deal1]['deal'], $s['roundLog'][$deal1]['gameOver']], [1, false]);
    rummy_start($r, 'a', ['a', 'b'], 1); $deal2 = $r['roundId'];
    $r['players'][1]['total'] = 200;
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    check(!empty($r['game']['over']), 'b is out, so the game is over.');
    $owed = seat($r, 'b')['total']; check($owed >= 200);
    same($s['roundLog'][$deal2]['award'], ['winner' => 'a', 'amount' => $owed, 'deltas' => ['b' => -$owed, 'a' => $owed]]);
    $view = rummy_round_list($s, 'a')['rounds'][0];
    same([$view['deal'], $view['gameOver'], $view['wonGame'], $view['earned'], $view['gameWinnerName']], [2, true, true, $owed, 'Player a']);
    same(rummy_round_list($s, 'b')['rounds'][0]['wonGame'], false);
});

test('The profile never returns the round ID list', function() {
    $s = rounds_store(['a', 'b']); $r = rounds_table($s, ['a', 'b']);
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    check(!array_key_exists('roundLog', rummy_profile($s, 'a')), 'Profile omits roundLog.');
});

test('The rounds route needs a signed-in GET and validates paging', function() {
    $s = rounds_store(['a', 'b']);
    $s['sessions']['test-token'] = ['id' => 'a', 'csrf' => 'test-csrf', 'expires' => rummy_now() + 60000, 'accountId' => 'a'];
    $_COOKIE['mr_session'] = 'test-token'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'test-csrf'; $_SERVER['HTTP_ORIGIN'] = '';
    $config = ['create_room_key' => '', 'max_tables' => 3, 'max_rooms' => 100, 'app_origin' => '', 'win_points_per_opponent' => 100];
    $_GET = [];
    same(rummy_handle($s, $config, 'rounds', 'GET', []), ['rounds' => [], 'total' => 0, 'offset' => 0]);
    $_GET = ['offset' => '-1'];
    rejects(fn() => rummy_handle($s, $config, 'rounds', 'GET', []), 'Invalid history page');
    $_GET = ['id' => 'zz'];
    rejects(fn() => rummy_handle($s, $config, 'rounds', 'GET', []), 'Choose a round');
    $_GET = [];
    try { rummy_handle($s, $config, 'rounds', 'POST', []); check(false, 'POST must be refused.'); }
    catch (RummyApiError $e) { same($e->status, 405); }
});

test('The bonus route claims once with a POST of exactly {claim: true}', function() {
    $s = rounds_store(['a']);
    $s['sessions']['test-token'] = ['id' => 'a', 'csrf' => 'test-csrf', 'expires' => rummy_now() + 60000, 'accountId' => 'a'];
    $_COOKIE['mr_session'] = 'test-token'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'test-csrf'; $_SERVER['HTTP_ORIGIN'] = '';
    $config = ['create_room_key' => '', 'max_tables' => 3, 'max_rooms' => 100, 'app_origin' => '', 'win_points_per_opponent' => 100, 'point_value' => 1];
    $_GET = [];
    try { rummy_handle($s, $config, 'bonus', 'GET', []); check(false, 'GET must be refused.'); } catch (RummyApiError $e) { same($e->status, 405); }
    rejects(fn() => rummy_handle($s, $config, 'bonus', 'POST', ['claim' => true, 'amount' => 5000]), 'Send a bonus claim');
    $first = rummy_handle($s, $config, 'bonus', 'POST', ['claim' => true]);
    same([$first['claimed'], $first['account']['points'], $first['account']['bonus']['available']], [100, 10100, false]);
    rejects(fn() => rummy_handle($s, $config, 'bonus', 'POST', ['claim' => true]), 'already claimed');
    same($s['users']['a']['points'], 10100);
});

echo "$passed round history tests passed\n";
