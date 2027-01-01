<?php
declare(strict_types=1);
// Shared by the tests of games besides rummy: four accounts and real requests through rummy_handle().
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const CONFIG = ['app_origin' => '', 'secure_cookies' => false, 'create_room_key' => '', 'max_rooms' => 100];
function game_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a', 'b', 'c', 'd'] as $id) {
        rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
        $s['sessions']["s-$id"] = ['id' => $id, 'accountId' => $id, 'csrf' => 'csrf', 'expires' => rummy_now() + 600000];
    }
    $_SERVER['HTTP_X_CSRF_TOKEN'] = 'csrf'; $_SERVER['HTTP_ORIGIN'] = 'http://localhost'; $_SERVER['HTTP_HOST'] = 'localhost';
    return $s;
}
/** One request as a player, from a client that knows $games. */
function call(array &$s, string $who, string $route, array $input = [], string $method = 'POST', string $games = 'tictactoe,ludo,tambola,teenpatti,mafia,antakshari'): array {
    $_COOKIE['mr_session'] = "s-$who"; $_SERVER['HTTP_X_GAMES'] = $games; $_GET = $method === 'GET' ? $input : [];
    return rummy_handle($s, CONFIG, $route, $method, $method === 'GET' ? [] : $input);
}
function act(array &$s, string $who, string $code, string $action, array $more = []): array {
    return call($s, $who, 'action', ['code' => $code, 'version' => $s['rooms'][$code]['version'], 'action' => $action] + $more);
}
