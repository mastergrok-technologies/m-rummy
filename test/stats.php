<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';

function stats_store(array $ids = ['a', 'b']): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach ($ids as $id) rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long');
    return $s;
}
/** A dealt two-player points table between a and b. */
function stats_table(array $s): array {
    $r = rummy_create('a', 'Player a'); rummy_join($r, 'b', 'Player b', ''); rummy_start($r, 'a', array_keys($s['users'])); return $r;
}
function badge_keys(array $s, string $id): array { $k = array_keys($s['users'][$id]['badges'] ?? []); sort($k); return $k; }

test('Stats start from existing wins and rounds, and count every finished round', function() {
    $s = stats_store(); $s['users']['a']['wins'] = 4; $s['users']['a']['roundsPlayed'] = 9;
    unset($s['users']['a']['stats']); $s = rummy_migrate($s);   // a player from before stats
    $r = stats_table($s); rummy_drop($r, 'b'); rummy_settle($s, $r);
    $a = rummy_stats_view($s['users']['a']); $b = rummy_stats_view($s['users']['b']);
    same([$a['played'], $a['won'], $a['streak'], $a['bestStreak'], $a['winRate']], [10, 5, 1, 1, 50]);
    same([$b['played'], $b['won'], $b['dropped'], $b['streak'], $b['lowestPenalty']], [1, 0, 1, 0, null], 'A drop is not a losing hand.');
    same([$a['modes']['points'], $a['biggestWin']], [['played' => 1, 'won' => 1], 20]);
    $before = $s; rummy_settle($s, $r); same($s['users'], $before['users'], 'Settling again changes nothing.');
});

test('Streaks reset on a loss; the lowest losing penalty and declarations are kept', function() {
    $s = stats_store();
    $r = stats_table($s);
    for ($i = 0; $i < 3; $i++) { rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r); rummy_start($r, 'a', array_keys($s['users'])); }
    same([rummy_stats_view($s['users']['a'])['streak'], rummy_stats_view($s['users']['a'])['bestStreak']], [3, 3]);
    $penalty = rummy_analyze($r['players'][0]['hand'], $r['wildRank'])['penalty'];
    rummy_finish($r, 1); rummy_settle($s, $r);
    $a = rummy_stats_view($s['users']['a']);
    same([$a['streak'], $a['bestStreak'], $a['lowestPenalty']], [0, 3, $penalty]);
    same(rummy_stats_view($s['users']['b'])['declared'], 1);
});

test('First win, Lightning and Bot breaker come from the round itself', function() {
    $s = stats_store(['a']);
    $r = rummy_create('a', 'Player a'); rummy_bot($r, 'a', 'hard'); rummy_start($r, 'a', ['a']);
    $r['players'][0]['turns'] = 2; rummy_finish($r, 0); rummy_settle($s, $r);
    same(badge_keys($s, 'a'), ['bot_breaker', 'first_win', 'lightning']);
    $first = $s['users']['a']['badges']['first_win'];
    rummy_start($r, 'a', ['a']); $r['players'][0]['turns'] = 3; rummy_finish($r, 0); rummy_settle($s, $r);
    same($s['users']['a']['badges']['first_win'], $first, 'A badge keeps the time it was first earned.');
    $s2 = stats_store(['a']);
    $r2 = rummy_create('a', 'Player a'); rummy_bot($r2, 'a', 'medium'); rummy_start($r2, 'a', ['a']);
    $r2['players'][0]['turns'] = 5; rummy_finish($r2, 0, [], 'last-player'); rummy_settle($s2, $r2);
    same(badge_keys($s2, 'a'), ['first_win'], 'A medium bot and a slow last-player win earn neither.');
});

test('On a roll, Seasoned, Big pot and All-rounder follow the stats', function() {
    $s = stats_store(['a']);
    $s['users']['a']['stats'] = rummy_stats_of($s['users']['a']);
    $s['users']['a']['stats']['bestStreak'] = 5; $s['users']['a']['stats']['won'] = 25; $s['users']['a']['stats']['biggestWin'] = 150;
    foreach (['points', 'pool', 'deals'] as $m) $s['users']['a']['stats']['modes'][$m]['won'] = 1;
    rummy_check_badges($s, 'a');
    same(badge_keys($s, 'a'), ['all_rounder', 'big_pot', 'first_win', 'streak_5', 'wins_25']);
});

test('Champion comes with a won pool game, Regular with a 7-day bonus, Friendly with a friend', function() {
    $s = stats_store(['a', 'b']);
    $r = rummy_create('a', 'Player a', '', 'pool', 101); rummy_join($r, 'b', 'Player b', '');
    rummy_start($r, 'a', ['a', 'b']); $r['players'][1]['total'] = 100; rummy_drop($r, 'b'); rummy_settle($s, $r);
    same([rummy_stats_view($s['users']['a'])['gamesWon'], rummy_stats_view($s['users']['b'])['gamesWon']], [1, 0]);
    check(isset($s['users']['a']['badges']['champion']));
    same(rummy_stats_view($s['users']['a'])['biggestWin'], 120);
    for ($d = 0; $d < 7; $d++) rummy_claim_bonus($s, 'b', 1798000200000 + $d * 86400000);
    check(isset($s['users']['b']['badges']['regular']));
    rummy_friend_request($s, 'a', 'user_b'); rummy_friend_answer($s, 'b', 'user_a', true);
    check(isset($s['users']['a']['badges']['friendly']) && isset($s['users']['b']['badges']['friendly']));
});

test('The profile carries the stats page and never the raw fields', function() {
    $s = stats_store(); $r = stats_table($s); rummy_drop($r, 'b'); rummy_settle($s, $r);
    $p = rummy_profile($s, 'a');
    same(count($p['stats']['badges']), count(RUMMY_BADGES));
    same(array_column(array_filter($p['stats']['badges'], fn($b) => $b['earnedAt'] !== null), 'key'), ['first_win']);
    same($p['stats']['won'], 1);
    check(!array_key_exists('badges', $p), 'Badges only appear inside stats.');
});

echo "$passed stats tests passed\n";
