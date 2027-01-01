<?php
declare(strict_types=1);
require __DIR__ . '/games-helpers.php';
/** A table where each id has the given role; $bots are bots. */
function town(array $roles, array $bots = [], string $level = 'medium'): array {
    $r = game_make(rummy_create('a', 'Player a'), 'mafia'); $ids = array_keys($roles);
    foreach (array_slice($ids, 1) as $id) $r['players'][] = ['level' => $level] + rummy_player($id, "Player $id", in_array($id, $bots, true));
    game_start($r, 'a', array_values(array_diff($ids, $bots))); $r['play']['roles'] = $roles; $r['deadline'] = rummy_now() + 40000; return $r;
}
const FIVE = ['a' => 'mafia', 'b' => 'doctor', 'c' => 'detective', 'd' => 'villager', 'e' => 'villager'];
const EIGHT = ['a' => 'mafia', 'b' => 'mafia', 'c' => 'doctor', 'd' => 'detective', 'e' => 'villager', 'f' => 'villager', 'g' => 'villager', 'h' => 'villager'];
function pick(array &$r, string $id, string $target): void { game_move($r, $id, ['pick' => $target]); }
function vote(array &$r, array $votes): void { foreach ($votes as $id => $target) game_move($r, $id, ['vote' => $target]); }
function talked(array &$r): void { same($r['phase'], 'day'); game_tick($r, $r['deadline']); same($r['phase'], 'vote'); }
function seen(array $r, string $id): array { return array_filter(array_column(mafia_public($r, rummy_find($r, $id))['town'], 'role', 'id')); }

