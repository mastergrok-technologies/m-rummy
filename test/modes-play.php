<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
require __DIR__ . '/modes-helpers.php';

test('Leaderboard ranks earned win points, week window, own rank outside the top 20', function() {
    $s = leaderboard_store();
    $week = rummy_leaderboard($s, 'me', 'week');
    same($week['period'], 'week'); same(count($week['entries']), 20); same($week['ranked'], 26);
    same(array_column(array_slice($week['entries'], 0, 3), 'name'), ['Tie', 'Player 23', 'Player 22']);
    same($week['entries'][0], ['rank' => 1, 'name' => 'Tie', 'avatar' => null, 'earned' => 2400, 'wins' => 2, 'you' => false]);
    same($week['entries'][1]['rank'], 2); same($week['entries'][1]['avatar'], 1 + 23 % 5);
    same($week['me'], ['rank' => 26, 'name' => 'Me', 'avatar' => null, 'earned' => 50, 'wins' => 1, 'you' => true]);
    check(!in_array(true, array_column($week['entries'], 'you'), true));
    same(array_search('Player 0', array_column($week['entries'], 'name'), true), false);
    $all = rummy_leaderboard($s, 'me', 'all');
    same($all['entries'][0]['name'], 'Player 0'); same($all['entries'][0]['earned'], 5100); same($all['entries'][0]['wins'], 2);
    // Ties share a rank.
    $s['pointEvents']['round:extra:u22'] = ['id' => 'round:extra:u22', 'userId' => 'u22', 'type' => 'win', 'amount' => 100, 'balance' => 0, 'time' => rummy_now()];
    $tied = rummy_leaderboard($s, 'u22', 'week');
    same(array_slice(array_column($tied['entries'], 'rank'), 0, 3), [1, 1, 3]); same($tied['me']['rank'], 1); same($tied['me']['you'], true);
    $top = rummy_leaderboard($s, 'u23', 'week'); same($top['entries'][2]['you'], true);
    $idle = rummy_leaderboard($s, 'idle', 'week'); same($idle['me'], ['rank' => null, 'name' => 'Idle', 'avatar' => null, 'earned' => 0, 'wins' => 0, 'you' => true]);
    $json = json_encode([$week, $all, $tied]);
    foreach (['secret_', 'secret-hash', 'username', 'passwordHash', 'userId', '"u0', 'deleted'] as $private) check(!str_contains($json, $private), "Leaked $private");
    rejects(fn() => rummy_leaderboard($s, 'me', 'month'), 'this week');
    rejects(fn() => rummy_leaderboard($s, 'me', ['week']), 'this week');
    // Signup bonuses never count, so a quiet server has an empty board.
    same(rummy_leaderboard(rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]), 'x', 'all')['entries'], []);
});

test('The friends leaderboard ranks only you and your friends', function() {
    $s = leaderboard_store();
    rummy_friend_request($s, 'me', 'secret_u05'); rummy_friend_answer($s, 'u05', 'secret_me', true);
    rummy_friend_request($s, 'me', 'secret_u06');   // Not accepted yet.
    $board = rummy_leaderboard($s, 'me', 'week', null, true);
    same(array_column($board['entries'], 'name'), ['Player 5', 'Me']); same(array_column($board['entries'], 'rank'), [1, 2]);
    same([$board['ranked'], $board['me']['rank']], [2, 2]);
    same(array_column(rummy_leaderboard($s, 'idle', 'week', null, true)['entries'], 'name'), []);
});

test('Leaderboard route needs an account and accepts GET only', function() {
    $s = modes_store(['a', 'b']);
    $_GET = ['period' => 'all'];
    $board = rummy_handle($s, modes_config(), 'leaderboard', 'GET', []);
    same($board['entries'], []); same($board['me']['name'], 'Player a');
    $s['sessions']['test-token']['accountId'] = null;
    rejects(function() use (&$s) { rummy_handle($s, modes_config(), 'leaderboard', 'GET', []); }, 'Sign in');
    $s['sessions']['test-token']['accountId'] = 'a';
    rejects(function() use (&$s) { rummy_handle($s, modes_config(), 'leaderboard', 'POST', []); }, 'not allowed');
    $_GET = ['period' => 'year'];
    rejects(function() use (&$s) { rummy_handle($s, modes_config(), 'leaderboard', 'GET', []); }, 'this week');
    $_GET = [];
});

test('Table summaries and room views carry the mode', function() {
    $s = modes_store(['a', 'b']);
    $code = store_game($s, 'deals', 3);
    $view = rummy_tables_view($s, 'a', $code);
    same([$view['tables'][0]['mode'], $view['tables'][0]['target'], $view['tables'][0]['gameDeal'], $view['tables'][0]['gameOver']], ['deals', 3, 1, false]);
    same([$view['active']['mode'], $view['active']['target'], $view['active']['game']['deal']], ['deals', 3, 1]);
});

test('Mode cannot change while a game is in progress, even back in the waiting room', function() {
    $r = mode_table('pool', 101, 3);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    $r['status'] = 'lobby';   // As after a forced deploy cancels the next deal.
    rejects(function() use (&$r) { rummy_set_mode($r, 'p0', 'deals', 3); }, 'between games');
    same([$r['mode'], $r['target']], ['pool', 101]);
});

