<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const CONFIG = ['app_origin' => '', 'secure_cookies' => false, 'create_room_key' => '', 'max_rooms' => 100];
function game_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a', 'b', 'c'] as $id) {
        rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
        $s['sessions']["s-$id"] = ['id' => $id, 'accountId' => $id, 'csrf' => 'csrf', 'expires' => rummy_now() + 600000];
    }
    $_SERVER['HTTP_X_CSRF_TOKEN'] = 'csrf'; $_SERVER['HTTP_ORIGIN'] = 'http://localhost'; $_SERVER['HTTP_HOST'] = 'localhost';
    return $s;
}
/** One request as a player, from a client that knows $games. */
function call(array &$s, string $who, string $route, array $input = [], string $method = 'POST', string $games = 'tictactoe'): array {
    $_COOKIE['mr_session'] = "s-$who"; $_SERVER['HTTP_X_GAMES'] = $games; $_GET = $method === 'GET' ? $input : [];
    return rummy_handle($s, CONFIG, $route, $method, $method === 'GET' ? [] : $input);
}
function act(array &$s, string $who, string $code, string $action, array $more = []): array {
    return call($s, $who, 'action', ['code' => $code, 'version' => $s['rooms'][$code]['version'], 'action' => $action] + $more);
}
function seated_game(array &$s): string {
    $code = call($s, 'a', 'create', ['game' => 'tictactoe'])['code']; call($s, 'b', 'join', ['code' => $code]); act($s, 'a', $code, 'start'); return $code;
}
function play(array &$s, string $code, array $cells): void { foreach ($cells as $cell) act($s, $s['rooms'][$code]['players'][$s['rooms'][$code]['turn']]['id'], $code, 'move', ['cell' => $cell]); }

