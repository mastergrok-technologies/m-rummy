<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/accounts.php';
require __DIR__ . '/helpers.php';
function account_store(int $users = 2): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    for ($i = 0; $i < $users; $i++) rummy_register($s, "p$i", "player_$i", "Player $i", 'test-password-long');
    return $s;
}
test('Signup creates exactly 10000 points, hashed credentials and one welcome ledger event', function() {
    $s = account_store(1); same($s['users']['p0']['points'], 10000); same(count($s['pointEvents']), 1);
    check(password_verify(hash('sha256', 'test-password-long'), $s['users']['p0']['passwordHash']));
    rummy_credit($s, 'p0', 'signup:p0', 10000, 'signup'); same($s['users']['p0']['points'], 10000);
    rejects(function() use (&$s) { rummy_register($s, 'p0', 'another', 'Another', 'test-password-long'); }, 'already');
});
test('Usernames are case-insensitive and invalid registrations never create a user', function() {
    $s = account_store(1);
    rejects(function() use (&$s) { rummy_register($s, 'p1', 'PLAYER_0', 'Friend', 'test-password-long'); }, 'taken');
    rejects(function() use (&$s) { rummy_register($s, 'p1', '../bad', 'Friend', 'test-password-long'); }, '3–24');
    rejects(function() use (&$s) { rummy_register($s, 'p1', 'valid_name', 'Friend', 'short'); }, '10–128');
    same(count($s['users']), 1); same(count($s['pointEvents']), 1);
});
test('Sign-in restores the stable identity, rejects wrong credentials and never grants another bonus', function() {
    $s = account_store(1); same(rummy_verify_login($s, 'PLAYER_0', 'test-password-long'), 'p0');
    rejects(function() use (&$s) { rummy_verify_login($s, 'player_0', 'wrong-password'); }, 'Incorrect');
    rejects(function() use (&$s) { rummy_verify_login($s, 'unknown_user', 'test-password-long'); }, 'Incorrect');
    same($s['users']['p0']['points'], 10000); same(count($s['pointEvents']), 1);
});
test('Losers pay their round penalty to the winner; settlement is idempotent', function() {
    $s = account_store(3); $r = table(3); rummy_start_after_finish($r, $s);
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2'); rummy_settle($s, $r);
    same($s['users']['p0']['points'], 10040); same($s['users']['p1']['points'], 9980); same($s['users']['p2']['points'], 9980);
    same($r['result']['pointsAward']['deltas'], ['p1' => -20, 'p2' => -20, 'p0' => 40]);
    same($s['pointEvents']['round:' . $r['roundId'] . ':p1']['amount'], -20);
    same($s['users']['p0']['wins'], 1); same($s['users']['p1']['wins'], 0);
    same($s['users']['p0']['roundsPlayed'], 1); same($r['result']['pointsAward']['amount'], 40);
    $before = $s; rummy_settle($s, $r); same($s, $before);
    $r['pointsSettled'] = false; rummy_settle($s, $r); same($s, $before);
});
function rummy_start_after_finish(array &$r, array $s, int $points = 1): void {
    $r['status'] = 'finished'; rummy_start($r, 'p0', array_keys($s['users']), $points);
}
test('Bots do not count as earning opponents and bot-only practice leaves profile stats alone', function() {
    $s = account_store(1); $r = rummy_create('p0', 'Player'); rummy_bot($r, 'p0'); rummy_start($r, 'p0', array_keys($s['users']));
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    same($s['users']['p0']['points'], 10000); same($s['users']['p0']['roundsPlayed'], 0); same($s['users']['p0']['wins'], 0);
    same($r['result']['pointsAward']['amount'], 0);
});
test('Mixed tables move points only between registered humans, at the point value snapshotted at deal', function() {
    $s = account_store(2); $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', ''); rummy_bot($r, 'p0');
    rummy_start($r, 'p0', array_keys($s['users']), 3); rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    $owed = 3 * $r['result']['scores'][1]['penalty']; check($owed > 0 && $r['result']['scores'][2]['penalty'] > 0, 'Both losers hold penalty cards.');
    same($s['users']['p0']['points'], 10000 + $owed); same($s['users']['p1']['points'], 10000 - $owed);
    same($r['result']['pointsAward']['pointValue'], 3); same(array_keys($r['result']['pointsAward']['deltas']), ['p1', 'p0']);
    same(seat_penalties($r), array_column($r['result']['scores'], 'penalty'));
});
function seat_penalties(array $r): array { return array_map(fn($p) => $p['penalty'], $r['players']); }
test('A loser never pays more than their balance, and the winner gets only what was paid', function() {
    $s = account_store(2); $s['users']['p1']['points'] = 15;
    $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', ''); rummy_start($r, 'p0', array_keys($s['users']));
    rummy_drop($r, 'p1'); rummy_settle($s, $r);
    same([$s['users']['p0']['points'], $s['users']['p1']['points']], [10015, 0]);
    same($r['result']['pointsAward']['deltas'], ['p1' => -15, 'p0' => 15]);
    rummy_start($r, 'p0', array_keys($s['users'])); rummy_drop($r, 'p1'); rummy_settle($s, $r);
    same([$s['users']['p0']['points'], $s['users']['p1']['points']], [10015, 0]);
    same($s['pointEvents']['round:' . $r['roundId'] . ':p1']['amount'], 0);
    rejects(fn() => rummy_credit($s, 'p1', 'overdraw', -1, 'loss'), 'Invalid points award');
});
test('Points rooms dealt before the point value existed settle at 1 point per penalty point', function() {
    $s = account_store(2); $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', ''); rummy_start($r, 'p0', array_keys($s['users']));
    unset($r['pointValue']); $r['winPointsPerOpponent'] = 100;
    rummy_drop($r, 'p1'); rummy_settle($s, $r);
    same([$s['users']['p0']['points'], $s['users']['p1']['points']], [10020, 9980]);
});
test('Unique round IDs keep rematch rewards distinct, and losing to a bot costs both players', function() {
    $s = account_store(2); $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', ''); rummy_bot($r, 'p0');
    rummy_start($r, 'p0', array_keys($s['users'])); $firstId = $r['roundId']; rummy_finish($r, 0); rummy_settle($s, $r); $paid = $r['result']['scores'][1]['penalty'];
    rummy_start($r, 'p0', array_keys($s['users'])); check($r['roundId'] !== $firstId); rummy_finish($r, 0); rummy_settle($s, $r); $paid += $r['result']['scores'][1]['penalty'];
    same($s['users']['p0']['points'], 10000 + $paid); same($s['users']['p1']['points'], 10000 - $paid); same($s['users']['p0']['wins'], 2);
    rummy_start($r, 'p0', array_keys($s['users'])); rummy_finish($r, 2); rummy_settle($s, $r);
    [$first, $second] = array_column($r['result']['scores'], 'penalty');
    same([$s['users']['p0']['points'], $s['users']['p1']['points']], [10000 + $paid - $first, 10000 - $paid - $second]);
});
test('Profiles expose only their own points history, paginate it, and omit password hashes', function() {
    $s = account_store(2);
    for ($i = 0; $i < 25; $i++) rummy_credit($s, 'p0', "test:$i", 100, 'win');
    $p = rummy_profile($s, 'p0'); same($p['points'], 12500); same($p['historyTotal'], 26); same(count($p['history']), 20);
    same(count(rummy_profile($s, 'p0', 20)['history']), 6); same(rummy_profile($s, 'p1')['historyTotal'], 1);
    check(!isset($p['passwordHash'])); check(!isset($p['history'][0]['userId'])); same(rummy_profile($s, 'unknown'), null);
});
test('Guest-only v1 migration preserves games and sessions, is repeatable, and awards no historical wins', function() {
    $r = table(); $s = ['sessions' => ['secret' => ['id' => 'p0']], 'rooms' => [$r['code'] => $r], 'limits' => []];
    $m = rummy_migrate($s); same($m['sessions'], $s['sessions']); same($m['rooms'], $s['rooms']); same($m['schemaVersion'], 2);
    same(rummy_migrate($m), $m); rummy_register($m, 'p0', 'legacy_player', 'Legacy Player', 'test-password-long');
    rummy_drop($m['rooms'][$r['code']], 'p1'); rummy_settle($m, $m['rooms'][$r['code']]);
    same($m['users']['p0']['points'], 10000); same(count($m['pointEvents']), 1);
    try { rummy_migrate(['schemaVersion' => 999] + $s); throw new RuntimeException('Expected future-schema rejection.'); } catch (LogicException $e) { check(str_contains($e->getMessage(), 'newer')); }
});
test('Avatars persist on accounts, validate IDs and never change balances or credentials', function() {
    $s = account_store(2); $before = $s; same(rummy_profile($s, 'p0')['avatar'], null);
    rummy_set_avatar($s, 'p0', 3); same(rummy_profile($s, 'p0')['avatar'], 3);
    same(rummy_profile($s, 'p1')['avatar'], null);
    $expected = $before; $expected['users']['p0']['avatar'] = 3; same($s, $expected);
    foreach ([null, '3', 0, 6, 1.5, '../photo'] as $bad) rejects(function() use (&$s, $bad) { rummy_set_avatar($s, 'p0', $bad); }, 'available');
    same($s, $expected);
});
test('History filters preserve account isolation, totals and pagination', function() {
    $s = account_store(2);
    for ($i = 0; $i < 25; $i++) rummy_credit($s, 'p0', "filtered:$i", 100, 'win');
    rummy_credit($s, 'p0', 'filtered-loss', 0, 'loss');
    $p = rummy_profile($s, 'p0', 20, 'win'); same($p['historyFilter'], 'win'); same($p['historyTotal'], 25); same(count($p['history']), 5); same($p['historyAllTotal'], 27);
    same(rummy_profile($s, 'p1', 0, 'win')['historyTotal'], 0);
    same(rummy_profile($s, 'p0', 0, 'loss')['historyTotal'], 1);
    rejects(fn() => rummy_profile($s, 'p0', 0, 'invalid'), 'filter');
});
test('Finished rounds retain only own penalty facts in the account ledger', function() {
    $s = account_store(2); $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', '');
    rummy_start($r, 'p0', array_keys($s['users'])); rummy_drop($r, 'p1'); rummy_settle($s, $r);
    $event = rummy_profile($s, 'p1', 0, 'loss')['history'][0];
    same($event['match']['winner'], 'Player'); same($event['match']['penalty'], 20); same($event['match']['reason'], 'last-player');
    check(!str_contains(json_encode($event), 'hand')); check(!isset($event['userId']));
    $before = $s['pointEvents']; rummy_settle($s, $r); same($s['pointEvents'], $before);
    unset($s['rooms'][$r['code']]); same(rummy_profile($s, 'p1', 0, 'loss')['history'][0], $event);
});
test('Account summary matches the profile balance and stats without reading the ledger', function() {
    $s = account_store(2); rummy_set_avatar($s, 'p0', 4);
    $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', '');
    rummy_start($r, 'p0', array_keys($s['users'])); rummy_drop($r, 'p1'); rummy_settle($s, $r);
    $summary = rummy_account_summary($s, 'p0'); $profile = rummy_profile($s, 'p0');
    same(array_keys($summary), ['id', 'name', 'username', 'avatar', 'points', 'wins', 'roundsPlayed', 'games', 'bonus', 'social']);
    foreach (array_keys($summary) as $key) same($summary[$key], $profile[$key]);
    same($summary['points'], 10020); same($summary['wins'], 1); same($summary['avatar'], 4);
    same(rummy_account_summary($s, 'p1')['avatar'], null); same(rummy_account_summary($s, 'p1')['roundsPlayed'], 1);
    same(rummy_account_summary($s, 'unknown'), null);
    // An empty ledger cannot change it: the balance lives on the user record.
    $s['pointEvents'] = []; same(rummy_account_summary($s, 'p0'), $summary);
});
test('Practice rounds settle as ineligible so results can explain why no points were paid', function() {
    $s = account_store(1); $r = rummy_create('p0', 'Player'); rummy_bot($r, 'p0'); rummy_start($r, 'p0', array_keys($s['users']));
    rummy_finish($r, 0, [], 'last-player'); rummy_settle($s, $r);
    same($r['result']['pointsAward']['eligible'], false); same($r['result']['pointsAward']['amount'], 0);
    $s = account_store(2); $r = rummy_create('p0', 'Player'); rummy_join($r, 'p1', 'Friend', ''); rummy_bot($r, 'p0');
    rummy_start($r, 'p0', array_keys($s['users'])); rummy_finish($r, 2); rummy_settle($s, $r);
    same($r['result']['pointsAward']['eligible'], true); same($r['result']['pointsAward']['amount'], 0);
    same($r['result']['pointsAward']['winner'], $r['players'][2]['id']);
    foreach ([0, 1] as $i) same($s['users']["p$i"]['points'], 10000 - $r['result']['scores'][$i]['penalty'], 'Losing to a bot costs the penalty.');
});
test('Losing to a bot alone costs points but leaves the win record alone', function() {
    $s = account_store(1); $r = rummy_create('p0', 'Player'); rummy_bot($r, 'p0'); rummy_start($r, 'p0', array_keys($s['users']), 2);
    rummy_drop($r, 'p0'); rummy_settle($s, $r); rummy_settle($s, $r);
    same([$s['users']['p0']['points'], $s['users']['p0']['roundsPlayed']], [9960, 0]); same($r['result']['pointsAward']['deltas'], ['p0' => -40]);
});
test('Your live hand value is private, matches the scorer and updates after each discard', function() {
    $r = table(3);
    foreach ($r['players'] as $p) same($p['handValue'], rummy_analyze($p['hand'], $r['wildRank'])['penalty']);
    $view = rummy_public($r, 'p1');
    same($view['handValue'], $r['players'][1]['handValue']);
    foreach ($view['players'] as $p) check(!array_key_exists('handValue', $p) && !array_key_exists('hand', $p), 'No seat carries a hand value.');
    rummy_draw($r, 'p0', 'stock');
    same($r['players'][0]['handValue'], rummy_public($r, 'p0')['handValue'], 'A 14-card hand keeps its last 13-card value.');
    $discard = $r['players'][0]['hand'][0]['id']; rummy_discard($r, 'p0', $discard);
    same($r['players'][0]['handValue'], rummy_analyze($r['players'][0]['hand'], $r['wildRank'])['penalty']);
    check($r['players'][0]['handValue'] >= 0 && $r['players'][0]['handValue'] <= 80);
});
test('Finished rounds show every seat its real round penalty, not only drops', function() {
    $r = table(3); rummy_drop($r, 'p2'); rummy_finish($r, 1);
    foreach ($r['result']['scores'] as $i => $score) same($r['players'][$i]['penalty'], $score['penalty']);
    same($r['players'][1]['penalty'], 0); same($r['players'][2]['penalty'], 20);
    same($r['players'][0]['penalty'], rummy_analyze($r['players'][0]['hand'], $r['wildRank'])['penalty']);
});
test('A pool player who leaves mid-game still pays their total to the winner', function() {
    $s = account_store(3);
    $r = rummy_create('p0', 'Player', '', 'pool', 101); rummy_join($r, 'p1', 'Friend', ''); rummy_join($r, 'p2', 'Third', '');
    rummy_start($r, 'p0', array_keys($s['users']));
    rummy_drop($r, 'p1'); rummy_drop($r, 'p2'); rummy_settle($s, $r);   // p0 wins deal 1; p1 and p2 are on 20.
    rummy_leave($r, 'p2');
    same($r['game']['departed'], [['id' => 'p2', 'name' => 'Third', 'total' => 20, 'eliminated' => 0, 'left' => true]]);
    rummy_start($r, 'p0', array_keys($s['users']));
    $r['players'][1]['total'] = 100; rummy_drop($r, 'p1'); rummy_settle($s, $r);
    same($r['game']['over'], true);
    same([$s['users']['p0']['points'], $s['users']['p1']['points'], $s['users']['p2']['points']], [10140, 9880, 9980]);
    same($s['pointEvents']['game:' . $r['game']['id'] . ':p2']['game']['left'], true);
});
// 2026-12-23 10:00 IST is 04:30 UTC.
const BONUS_T0 = 1798000200000;
test('Daily bonus: once per IST day, +100 per streak day, capped at day 7', function() {
    same(rummy_ist_day(BONUS_T0), '2026-12-23');
    same(rummy_ist_day(BONUS_T0 + 13 * 3600000 + 1800000), '2026-12-23', '23:30 IST is still the same day.');
    same(rummy_ist_day(BONUS_T0 + 14 * 3600000), '2026-12-24', 'Midnight IST starts a new day.');
    $s = account_store(1);
    $status = rummy_bonus_status($s['users']['p0'], BONUS_T0);
    same([$status['available'], $status['streak'], $status['day'], $status['amount'], $status['nextAmount']], [true, 0, 1, 100, 200]);
    same($status['resetsAt'], BONUS_T0 + 14 * 3600000);
    $claim = rummy_claim_bonus($s, 'p0', BONUS_T0);
    same([$claim['claimed'], $claim['streak'], $s['users']['p0']['points']], [100, 1, 10100]);
    same($s['pointEvents']['daily:p0:2026-12-23']['type'], 'daily');
    rejects(fn() => rummy_claim_bonus($s, 'p0', BONUS_T0 + 3600000), 'already claimed');
    same($s['users']['p0']['points'], 10100);
    $after = rummy_bonus_status($s['users']['p0'], BONUS_T0 + 60000);
    same([$after['available'], $after['streak'], $after['amount'], $after['nextAmount']], [false, 1, 100, 200]);
    $paid = [100];
    for ($d = 1; $d < 9; $d++) $paid[] = rummy_claim_bonus($s, 'p0', BONUS_T0 + $d * 86400000)['claimed'];
    same($paid, [100, 200, 300, 400, 500, 600, 700, 700, 700]);
    same($s['users']['p0']['points'], 10000 + array_sum($paid));
});
test('Missing a whole IST day restarts the streak at day 1', function() {
    $s = account_store(1);
    rummy_claim_bonus($s, 'p0', BONUS_T0); rummy_claim_bonus($s, 'p0', BONUS_T0 + 86400000);
    same(rummy_bonus_status($s['users']['p0'], BONUS_T0 + 2 * 86400000)['streak'], 2, 'Unclaimed today, the streak is still alive.');
    $late = rummy_bonus_status($s['users']['p0'], BONUS_T0 + 3 * 86400000);
    same([$late['streak'], $late['day'], $late['amount']], [0, 1, 100]);
    same(rummy_claim_bonus($s, 'p0', BONUS_T0 + 3 * 86400000)['claimed'], 100);
});
test('Daily bonuses show under the Bonus history tab, never on the leaderboard, and stay private', function() {
    $s = account_store(2); rummy_claim_bonus($s, 'p0', BONUS_T0);
    same(array_column(rummy_profile($s, 'p0', 0, 'signup')['history'], 'type'), ['daily', 'signup']);
    same(rummy_leaderboard($s, 'p0', 'all')['entries'], []);
    $profile = rummy_profile($s, 'p0');
    check(!array_key_exists('bonusDay', $profile) && !array_key_exists('bonusStreak', $profile));
    same($profile['bonus']['available'], rummy_bonus_status($s['users']['p0'])['available']);
    rejects(fn() => rummy_claim_bonus($s, 'nobody', BONUS_T0), 'Sign in');
});
echo "\n$passed account, rewards, and migration tests passed.\n";