test('The host cannot remove practice bots during a game, only between games', function() {
    $s = modes_store(['a', 'b']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_join($r, 'b', 'Player b', ''); rummy_bot($r, 'a');
    rummy_start($r, 'a', array_keys($s['users']));
    $s['rooms'][$r['code']] = $r; $code = $r['code']; $room = &$s['rooms'][$code];
    $bot = $room['players'][2]['id'];
    rummy_drop($room, 'b'); rummy_drop($room, $bot);   // a wins deal 1; the game goes on.
    rummy_settle($s, $room);
    rejects(function() use (&$s, $code, $bot) { rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'removeBot', 'playerId' => $bot, 'version' => $s['rooms'][$code]['version']]); }, 'between games');
    same(count($room['players']), 3); same($room['game']['over'], false);
    set_total($room, 'b', 100); rummy_start($room, 'a', array_keys($s['users']));
    rummy_drop($room, 'b'); rummy_drop($room, 'a');    // b is out; the bot wins deal 2.
    same($room['game']['over'], false);
    rummy_settle($s, $room);
    // Once the game is over the bot can go.
    set_total($room, 'a', 100); rummy_start($room, 'a', array_keys($s['users'])); rummy_drop($room, 'a');
    same($room['game']['over'], true); rummy_settle($s, $room);
    $view = rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'removeBot', 'playerId' => $bot, 'version' => $room['version']]);
    same(count($view['players']), 2);
    unset($room);
});

test('The last human leaving still settles the game before the room is removed', function() {
    $s = modes_store(['a', 'b']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_join($r, 'b', 'Player b', ''); rummy_bot($r, 'a');
    rummy_start($r, 'a', array_keys($s['users']));
    $s['rooms'][$r['code']] = $r; $code = $r['code']; $room = &$s['rooms'][$code];
    set_total($room, 'b', 100); rummy_drop($room, 'b'); rummy_drop($room, 'a');   // b out; the bot wins deal 1.
    rummy_settle($s, $room); rummy_leave($room, 'b');
    same($room['game']['over'], false);
    $version = $room['version']; unset($room);
    // a leaves: the bot is the last player standing, and no human is left at the table.
    same(rummy_handle($s, modes_config(), 'action', 'POST', ['code' => $code, 'action' => 'leave', 'version' => $version]), ['left' => true]);
    check(!isset($s['rooms'][$code]));
    $games = array_values(array_filter($s['pointEvents'], fn($e) => str_starts_with($e['id'], 'game:')));
    same(array_column($games, 'userId'), ['a', 'b']); same(array_column($games, 'amount'), [-20, -120], 'The bot won, so both pay their totals.'); same(array_column($games, 'type'), ['loss', 'loss']);
    same([$s['users']['a']['roundsPlayed'], $s['users']['b']['roundsPlayed'], $s['users']['a']['points']], [1, 1, 9980]);
});

test('The host leaving between deals hands the host role over and the game goes on', function() {
    $r = mode_table('pool', 101, 3);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2');
    rummy_leave($r, 'p0');
    same([$r['host'], $r['game']['over'], count($r['players'])], ['p1', false, 2]);
    rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'Only the host');
    rummy_start($r, 'p1'); same([$r['game']['deal'], $r['status']], [2, 'playing']);
    same(count(seat($r, 'p1')['hand']) + count(seat($r, 'p2')['hand']), 26);
});

test('A bot declaring on a timeout can end the game, settled by a table poll', function() {
    $s = modes_store(['a', 'b']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_join($r, 'b', 'Player b', ''); rummy_bot($r, 'a');
    rummy_start($r, 'a', array_keys($s['users']));
    $s['rooms'][$r['code']] = $r; $code = $r['code']; $room = &$s['rooms'][$code];
    // A ready bot and two players about to be knocked out by their deadwood.
    $room['wildRank'] = 2;
    $room['players'][2]['hand'] = array_map(fn($c) => ['id' => 'bot-' . $c['id']] + $c, valid_hand());   // ids unlike any stock card
    foreach ([0, 1] as $i) { $room['players'][$i]['hand'] = cards('S13 S10 S7 H13 H10 H7 D13 D10 D7 C13 C10 C7 S4'); $room['players'][$i]['total'] = 30; }
    $room['turn'] = 2; $room['phase'] = 'draw'; $room['deadline'] = 0;
    unset($room);
    $view = rummy_tables_view($s, 'a', $code);
    $room = $s['rooms'][$code];
    same([$room['status'], $room['result']['winner'], $room['result']['reason']], ['finished', $room['players'][2]['id'], 'declaration']);
    same([$room['game']['over'], $room['game']['winner']], [true, $room['players'][2]['id']]);
    same([seat($room, 'a')['total'], seat($room, 'b')['total']], [110, 110]);
    same($view['active']['result']['pointsAward'], ['winner' => $room['players'][2]['id'], 'amount' => 0, 'eligible' => true, 'pointValue' => 1, 'deltas' => ['a' => -110, 'b' => -110], 'game' => true]);
    same([$s['users']['a']['roundsPlayed'], $s['users']['b']['roundsPlayed'], $s['users']['a']['points']], [1, 1, 9890]);
    $events = count($s['pointEvents']); rummy_tables_view($s, 'b', $code); same(count($s['pointEvents']), $events);
});

test('Rejoining after a game ends puts you in the next game and its payout list', function() {
    $s = modes_store(['a', 'b', 'c']);
    $code = store_game($s, 'pool', 101, ['a', 'b']);
    $room = &$s['rooms'][$code];
    set_total($room, 'b', 100); rummy_drop($room, 'b');
    same($room['game']['over'], true); rummy_settle($s, $room);
    rummy_leave($room, 'b'); rummy_join($room, 'c', 'Player c', ''); rummy_join($room, 'b', 'Player b', '');
    rummy_new_game($room, 'a'); rummy_start($room, 'a', array_keys($s['users']));
    same($room['game']['participants'], ['a', 'c', 'b']);
    same(array_map(fn($p) => count($p['hand']), $room['players']), [13, 13, 13]);
    unset($room);
});

echo "\n$passed game mode play tests passed\n";
