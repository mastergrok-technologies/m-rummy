<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
require __DIR__ . '/modes-helpers.php';

test('Mode is validated at creation and defaults to points', function() {
    $r = rummy_create('p0', 'Host'); same([$r['mode'], $r['target'], $r['game']], ['points', 0, null]);
    same([rummy_create('p0', 'Host', '', 'pool', 101)['mode'], rummy_create('p0', 'Host', '', 'pool', 201)['target']], ['pool', 201]);
    foreach ([2, 3, 6] as $deals) same(rummy_create('p0', 'Host', '', 'deals', $deals)['target'], $deals);
    same(rummy_create('p0', 'Host', '', 'pool', '101')['target'], 101);
    same(rummy_create('p0', 'Host', '', 'points', 999)['target'], 0);
    rejects(fn() => rummy_create('p0', 'Host', '', 'cash', 101), 'Choose Points');
    rejects(fn() => rummy_create('p0', 'Host', '', ['pool'], 101), 'Choose Points');
    rejects(fn() => rummy_create('p0', 'Host', '', 'pool', 150), 'Pool 101');
    rejects(fn() => rummy_create('p0', 'Host', '', 'pool', null), 'Pool 101');
    rejects(fn() => rummy_create('p0', 'Host', '', 'deals', 4), '2, 3 or 6');
    rejects(fn() => rummy_create('p0', 'Host', '', 'deals', 2.0), '2, 3 or 6');
    $s = modes_store();
    $view = rummy_handle($s, modes_config(), 'create', 'POST', ['mode' => 'deals', 'target' => 3]);
    same([$view['mode'], $view['target'], $view['game']], ['deals', 3, null]);
    rejects(function() use (&$s) { rummy_handle($s, modes_config(), 'create', 'POST', ['mode' => 'pool', 'target' => 3]); }, 'Pool 101');
});

test('Host changes the mode only in the waiting room', function() {
    $r = mode_table('points', 0, 2, false);
    rejects(function() use (&$r) { rummy_set_mode($r, 'p1', 'pool', 101); }, 'Only the host');
    rejects(function() use (&$r) { rummy_set_mode($r, 'p0', 'pool', 7); }, 'Pool 101');
    rummy_set_mode($r, 'p0', 'pool', 201); same([$r['mode'], $r['target']], ['pool', 201]);
    $v = $r['version']; rummy_set_mode($r, 'p0', 'pool', 201); same($r['version'], $v);
    rummy_start($r, 'p0');
    rejects(function() use (&$r) { rummy_set_mode($r, 'p0', 'deals', 2); }, 'waiting room');
});

test('Legacy rooms migrate to points mode idempotently without a schema bump', function() {
    $legacy = table(2);
    unset($legacy['mode'], $legacy['target'], $legacy['game']);
    foreach ($legacy['players'] as &$p) unset($p['spectator'], $p['eliminated'], $p['sitOut']); unset($p);
    $store = rummy_migrate(['sessions' => [], 'rooms' => ['ROOM' => $legacy], 'limits' => [], 'schemaVersion' => 2]);
    $room = $store['rooms']['ROOM'];
    same([$room['mode'], $room['target'], $room['game'], $store['schemaVersion']], ['points', 0, null, 2]);
    same([$room['players'][1]['spectator'], $room['players'][1]['eliminated'], $room['players'][1]['sitOut']], [false, 0, false]);
    same($room['players'][0]['hand'], $legacy['players'][0]['hand']);
    same(rummy_migrate($store), $store);
    // A migrated mid-round room keeps playing as points.
    rummy_drop($store['rooms']['ROOM'], 'p1'); same($store['rooms']['ROOM']['result']['scores'][1]['penalty'], 20);
});