test('Roles are dealt by the size of the table, and the first night starts', function() {
    foreach ([5 => 1, 7 => 1, 8 => 2, 11 => 2, 12 => 3] as $n => $mafia) {
        $r = game_make(rummy_create('a', 'Player a'), 'mafia'); for ($i = 1; $i < $n; $i++) $r['players'][] = rummy_player("p$i", "Player $i", false); game_start($r, 'a', []);
        $count = array_count_values($r['play']['roles']); same([$count['mafia'], $count['doctor'], $count['detective'], $count['villager']], [$mafia, 1, 1, $n - $mafia - 2]); same([$r['phase'], $r['play']['day'], array_keys($r['play']['roles'])], ['night', 1, array_column($r['players'], 'id')]);
    }
    $first = []; for ($i = 0; $i < 200; $i++) { $r['status'] = 'finished'; game_start($r, 'a', []); $first[$r['play']['roles']['a']] = true; } same(count($first), 4);
});
test('Nobody is told a role that is not theirs, except the Mafia their partners', function() {
    $r = town(EIGHT); same(seen($r, 'a'), ['a' => 'mafia', 'b' => 'mafia']); foreach (['c', 'd', 'e'] as $id) same(seen($r, $id), [$id => EIGHT[$id]]);
    pick($r, 'a', 'e'); same((array)mafia_public($r, 1)['picks'], ['a' => 'e']); foreach ([2, 3, 4] as $i) same((array)mafia_public($r, $i)['picks'], []); pick($r, 'd', 'a'); same((array)mafia_public($r, 3)['checks'], ['a' => true]); same((array)mafia_public($r, 0)['checks'], []);
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'mafia', 'bot' => 'hard', 'bots' => 7])['code']; $view = call($s, 'a', 'room', ['code' => $code], 'GET'); $roles = $s['rooms'][$code]['play']['roles'];
    same(count(array_filter(array_column($view['play']['town'], 'role'))), $roles['a'] === 'mafia' ? 2 : 1); check(!isset($view['play']['roles']) && !str_contains(json_encode($view['activity']), 'Role:'));
});
test('The Mafia kill and the doctor saves, but not the same player two nights running', function() {
    $r = town(FIVE); pick($r, 'a', 'd'); pick($r, 'b', 'd'); same($r['phase'], 'night'); pick($r, 'c', 'a'); same([$r['phase'], $r['play']['dead'], $r['play']['news'][0]['what']], ['day', [], 'quiet']);
    talked($r); vote($r, array_fill_keys(['a', 'b', 'c', 'd', 'e'], 'none')); same([$r['phase'], $r['play']['day'], end($r['play']['news'])['what']], ['night', 2, 'nobody']);
    rejects(function() use (&$r) { pick($r, 'b', 'd'); }, 'cannot choose'); pick($r, 'b', 'b'); pick($r, 'a', 'd'); pick($r, 'c', 'e'); same($r['play']['dead'], ['d' => 'killed']); same(seen($r, 'e'), ['d' => 'villager', 'e' => 'villager']);
    rejects(function() use (&$r) { game_move($r, 'd', ['ready' => true]); }, 'You are out'); rejects(function() use (&$r) { pick($r, 'a', 'e'); }, 'The night is over');
});
test('The detective gets one answer a night, and never about the same player twice', function() {
    $r = town(FIVE); pick($r, 'c', 'b'); same((array)mafia_public($r, 2)['checks'], ['b' => false]); rejects(function() use (&$r) { pick($r, 'c', 'a'); }, 'cannot choose'); foreach (['d', 'e'] as $id) rejects(function() use (&$r, $id) { pick($r, $id, 'a'); }, 'cannot choose');
    rejects(function() use (&$r) { pick($r, 'a', 'a'); }, 'cannot choose'); pick($r, 'a', 'd'); pick($r, 'a', 'e'); pick($r, 'b', 'b'); same($r['play']['dead'], ['e' => 'killed']); game_tick($r, $r['deadline']); game_tick($r, $r['deadline']); same([$r['phase'], mafia_targets($r, 'c')], ['night', ['a', 'd']]);
});
test('Two Mafia must agree, or the morning decides between their choices', function() {
    $r = town(EIGHT); pick($r, 'a', 'e'); pick($r, 'b', 'f'); pick($r, 'c', 'c'); pick($r, 'd', 'e'); same($r['phase'], 'night'); $copy = $r; pick($r, 'b', 'e'); same([$r['phase'], $r['play']['dead']], ['day', ['e' => 'killed']]);
    game_tick($copy, $copy['deadline']); check(in_array(array_keys($copy['play']['dead']), [['e'], ['f']], true)); rejects(function() { $r = town(EIGHT); pick($r, 'a', 'b'); }, 'cannot choose');
});
test('More than half ready starts the vote, and the most votes send a player out with their role', function() {
    $r = town(EIGHT); game_tick($r, $r['deadline']); same([$r['phase'], $r['play']['dead']], ['day', []]); foreach (['a', 'b', 'c', 'd'] as $id) game_move($r, $id, ['ready' => true]); same([$r['phase'], mafia_public($r, 0)['need']], ['day', 5]); game_move($r, 'e', ['ready' => true]); same($r['phase'], 'vote');
    rejects(function() use (&$r) { game_move($r, 'a', ['vote' => 'a']); }, 'cannot choose'); vote($r, ['a' => 'e', 'b' => 'e', 'c' => 'a', 'd' => 'a', 'e' => 'a', 'f' => 'none', 'g' => 'e']); same((array)mafia_public($r, 7)['votes'], ['a' => 'e', 'b' => 'e', 'c' => 'a', 'd' => 'a', 'e' => 'a', 'f' => 'none', 'g' => 'e']); game_move($r, 'h', ['ready' => true]); same($r['play']['ready'], []); vote($r, ['g' => 'none', 'h' => 'a']);
    same([$r['phase'], $r['play']['dead'], end($r['play']['news'])['role']], ['night', ['a' => 'voted'], 'mafia']); game_tick($r, $r['deadline']); talked($r); vote($r, ['b' => 'c', 'c' => 'b']); game_tick($r, $r['deadline']); same([count($r['play']['dead']), $r['phase']], [1, 'night']);
});
test('The town wins without Mafia, the Mafia at half, and the dead win with their side', function() {
    $r = town(FIVE); pick($r, 'a', 'd'); pick($r, 'b', 'b'); pick($r, 'c', 'a'); talked($r); vote($r, ['a' => 'b', 'b' => 'a', 'c' => 'a', 'e' => 'a']);
    same([$r['status'], $r['result']['winner'], $r['result']['reason'], $r['result']['winners']], ['finished', null, 'town', ['b', 'c', 'd', 'e']]); same(array_column($r['players'], 'total'), [0, 1, 1, 1, 1]); same(count(seen($r, 'e')), 5);
    $s = game_store(); game_settle($s, $r); same([$s['users']['d']['games']['mafia'], $s['users']['a']['games']['mafia'], $s['users']['d']['points']], [['played' => 1, 'won' => 1, 'drawn' => 0], ['played' => 1, 'won' => 0, 'drawn' => 0], 10000]);
    $r = town(FIVE); foreach (['d', 'e'] as $id) $r['play']['dead'][$id] = 'killed'; pick($r, 'a', 'c'); pick($r, 'b', 'b'); pick($r, 'c', 'b'); same([$r['result']['reason'], $r['result']['winners']], ['mafia', ['a']]);
});
test('Nobody writes at night, and the dead not at all until the end', function() {
    $s = game_store(); $code = call($s, 'a', 'create', ['game' => 'mafia', 'bot' => 'easy', 'bots' => 7])['code']; $room = &$s['rooms'][$code]; $say = function(string $who = 'a') use (&$s, $code) { return call($s, $who, 'action', ['code' => $code, 'action' => 'chat', 'text' => 'Hello']); };
    rejects($say, 'The town sleeps'); $room['phase'] = 'day'; $room['deadline'] = rummy_now() + 9000; same(count($say()['messages']), 1); $room['play']['dead']['a'] = 'killed'; rejects($say, 'You are out'); $room['status'] = 'finished'; $room['pointsSettled'] = true; same(count($say()['messages']), 2);
});
test('Leaving shows the role, clears votes for it, and can end the game', function() {
    $r = town(EIGHT); game_tick($r, $r['deadline']); talked($r); vote($r, ['a' => 'e', 'b' => 'e', 'c' => 'e', 'e' => 'a']); game_leave($r, 'e'); same([$r['play']['dead'], $r['play']['votes'], count(mafia_public($r, 0)['town'])], [['e' => 'left'], [], 8]);
    vote($r, ['a' => 'c', 'b' => 'c', 'c' => 'a', 'd' => 'a', 'f' => 'a', 'g' => 'a']); same($r['phase'], 'vote'); game_leave($r, 'h'); same([$r['phase'], $r['play']['dead']['a']], ['night', 'voted']); game_leave($r, 'b'); same([$r['status'], $r['result']['reason'], $r['result']['winners']], ['finished', 'town', ['c', 'd', 'f', 'g']]);
    $r = town(FIVE, ['b', 'c', 'd', 'e']); game_leave($r, 'a'); same($r['result']['winners'], ['b', 'c', 'd', 'e']);
});
test('With only bots to wait for, nights are short and the game always ends', function() {
    $r = town(['a' => 'villager', 'b' => 'mafia', 'c' => 'doctor', 'd' => 'detective', 'e' => 'villager'], ['b', 'c', 'd', 'e']); mafia_phase($r, 'night'); check($r['deadline'] - rummy_now() <= MAFIA_QUIET_MS); $r['play']['dead']['a'] = 'killed'; mafia_phase($r, 'day'); check($r['deadline'] - rummy_now() <= MAFIA_BOTS_MS);
    foreach ([4, 7, 11] as $bots) for ($n = 0; $n < 150; $n++) { $ids = ['a']; for ($i = 0; $i < $bots; $i++) $ids[] = "b$i"; $r = game_make(rummy_create('a', 'Player a'), 'mafia'); foreach (array_slice($ids, 1) as $id) $r['players'][] = ['level' => ['easy', 'medium', 'hard'][$n % 3]] + rummy_player($id, $id, true); game_start($r, 'a', ['a']);
        for ($t = 0; $r['status'] === 'playing'; $t++) { check($t < 300); game_tick($r, $r['deadline']); } check(in_array($r['result']['reason'], ['town', 'mafia'], true)); }
});
test('A bot votes only on what its role knows', function() {
    $r = town(EIGHT, array_slice(array_keys(EIGHT), 1), 'hard'); $r['phase'] = 'vote'; $r['play']['checks'] = ['a' => true]; for ($i = 0; $i < 50; $i++) { same(mafia_bot_vote($r, 'd'), 'a'); check(mafia_bot_vote($r, 'b') !== 'a'); }
    // A villager's choice is the same whoever the Mafia is.
    $votes = fn($r) => count(array_filter(range(1, 4000), fn() => mafia_bot_vote($r, 'e') === 'b')); $before = $votes($r); $r['play']['roles']['b'] = 'villager'; check(abs($before - $votes($r)) < 150);
});
echo "\n$passed Mafia tests passed.\n";
