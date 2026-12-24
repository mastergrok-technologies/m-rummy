<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';

/**
 * A dealt table: human p0 and one bot at the given level, the bot to play now.
 * Wild rank 2 (no twos below), the bot's 13 cards, the open card on top and the
 * next closed-deck card are all fixed, so every decision is deterministic.
 */
function bot_table(string $level, string $hand, string $top, string $next, int $turns = 1): array {
    $r = rummy_create('p0', 'Host'); rummy_bot($r, 'p0', $level); rummy_start($r, 'p0');
    $cards = cards("$hand $top $next");
    $r['wildRank'] = 2; $r['indicator'] = ['id' => 'ind', 'suit' => 'S', 'rank' => 2];
    $r['players'][1]['hand'] = array_slice($cards, 0, 13);
    $r['discard'] = [$cards[13]]; $r['stock'] = [['id' => 'filler', 'suit' => 'S', 'rank' => 3], $cards[14]];
    $r['players'][0]['hand'] = cards('C1 C3 C4 C5 C6 C7 C9 C10 C11 C13 S8 D8 H1');
    foreach ($r['players'][0]['hand'] as &$c) $c['id'] = 'human-' . $c['id']; unset($c);
    $r['players'][1]['turns'] = $turns; $r['turn'] = 1; $r['phase'] = 'draw'; $r['deadline'] = 0; $r['drawnOpen'] = null;
    return $r;
}
function bot_hand(array $r): array { return array_column($r['players'][1]['hand'], 'id'); }
function last_discard(array $r): string { return $r['discard'][count($r['discard']) - 1]['id']; }

const LOOSE_HAND = 'H4 H5 S7 S9 D11 C13 D6 C8 S12 H10 D3 C5 H13';

test('Bot levels are validated, stored on the seat and public at the table', function() {
    $r = rummy_create('p0', 'Host');
    rummy_bot($r, 'p0'); rummy_bot($r, 'p0', 'hard'); rummy_bot($r, 'p0', 'easy');
    same(array_map(fn($p) => $p['level'] ?? null, $r['players']), [null, 'medium', 'hard', 'easy']);
    rejects(fn() => rummy_bot($r, 'p0', 'expert'), 'easy, medium or hard');
    rejects(fn() => rummy_bot($r, 'p0', ['hard']), 'easy, medium or hard');
    same(array_column(rummy_public($r, 'p0')['players'], 'level', 'name'), ['Bot 1' => 'medium', 'Bot 2' => 'hard', 'Bot 3' => 'easy']);
    same(rummy_bot_level(['id' => 'old-bot']), 'medium', 'Bots added before levels play as medium.');
});

test('Medium and hard pick up an open card that completes a group; easy never does', function() {
    foreach (['medium' => true, 'hard' => true, 'easy' => false] as $level => $takes) {
        $r = bot_table($level, LOOSE_HAND, 'H6', 'S4');
        check(rummy_tick($r));
        same(in_array('0-H-6', bot_hand($r), true), $takes, "$level open pick");
        same(in_array('0-S-4', bot_hand($r), true) || last_discard($r) === '0-S-4', !$takes, "$level closed draw");
        same($r['pickups'], $takes ? [['id' => $r['players'][1]['id'], 'card' => ['id' => '0-H-6', 'suit' => 'H', 'rank' => 6]]] : []);
        same(count($r['players'][1]['hand']), 13); same($r['turn'], 0);
    }
});

test('No bot picks up a useless open card or an open joker', function() {
    foreach (['D1', 'C2'] as $top) {   // D1 fits nothing; C2 is a wild-rank card.
        $r = bot_table('hard', LOOSE_HAND, $top, 'S4');
        rummy_tick($r);
        check(!in_array("0-{$top[0]}-" . substr($top, 1), bot_hand($r), true), "$top was not picked");
        same($r['pickups'], []);
    }
});

test('Easy breaks a set for its biggest card; medium discards its biggest ungrouped card', function() {
    $hand = 'H3 H4 H5 D12 S12 C12 S4 D6 C8 H9 S7 D3 C5';
    $easy = bot_table('easy', $hand, 'D1', 'C10'); rummy_tick($easy);
    same(last_discard($easy), '0-D-12');
    $medium = bot_table('medium', $hand, 'D1', 'C10'); rummy_tick($medium);
    same(last_discard($medium), '0-C-10');
});