test('Two friends play Tic Tac Toe to a win: recorded as a win, with no play points moved', function() {
    $s = game_store(); $code = seated_game($s); $events = $s['pointEvents'];
    rejects(function() use (&$s, $code) { act($s, 'b', $code, 'move', ['cell' => 0]); }, 'Wait for your turn');
    play($s, $code, [0, 3, 1]);
    foreach ([[0, 'taken'], [9, 'Choose a square'], ['4', 'Choose a square'], [null, 'Choose a square']] as [$cell, $why]) rejects(function() use (&$s, $code, $cell) { act($s, 'b', $code, 'move', ['cell' => $cell]); }, $why);
    play($s, $code, [4, 2]); $view = call($s, 'b', 'room', ['code' => $code], 'GET');
    same([$view['status'], $view['result']['winner'], $view['result']['line'], $view['turn']], ['finished', 'a', [0, 1, 2], null]);
    same([$s['users']['a']['games'], $s['users']['b']['games']], [['tictactoe' => ['played' => 1, 'won' => 1, 'drawn' => 0]], ['tictactoe' => ['played' => 1, 'won' => 0, 'drawn' => 0]]]);
    same([$s['pointEvents'], $s['users']['a']['points'], $s['users']['a']['wins'], $s['users']['a']['roundsPlayed']], [$events, 10000, 0, 0]);
    rejects(function() use (&$s, $code) { act($s, 'b', $code, 'move', ['cell' => 8]); }, 'No game in progress');
    call($s, 'a', 'room', ['code' => $code], 'GET'); same($s['users']['a']['games']['tictactoe']['played'], 1); // Polls never count a game twice.
});
test('Either player can ask for another game, the other opens it, and a full board is a draw', function() {
    $s = game_store(); $code = seated_game($s); play($s, $code, [0, 3, 1, 4, 2]);
    $view = act($s, 'b', $code, 'start'); same([$view['turn'], $view['round'], $view['play']['marks']], ['b', 2, ['b' => 'X', 'a' => 'O']]);
    play($s, $code, [0, 1, 2, 4, 3, 5, 7, 6, 8]); $room = $s['rooms'][$code];
    same([$room['status'], $room['result']['winner'], $room['result']['reason']], ['finished', null, 'draw']); same(array_column($room['players'], 'total'), [1, 0]);
    same($s['users']['b']['games']['tictactoe'], ['played' => 2, 'won' => 0, 'drawn' => 1]);
});
test('Leaving in the middle gives the game to the other player and frees the seat', function() {
    $s = game_store(); $code = seated_game($s); same(act($s, 'a', $code, 'leave'), ['left' => true]); $room = $s['rooms'][$code];
    same([$room['status'], $room['result']['winner'], $room['host'], count($room['players']), $room['players'][0]['total']], ['finished', 'b', 'b', 1, 0]);
    same([$s['users']['a']['games']['tictactoe']['won'], $s['users']['b']['games']['tictactoe']['won']], [0, 1]);
    rejects(function() use (&$s, $code) { act($s, 'b', $code, 'start'); }, 'Invite a friend');
    call($s, 'c', 'join', ['code' => $code]); same(act($s, 'c', $code, 'start')['status'], 'playing');
    act($s, 'b', $code, 'leave'); act($s, 'c', $code, 'leave'); check(!isset($s['rooms'][$code]));
});
test('A missed turn is played automatically, for the seat that is waited for', function() {
    $s = game_store(); $code = seated_game($s); $s['rooms'][$code]['deadline'] = rummy_now() - 1;
    $view = call($s, 'b', 'tables', ['code' => $code], 'GET'); same($view['active']['turn'], 'b'); same(count(array_filter($view['active']['play']['cells'])), 1);
    same([$view['tables'][0]['kind'], $view['tables'][0]['max'], $view['tables'][0]['yourTurn']], ['tictactoe', 2, true]); check(str_contains($view['active']['activity'][0]['text'], 'automatically'));
});
test('Practice starts in one tap and is not counted', function() {
    $s = game_store(); $view = call($s, 'a', 'create', ['game' => 'tictactoe', 'bot' => 'hard']); $code = $view['code'];
    same([$view['status'], count($view['players']), $view['players'][1]['level'], $view['turn']], ['playing', 2, 'hard', 'a']);
    while ($s['rooms'][$code]['status'] === 'playing') {
        if ($s['rooms'][$code]['turn'] === 0) act($s, 'a', $code, 'move', ['cell' => tictactoe_free($s['rooms'][$code]['play']['cells'])[0]]);
        else { $s['rooms'][$code]['deadline'] = 0; call($s, 'a', 'room', ['code' => $code], 'GET'); }
    }
    check($s['rooms'][$code]['result']['winner'] !== 'a'); check(!isset($s['users']['a']['games']));
    rejects(function() use (&$s) { call($s, 'b', 'create', ['game' => 'tictactoe', 'bot' => 'genius']); }, 'easy, medium or hard'); same(rummy_joined_codes($s, 'b'), []);
});
test('The hard bot never loses, and the medium bot wins or blocks when it can', function() {
    // Every line of play against hard, from both sides.
    $walk = function(array $cells, string $turn, string $bot) use (&$walk): void {
        $you = $bot === 'X' ? 'O' : 'X'; check(tictactoe_line($cells, $you) === null, 'The hard bot lost: ' . implode(',', $cells));
        if (tictactoe_line($cells, $bot) !== null || !tictactoe_free($cells)) return;
        foreach ($turn === $bot ? [tictactoe_choice($cells, $bot, 'hard')] : tictactoe_free($cells) as $cell) { $next = $cells; $next[$cell] = $turn; $walk($next, $turn === 'X' ? 'O' : 'X', $bot); }
    };
    foreach (['X', 'O'] as $bot) $walk(array_fill(0, 9, ''), 'X', $bot);
    same(tictactoe_choice(['X', 'X', '', 'O', 'O', '', '', '', ''], 'O', 'medium'), 5); same(tictactoe_choice(['X', 'X', '', 'O', '', '', '', '', ''], 'O', 'medium'), 2);
});
test('A client from before the game cannot see, open or join its tables', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'tictactoe'])['code'];
    same(call($s, 'a', 'tables', ['code' => $code], 'GET', '')['tables'], []); same(call($s, 'a', 'session', [], 'GET', '')['rooms'], []); same(call($s, 'a', 'session', [], 'GET')['rooms'], [$code]);
    rejects(function() use (&$s, $code) { call($s, 'b', 'join', ['code' => $code], 'POST', ''); }, 'Tic Tac Toe table. Update the app'); same(count($s['rooms'][$code]['players']), 1);
    rummy_befriend($s, 'a', 'b', rummy_now()); rummy_friend_invite($s, 'a', 'user_b', $code); $_SERVER['HTTP_X_GAMES'] = ''; same(rummy_social_summary($s, 'b')['invites'], []);
    $_SERVER['HTTP_X_GAMES'] = 'ludo,tictactoe'; same(rummy_social_summary($s, 'b')['invites'][0]['kind'], 'tictactoe');
    rejects(function() use (&$s) { call($s, 'c', 'create', ['game' => 'chess']); }, 'Choose one of the games');
});
test('Rummy moves are refused at a game table, and game moves at a rummy table', function() {
    $s = game_store(); $code = seated_game($s);
    foreach (['draw', 'discard', 'declare', 'submit', 'drop', 'newGame', 'setMode'] as $action) rejects(function() use (&$s, $code, $action) { act($s, 'a', $code, $action); }, 'Unknown table action');
    rejects(function() use (&$s, $code) { call($s, 'a', 'action', ['code' => $code, 'action' => 'arrange']); }, 'Unknown table action');
    rejects(function() use (&$s, $code) { call($s, 'c', 'join', ['code' => $code]); }, 'started');
    $rummy = call($s, 'c', 'create')['code']; rejects(function() use (&$s, $rummy) { act($s, 'c', $rummy, 'move', ['cell' => 0]); }, 'Unknown table action'); check(!isset($s['rooms'][$rummy]['kind']));
});
test('Alerts, the admin page and deleting an account work at game tables', function() {
    $s = game_store(); $code = seated_game($s); $s['push'][str_repeat('p', 30)] = ['user' => 'b', 'time' => 1]; $before = $s; $s['sessions']['s-b']['expires'] = 0;
    play($s, $code, [0]); $news = rummy_push_news($before, $s, rummy_now()); same([count($news), $news[0]['user'], $news[0]['title']], [1, 'b', 'It’s your turn']);
    same(rummy_admin_table($s, $code)['game'], 'Tic Tac Toe'); act($s, 'a', $code, 'chat', ['text' => 'Good luck']);
    rummy_admin_delete($s, 'b'); same([$s['rooms'][$code]['result']['winner'], isset($s['users']['b'])], ['a', false]); game_settle($s, $s['rooms'][$code]);
});
echo "\n$passed game table tests passed.\n";
