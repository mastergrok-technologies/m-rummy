<?php
declare(strict_types=1);
// Shared fixtures for test/modes.php and test/modes-play.php (pool and deals games, leaderboard).

/** A seated table in the given mode; dealt unless $deal is false. */
function mode_table(string $mode, int $target, int $count = 2, bool $deal = true, array $accounts = []): array {
    $r = rummy_create('p0', 'Host', '', $mode, $target);
    for ($i = 1; $i < $count; $i++) rummy_join($r, "p$i", "Friend $i", '');
    if ($deal) rummy_start($r, 'p0', $accounts);
    return $r;
}
function seat(array $r, string $id): array { return $r['players'][rummy_find($r, $id)]; }
function set_total(array &$r, string $id, int $total): void { $r['players'][rummy_find($r, $id)]['total'] = $total; }
function modes_store(array $ids = ['a', 'b', 'c']): array {
    $store = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach ($ids as $id) rummy_register($store, $id, "user_$id", "Player $id", 'test-password-long');
    $store['sessions']['test-token'] = ['id' => $ids[0], 'csrf' => 'test-csrf', 'expires' => rummy_now() + 60000, 'accountId' => $ids[0]];
    $_COOKIE['mr_session'] = 'test-token'; $_SERVER['HTTP_X_CSRF_TOKEN'] = 'test-csrf'; $_SERVER['HTTP_ORIGIN'] = '';
    return $store;
}
function modes_config(): array { return ['create_room_key' => '', 'max_tables' => 3, 'max_rooms' => 100, 'app_origin' => '', 'win_points_per_opponent' => 100, 'point_value' => 1]; }
/** A pool/deals room in the store, hosted by a and joined by the others, dealt with all accounts eligible. */
function store_game(array &$s, string $mode, int $target, array $players = ['a', 'b']): string {
    $r = rummy_create($players[0], 'Player ' . $players[0], '', $mode, $target);
    foreach (array_slice($players, 1) as $id) rummy_join($r, $id, "Player $id", '');
    rummy_start($r, $players[0], array_keys($s['users']), 1);
    $s['rooms'][$r['code']] = $r; return $r['code'];
}

function leaderboard_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    $now = rummy_now();
    $add = function(string $id, string $name, ?int $avatar = null) use (&$s, $now) {
        $s['users'][$id] = ['id' => $id, 'username' => "secret_$id", 'name' => $name, 'passwordHash' => 'secret-hash', 'points' => 10000, 'wins' => 0, 'roundsPlayed' => 0, 'createdAt' => $now] + ($avatar ? ['avatar' => $avatar] : []);
        $s['pointEvents']["signup:$id"] = ['id' => "signup:$id", 'userId' => $id, 'type' => 'signup', 'amount' => 10000, 'balance' => 10000, 'time' => $now];
    };
    $win = function(string $id, int $amount, int $age = 0) use (&$s, $now) {
        $key = 'round:' . count($s['pointEvents']) . ":$id";
        $s['pointEvents'][$key] = ['id' => $key, 'userId' => $id, 'type' => 'win', 'amount' => $amount, 'balance' => 0, 'time' => $now - $age];
    };
    for ($i = 0; $i < 24; $i++) { $id = sprintf('u%02d', $i); $add($id, "Player $i", 1 + $i % 5); $win($id, 100 * ($i + 1)); }
    $add('me', 'Me'); $win('me', 50);
    $add('idle', 'Idle');
    $win('u00', 5000, 8 * 86400000);        // Older than a week.
    $add('tie', 'Tie'); $win('tie', 1200); $win('tie', 1200);   // 2400 from two wins beats u23's 2400 from one.
    $s['pointEvents']['loss:x'] = ['id' => 'loss:x', 'userId' => 'u01', 'type' => 'loss', 'amount' => 0, 'balance' => 0, 'time' => $now];
    $s['pointEvents']['gone'] = ['id' => 'gone', 'userId' => 'deleted', 'type' => 'win', 'amount' => 99999, 'balance' => 0, 'time' => $now];
    return $s;
}