test('Hard keeps cards close to groups where medium throws the first big card', function() {
    $hand = 'H3 H4 H5 H6 C6 C7 C8 H12 D12 C12 D10 S13 D9';
    $medium = bot_table('medium', $hand, 'C1', 'S4'); rummy_tick($medium);
    same(last_discard($medium), '0-D-10');
    $hard = bot_table('hard', $hand, 'C1', 'S4'); rummy_tick($hard);
    same(last_discard($hard), '0-S-13');
});

test('Hard avoids feeding the next player what they picked up', function() {
    $hand = 'H3 H4 H5 C6 C7 C8 H12 D12 C12 H13 S13 S11 D11';
    $medium = bot_table('medium', $hand, 'D5', 'C13');
    $medium['pickups'] = [['id' => 'p0', 'card' => ['id' => 'x', 'suit' => 'S', 'rank' => 9]]];
    rummy_tick($medium); same(last_discard($medium), '0-S-11');
    $hard = bot_table('hard', $hand, 'D5', 'C13');
    $hard['pickups'] = [['id' => 'p0', 'card' => ['id' => 'x', 'suit' => 'S', 'rank' => 9]]];
    rummy_tick($hard); same(last_discard($hard), '0-D-11');
    // Its own pickups, or a dropped player's, do not count.
    same(rummy_bot_next_pickups(array_replace($hard, ['pickups' => [['id' => $hard['players'][1]['id'], 'card' => ['suit' => 'S', 'rank' => 9]]]]), 1), []);
});

test('Hard drops a hopeless first-turn hand for 20; medium and later turns play on', function() {
    $hopeless = 'S1 H3 D5 C7 S9 H11 D13 C4 S6 H8 D10 C12 H13';
    check(rummy_bot_should_drop(cards($hopeless), 2));
    $hard = bot_table('hard', $hopeless, 'D1', 'S4', 0); rummy_tick($hard);
    same([$hard['status'], $hard['players'][1]['dropped'], $hard['players'][1]['penalty']], ['finished', true, 20]);
    same($hard['result']['winner'], 'p0');
    $medium = bot_table('medium', $hopeless, 'D1', 'S4', 0); rummy_tick($medium);
    same([$medium['status'], $medium['players'][1]['dropped']], ['playing', false]);
    $later = bot_table('hard', $hopeless, 'D1', 'S4', 3); rummy_tick($later);
    same($later['players'][1]['dropped'], false);
    check(!rummy_bot_should_drop(cards('S1 S2 H3 D5 C7 S9 H11 D13 C4 S6 H8 D10 J0'), 2), 'Two jokers keep the hand.');
    check(!rummy_bot_should_drop(cards('H3 H4 H5 D5 C7 S9 H11 D13 C4 S6 H8 D10 C12'), 2), 'A pure sequence keeps the hand.');
});

test('Every level declares a valid hand instead of discarding', function() {
    foreach (RUMMY_BOT_LEVELS as $level) {
        $r = bot_table($level, 'S1 S3 S4 H4 H5 H6 D7 C7 H7 S9 S10 S11 S12', 'D1', 'S5');
        rummy_tick($r);
        rummy_submit($r, 'p0', []); same([$r['status'], $r['result']['winner'], $r['result']['reason']], ['finished', $r['players'][1]['id'], 'declaration'], $level);
    }
});

test('A pickup log starts empty each deal and records only open-pile draws', function() {
    $r = table(2); same($r['pickups'], []);
    rummy_draw($r, 'p0', 'stock'); same($r['pickups'], []);
    rummy_discard($r, 'p0', $r['players'][0]['hand'][0]['id']);
    $top = $r['discard'][count($r['discard']) - 1];
    if (!rummy_wild($top, $r['wildRank'])) { rummy_draw($r, 'p1', 'discard'); same($r['pickups'], [['id' => 'p1', 'card' => $top]]); }
    $r['status'] = 'finished'; rummy_start($r, 'p0'); same($r['pickups'], []);
});

test('A table of bots plays out without errors at every level', function() {
    foreach (RUMMY_BOT_LEVELS as $level) {
        $r = rummy_create('p0', 'Host');
        for ($b = 0; $b < 3; $b++) rummy_bot($r, 'p0', $level);
        rummy_start($r, 'p0'); rummy_drop($r, 'p0');
        for ($turn = 0; $turn < 150 && $r['status'] === 'playing'; $turn++) { $r['deadline'] = 0; check(rummy_tick($r)); }
        foreach ($r['players'] as $p) if (!$p['dropped'] && $r['status'] === 'playing') same(count($p['hand']), 13);
        same(physical_count($r), 106);
    }
});

echo "$passed bot tests passed\n";