test('Pool drop penalties are 20/40 for 101 and 25/50 for 201; points and deals stay 20/40', function() {
    foreach ([['pool', 101, 20, 40], ['pool', 201, 25, 50], ['deals', 3, 20, 40], ['points', 0, 20, 40]] as [$mode, $target, $first, $middle]) {
        $r = mode_table($mode, $target, 3);
        same($r['players'][0]['dropped'], false);
        rummy_drop($r, 'p1'); same(seat($r, 'p1')['penalty'], $first);
        $r['players'][2]['turns'] = 1; rummy_drop($r, 'p2'); same(seat($r, 'p2')['penalty'], $middle);
        same(rummy_public($r, 'p0')['dropPenalties'], [$first, $middle]);
        same(seat($r, 'p1')['total'], $first);
    }
    // The 80 cap per round is unchanged.
    $r = mode_table('pool', 201, 2);
    // No runs (ranks three apart) and no wild cards: 112 points, capped at 80.
    $r['wildRank'] = 2; $r['players'][1]['hand'] = cards('S13 S10 S7 H13 H10 H7 D13 D10 D7 C13 C10 C7 S4');
    rummy_finish($r, 0); same(seat($r, 'p1')['total'], 80);
});

test('Pool 101: exactly 101 eliminates, 100 does not, and eliminated players are not dealt in', function() {
    $r = mode_table('pool', 101, 3);
    set_total($r, 'p1', 81); set_total($r, 'p2', 80);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    same($r['status'], 'finished'); same(seat($r, 'p1')['total'], 101); same(seat($r, 'p2')['total'], 100);
    same(seat($r, 'p1')['eliminated'], 1); same(seat($r, 'p2')['eliminated'], 0);
    same($r['game']['eliminations'], [['id' => 'p1', 'name' => 'Friend 1', 'deal' => 1, 'total' => 101]]);
    same($r['game']['over'], false);
    rummy_start($r, 'p0');
    same($r['game']['deal'], 2);
    same(count(seat($r, 'p1')['hand']), 0); same(seat($r, 'p1')['spectator'], true); same(seat($r, 'p1')['dropped'], true);
    same(count(seat($r, 'p0')['hand']), 13); same(count(seat($r, 'p2')['hand']), 13);
    same(physical_count($r), 106);
    // Round 2 starts at seat 1, the spectator; the turn moves to the next dealt player.
    same($r['players'][$r['turn']]['id'], 'p2');
    rejects(function() use (&$r) { rummy_drop($r, 'p1'); }, 'already out');
    $view = rummy_public($r, 'p1'); same($view['hand'], []); check(!str_contains(json_encode($view['players']), '"hand"'));
    rummy_drop($r, 'p2'); same($r['status'], 'finished');
    $ids = array_column($r['result']['scores'], 'id'); same($ids, ['p0', 'p2']);
    same(seat($r, 'p1')['total'], 101);
});

test('Pool 201: exactly 201 eliminates, 200 does not', function() {
    $r = mode_table('pool', 201, 3);
    set_total($r, 'p1', 176); set_total($r, 'p2', 175);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    same([seat($r, 'p1')['total'], seat($r, 'p1')['eliminated']], [201, 1]);
    same([seat($r, 'p2')['total'], seat($r, 'p2')['eliminated']], [200, 0]);
    same($r['game']['over'], false);
});

test('Pool game ends when one player is left standing; no deal or join until a new game', function() {
    $r = mode_table('pool', 101, 3);
    set_total($r, 'p1', 90); set_total($r, 'p2', 95);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    same($r['game']['over'], true); same($r['game']['winner'], 'p0'); same($r['game']['winnerName'], 'Host');
    same($r['game']['reason'], 'last-standing');
    same(array_column($r['game']['standings'], 'id'), ['p0', 'p1', 'p2']);
    same(array_column($r['game']['eliminations'], 'deal'), [1, 1]);
    $game = rummy_public($r, 'p1')['game'];
    same([$game['over'], $game['winner']], [true, 'p0']); check(!isset($game['participants']) && !isset($game['id']));
    rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'Start a new game');
    // Between games anyone may join.
    rummy_join($r, 'p3', 'Late friend', ''); same(count($r['players']), 4);
});

