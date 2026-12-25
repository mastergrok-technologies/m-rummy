<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
require __DIR__ . '/modes-helpers.php';

const LATE_IDS = ['p0', 'p1', 'p2', 'p3', 'p4'];
/** Pool for four friends, started with three. */
function late_table(): array {
    $r = mode_table('pool', 101, 3, false); $r['seats'] = 4;
    rummy_start($r, 'p0', LATE_IDS); return $r;
}
/** Everyone but the winner drops; totals are then set as the test needs them. */
function late_deal_over(array &$r, string $winner, array $totals): void {
    foreach ($r['players'] as &$p) if (isset($totals[$p['id']])) $p['total'] = $totals[$p['id']] - ($p['id'] === $winner || $p['dropped'] ? 0 : 20);
    unset($p); $r['phase'] = 'draw';
    foreach (array_keys($totals) as $id) if ($id !== $winner && $r['status'] === 'playing' && !seat($r, $id)['dropped']) rummy_drop($r, $id);
}
test('A Pool host can start before everyone is there; Points and Deals tables still wait', function() {
    $r = late_table(); same([$r['status'], count($r['players'])], ['playing', 3]);
    foreach ([['points', 0], ['deals', 2]] as [$mode, $target]) {
        $r = mode_table($mode, $target, 3, false); $r['seats'] = 4;
        rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'when everyone has joined');
    }
    $r = mode_table('pool', 101, 1, false); $r['seats'] = 4; rejects(function() use (&$r) { rummy_start($r, 'p0'); }, 'Invite a friend');
});
test('A late friend waits out the deal, then plays with the highest total', function() {
    $r = late_table(); $turn = $r['turn']; rummy_join($r, 'p3', 'Late', '');
    same([$r['turn'], seat($r, 'p3')['hand'], seat($r, 'p3')['dropped'], $r['game']['participants']], [$turn, [], true, ['p0', 'p1', 'p2']]);
    rejects(function() use (&$r) { rummy_join($r, 'p4', 'Fifth', ''); }, 'full');
    late_deal_over($r, 'p2', ['p0' => 30, 'p1' => 40, 'p2' => 22]);
    same($r['status'], 'finished'); same(array_column($r['players'], 'total'), [30, 40, 22, 40]); same(count($r['result']['scores']), 3);
    rummy_start($r, 'p0', LATE_IDS);
    same([count(seat($r, 'p3')['hand']), seat($r, 'p3')['dropped'], seat($r, 'p3')['total'], isset(seat($r, 'p3')['late'])], [13, false, 40, false]);
    same($r['game']['participants'], ['p0', 'p1', 'p2', 'p3']); same(physical_count($r), 106);
});
test('A friend can also join between deals', function() {
    $r = late_table(); late_deal_over($r, 'p2', ['p0' => 30, 'p1' => 40, 'p2' => 22]);
    rummy_join($r, 'p3', 'Late', ''); same(seat($r, 'p3')['total'], 40);
    rummy_start($r, 'p0', LATE_IDS); same(count(seat($r, 'p3')['hand']), 13);
});
test('Players who are out do not count for the total, and a friend not yet dealt in cannot win or keep a game going', function() {
    $r = late_table(); rummy_join($r, 'p3', 'Late', '');
    late_deal_over($r, 'p2', ['p0' => 60, 'p1' => 110, 'p2' => 22]);
    check(seat($r, 'p1')['eliminated'] > 0); same([seat($r, 'p3')['total'], $r['game']['over']], [60, false]);
    $r = late_table(); rummy_join($r, 'p3', 'Late', '');
    late_deal_over($r, 'p2', ['p0' => 105, 'p1' => 110, 'p2' => 22]);
    same([$r['game']['over'], $r['game']['winner']], [true, 'p2']); same(count($r['game']['standings']), 3);
    rummy_new_game($r, 'p0'); rummy_start($r, 'p0', LATE_IDS); same([seat($r, 'p3')['total'], count(seat($r, 'p3')['hand'])], [0, 13]);
});
test('Leaving a game and coming back does not lower a score', function() {
    $r = late_table(); rummy_leave($r, 'p1');
    rejects(function() use (&$r) { rummy_join($r, 'p1', 'Friend 1', ''); }, 'You left this game');
    rummy_join($r, 'p3', 'Late', ''); rummy_leave($r, 'p3'); rummy_join($r, 'p3', 'Late', ''); same(count($r['players']), 3);
});
test('A late friend who loses pays play points once dealt in, and nothing before', function() {
    $s = modes_store(['a', 'b', 'c']); $r = rummy_create('a', 'Player a', '', 'pool', 101); $r['seats'] = 3;
    rummy_join($r, 'b', 'Player b', ''); rummy_start($r, 'a', ['a', 'b', 'c'], 1); rummy_join($r, 'c', 'Player c', '');
    $never = $r; rummy_leave($never, 'b'); rummy_settle($s, $never);
    same([$never['game']['winner'], isset($never['game']['award']['deltas']['c'])], ['a', false]);
    rummy_drop($r, 'b'); set_total($r, 'b', 40); rummy_start($r, 'a', ['a', 'b', 'c'], 1); same(seat($r, 'c')['total'], 40);
    rummy_leave($r, 'b'); rummy_leave($r, 'c'); rummy_settle($s, $r); same($r['game']['winner'], 'a'); check($r['game']['award']['deltas']['c'] < 0);
});
echo "\n$passed late-join tests passed.\n";