test('Nobody joins or adds bots mid-game; spectators may leave mid-deal', function() {
    $r = mode_table('pool', 101, 3);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    rejects(function() use (&$r) { rummy_join($r, 'p9', 'Late', ''); }, 'game is in progress');
    rejects(function() use (&$r) { rummy_bot($r, 'p0'); }, 'between games');
    set_total($r, 'p1', 101); $r['players'][1]['eliminated'] = 1;
    rummy_start($r, 'p0');
    rejects(function() use (&$r) { rummy_leave($r, 'p2'); }, 'after the round ends');
    $turn = $r['players'][$r['turn']]['id'];
    rummy_leave($r, 'p1');
    same(rummy_find($r, 'p1'), null); same($r['players'][$r['turn']]['id'], $turn); same($r['status'], 'playing');
    same(physical_count($r), 106);
});

test('A contender leaving between deals can end the game', function() {
    $r = mode_table('pool', 101, 3);
    set_total($r, 'p1', 100); rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    same($r['game']['over'], false);
    rummy_leave($r, 'p2');
    same([$r['game']['over'], $r['game']['winner']], [true, 'p0']);
});

test('Deals: the game ends after the last deal with the lowest total winning', function() {
    $r = mode_table('deals', 2, 2);
    rummy_drop($r, 'p1');
    same([$r['game']['deal'], $r['game']['over']], [1, false]);
    rummy_start($r, 'p0');
    same($r['players'][$r['turn']]['id'], 'p1');
    rummy_drop($r, 'p1');
    same([$r['game']['deal'], $r['game']['over'], $r['game']['winner'], $r['game']['reason']], [2, true, 'p0', 'lowest-total']);
    same(seat($r, 'p1')['total'], 40);
    rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'Start a new game');
});

test('Deals tie: an extra deal among the tied players only, repeated until one wins', function() {
    $r = mode_table('deals', 2, 3);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');               // deal 1: p0 0, p1 20, p2 20
    rummy_start($r, 'p0');
    rummy_drop($r, 'p0'); rummy_drop($r, 'p2');               // deal 2: p0 20, p1 20, p2 40
    same([seat($r, 'p0')['total'], seat($r, 'p1')['total'], seat($r, 'p2')['total']], [20, 20, 40]);
    same([$r['game']['over'], $r['game']['tiebreak'], $r['game']['tied']], [false, true, ['p0', 'p1']]);
    same([seat($r, 'p2')['sitOut'], seat($r, 'p0')['sitOut']], [true, false]);
    rummy_start($r, 'p0');                                     // deal 3: tie-break
    same(seat($r, 'p2')['spectator'], true); same(count(seat($r, 'p2')['hand']), 0);
    same(count(seat($r, 'p0')['hand']), 13); same(count(seat($r, 'p1')['hand']), 13);
    same($r['players'][$r['turn']]['id'], 'p0');
    $r2 = $r;
    rummy_drop($r, 'p1');
    same([$r['game']['over'], $r['game']['winner'], $r['game']['reason']], [true, 'p0', 'tiebreak']);
    same(array_column($r['result']['scores'], 'id'), ['p0', 'p1']);
    same(seat($r, 'p2')['total'], 40);
    // Tied again after the extra deal: play yet another one.
    $r2['wildRank'] = 13; $r2['players'][1]['hand'] = valid_hand();
    rummy_finish($r2, 0); // p0 wins; p1's valid-but-undeclared hand scores 0: still tied on 20.
    same([$r2['game']['over'], $r2['game']['tiebreak'], $r2['game']['tied']], [false, true, ['p0', 'p1']]);
    rummy_start($r2, 'p0'); same($r2['game']['deal'], 4); same(seat($r2, 'p2')['spectator'], true);
});

test('Timeouts and practice bots keep working with a spectator seated', function() {
    $r = rummy_create('p0', 'Host', '', 'pool', 101);
    rummy_bot($r, 'p0'); rummy_join($r, 'p2', 'Friend', '');
    rummy_start($r, 'p0');
    set_total($r, 'p2', 100); rummy_drop($r, 'p2');
    if ($r['status'] === 'playing') rummy_drop($r, 'p0');
    same(seat($r, 'p2')['eliminated'], 1);
    if (!$r['game']['over']) {
        rummy_start($r, 'p0');
        for ($i = 0; $i < 60 && $r['status'] === 'playing'; $i++) {
            $r['deadline'] = 0; check(rummy_tick($r));
            check(!$r['players'][$r['turn']]['spectator'], 'A spectator never has the turn.');
            same(physical_count($r), 106);
        }
    }
});

test('Pool and deals pay nothing per round; the game winner is paid once at game end', function() {
    $s = modes_store(['a', 'b', 'c']);
    $code = store_game($s, 'pool', 101, ['a', 'b', 'c']);
    $room = &$s['rooms'][$code];
    same($room['game']['participants'], ['a', 'b', 'c']);
    rummy_drop($room, 'b'); rummy_drop($room, 'c');
    rummy_settle($s, $room);
    same([$s['users']['a']['points'], $s['users']['a']['wins'], $s['users']['a']['roundsPlayed']], [10000, 0, 0]);
    same($room['result']['pointsAward']['deferred'], true); same($room['result']['pointsAward']['amount'], 0);
    check(!array_filter(array_keys($s['pointEvents']), fn($k) => str_starts_with($k, 'round:') || str_starts_with($k, 'game:')));
    $v = $room['version']; rummy_settle($s, $room); same($room['version'], $v);
    // Deal 2: b and c reach the target and are eliminated; a wins the game.
    rummy_start($room, 'a', array_keys($s['users']));
    set_total($room, 'b', 100); set_total($room, 'c', 100);
    rummy_drop($room, 'b'); rummy_drop($room, 'c');
    same($room['game']['over'], true);
    for ($i = 0; $i < 3; $i++) { rummy_settle($s, $room); rummy_tables_view($s, 'a', $code); }
    same($s['users']['a']['points'], 10240); same($s['users']['b']['points'], 9880); same($s['users']['c']['points'], 9880);
    same([$s['users']['a']['wins'], $s['users']['a']['roundsPlayed'], $s['users']['b']['wins'], $s['users']['b']['roundsPlayed']], [1, 1, 0, 1]);
    $gameId = $room['game']['id'];
    same($s['pointEvents']["game:$gameId:a"]['amount'], 240); same($s['pointEvents']["game:$gameId:a"]['type'], 'win');
    same($s['pointEvents']["game:$gameId:b"]['amount'], -120); same($s['pointEvents']["game:$gameId:b"]['type'], 'loss');
    same($s['pointEvents']["game:$gameId:b"]['game']['totalPenalty'], 120);
    same(count(array_filter(array_keys($s['pointEvents']), fn($k) => str_starts_with($k, 'game:'))), 3);
    same($room['result']['pointsAward'], ['winner' => 'a', 'amount' => 240, 'eligible' => true, 'pointValue' => 1, 'deltas' => ['b' => -120, 'c' => -120, 'a' => 240], 'game' => true]);
    same($room['game']['award']['amount'], 240);
    // Idempotent even if the settled flag were lost: event IDs stop a second credit.
    $room['game']['settled'] = false; rummy_settle($s, $room);
    same($s['users']['a']['points'], 10240); same($s['users']['a']['wins'], 1);
    unset($room);
});

test('Deals game payout uses the first-deal snapshot; bot-only games pay nothing', function() {
    $s = modes_store(['a', 'b']);
    $code = store_game($s, 'deals', 2, ['a', 'b']);
    $room = &$s['rooms'][$code];
    rummy_drop($room, 'b'); rummy_settle($s, $room);
    same($s['users']['a']['points'], 10000);
    rummy_start($room, 'a', []);   // A later deal's account list does not change the snapshot.
    rummy_drop($room, 'b'); rummy_settle($s, $room);
    same($room['game']['over'], true); same($s['users']['a']['points'], 10040); same($s['users']['b']['points'], 9960);
    unset($room);
    $s2 = modes_store(['a']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_bot($r, 'a'); rummy_start($r, 'a', array_keys($s2['users']));
    $s2['rooms'][$r['code']] = $r; $room = &$s2['rooms'][$r['code']];
    set_total($room, $room['players'][1]['id'], 100); rummy_drop($room, $room['players'][1]['id']);
    same($room['game']['over'], true); rummy_settle($s2, $room);
    same($s2['users']['a']['points'], 10000); same($s2['users']['a']['roundsPlayed'], 0);
    same($room['result']['pointsAward']['eligible'], false); same($room['result']['pointsAward']['amount'], 0);
    unset($room);
});

test('Points mode still pays each round', function() {
    $s = modes_store(['a', 'b']);
    $r = rummy_create('a', 'Player a'); rummy_join($r, 'b', 'Player b', ''); rummy_start($r, 'a', array_keys($s['users']));
    $s['rooms'][$r['code']] = $r; $room = &$s['rooms'][$r['code']];
    same($room['game'], null); rummy_drop($room, 'b'); rummy_settle($s, $room);
    same($s['users']['a']['points'], 10020); same($s['users']['b']['points'], 9980); check(isset($s['pointEvents']['round:' . $room['roundId'] . ':a']));
    same($room['result']['pointsAward']['amount'], 20); check(!isset($room['result']['pointsAward']['deferred']));
    rummy_start($room, 'a', array_keys($s['users'])); same($room['game'], null); same($room['status'], 'playing');
    rejects(function() use (&$room) { rummy_new_game($room, 'a'); }, 'Finish the current game');
    unset($room);
});

test('Start a new game resets totals and eliminations and keeps the mode', function() {
    $r = mode_table('pool', 201, 3);
    rejects(function() use (&$r) { rummy_new_game($r, 'p0'); }, 'Finish the current game');
    set_total($r, 'p1', 200); set_total($r, 'p2', 200);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    same($r['game']['over'], true);
    rejects(function() use (&$r) { rummy_new_game($r, 'p1'); }, 'Only the host');
    $round = $r['round'];
    rummy_new_game($r, 'p0');
    same([$r['status'], $r['mode'], $r['target'], $r['game'], $r['result'], $r['round']], ['lobby', 'pool', 201, null, null, $round]);
    foreach ($r['players'] as $p) same([$p['total'], $p['eliminated'], $p['sitOut'], $p['spectator'], $p['dropped'], $p['hand']], [0, 0, false, false, false, []]);
    rummy_set_mode($r, 'p0', 'deals', 6); same([$r['mode'], $r['target']], ['deals', 6]);
    rummy_start($r, 'p0'); same($r['game']['deal'], 1); same(count(seat($r, 'p2')['hand']), 13);
});

test('Arrange groups only your own hand and never changes the room', function() {
    $s = modes_store(['a', 'b']);
    $_GET = [];
    $code = rummy_handle($s, modes_config(), 'create', 'POST', [])['code'];
    rummy_join($s['rooms'][$code], 'b', 'Player b', '');
    rummy_start($s['rooms'][$code], 'a', array_keys($s['users']));
    $s['rooms'][$code]['players'][0]['hand'] = valid_hand(); $s['rooms'][$code]['wildRank'] = 13;
    $before = $s['rooms'][$code];
    $result = rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'arrange']);
    same($s['rooms'][$code], $before);
    same([$result['valid'], $result['counts']], [true, ['pure' => 3, 'sequence' => 0, 'set' => 1, 'loose' => 0]]);
    $ids = array_merge(array_merge(...array_column($result['groups'], 'ids')), $result['loose']);
    sort($ids); $own = array_column(valid_hand(), 'id'); sort($own); same($ids, $own);
    foreach ($result['groups'] as $group) {
        $groupCards = array_values(array_filter(valid_hand(), fn($c) => in_array($c['id'], $group['ids'], true)));
        same(rummy_meld($groupCards, $before['wildRank']), $group['type']);
    }
    // A dealt hand: every returned card is one of yours, exactly once.
    $s['rooms'][$code]['players'][0]['hand'] = $before['players'][1]['hand'];
    $s['rooms'][$code]['players'][1]['hand'] = valid_hand();
    $mine = array_column($s['rooms'][$code]['players'][0]['hand'], 'id');
    $result = rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'arrange']);
    $ids = array_merge(array_merge([], ...array_column($result['groups'], 'ids')), $result['loose']);
    sort($ids); sort($mine); same($ids, $mine);
    same(array_keys($result), ['groups', 'loose', 'valid', 'deadwood', 'counts']);
    same($result['counts']['loose'], count($result['loose']));
    $s['rooms'][$code]['players'][0]['hand'] = [];
    rejects(function() use (&$s, $code) { rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'arrange']); }, 'no cards');
});

echo "\n$passed game mode tests passed\n";
