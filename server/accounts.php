<?php
declare(strict_types=1);
require_once __DIR__ . '/game.php';
require_once __DIR__ . '/round-log.php';
require_once __DIR__ . '/presence.php';
require_once __DIR__ . '/friends.php';
require_once __DIR__ . '/stats.php';

const RUMMY_SCHEMA_VERSION = 2;

/** Non-destructive, idempotent upgrade from the original guest-only store. */
function rummy_migrate(array $store): array {
    if (($store['schemaVersion'] ?? 1) > RUMMY_SCHEMA_VERSION) throw new LogicException('This state requires a newer application version.');
    if (!isset($store['sessions'], $store['rooms'], $store['limits'])) throw new LogicException('Invalid saved state. Restore a backup.');
    $store['users'] ??= [];
    $store['usernames'] ??= [];
    $store['pointEvents'] ??= [];
    $store['roundLog'] ??= [];
    // Stats start from each existing player's wins and rounds (no schema bump: defaults only).
    foreach ($store['users'] as $uid => $user) if (!isset($user['stats'])) $store['users'][$uid]['stats'] = rummy_stats_of($user, true);
    // Rooms saved before game modes play Points rummy. No schema bump: defaults only.
    foreach ($store['rooms'] as &$room) if (is_array($room)) rummy_room_upgrade($room);
    unset($room);
    $store['schemaVersion'] = RUMMY_SCHEMA_VERSION;
    return $store;
}
function rummy_username(mixed $value): string {
    rummy_require(is_string($value), 'Enter your username.');
    $value = strtolower(trim($value));
    rummy_require((bool)preg_match('/^[a-z0-9_]{3,24}$/', $value), 'Use 3–24 letters, numbers, or underscores for your username.');
    return $value;
}
function rummy_account_password(mixed $password): string {
    rummy_require(is_string($password) && strlen($password) >= 10 && strlen($password) <= 128, 'Use a password with 10–128 bytes.');
    // A fixed-length prehash avoids bcrypt's 72-byte input truncation.
    return hash('sha256', $password);
}
/** One idempotent ledger entry. Credits are positive; a loss is negative and never takes a balance below zero. */
function rummy_credit(array &$store, string $id, string $eventId, int $amount, string $type, array $extra = []): void {
    if (isset($store['pointEvents'][$eventId])) return;
    rummy_require(isset($store['users'][$id]) && $amount >= -1000000 && $amount <= 1000000, 'Invalid points award.');
    $user = &$store['users'][$id];
    rummy_require($user['points'] <= PHP_INT_MAX - $amount, 'Points limit reached.');
    rummy_require($user['points'] + $amount >= 0, 'Invalid points award.');
    $user['points'] += $amount;
    $store['pointEvents'][$eventId] = array_merge($extra, [
        'id' => $eventId, 'userId' => $id, 'type' => $type, 'amount' => $amount,
        'balance' => $user['points'], 'time' => rummy_now(),
    ]);
}
function rummy_bot_won(?string $winner): bool {
    return str_starts_with((string)$winner, 'bot-');
}
/**
 * Points rummy money flow: every eligible loser pays owed[id] (penalty × point
 * value) to the winner, capped at what they hold; the winner receives exactly
 * what was paid. When a bot wins, the losers still pay and nobody receives it.
 * Beating only bots, or an ineligible winner, leaves balances unchanged. Returns [id => signed delta].
 */
function rummy_payouts(array $store, array $eligible, ?string $winner, array $owed): array {
    $bot = rummy_bot_won($winner);
    if (!$bot && (count($eligible) < 2 || $winner === null || !in_array($winner, $eligible, true))) return [];
    $deltas = []; $pot = 0;
    foreach ($eligible as $id) {
        if ($id === $winner || !isset($store['users'][$id])) continue;
        $pay = max(0, min((int)($owed[$id] ?? 0), $store['users'][$id]['points']));
        $deltas[$id] = -$pay; $pot += $pay;
    }
    if (!$bot) $deltas[$winner] = $pot;
    return $deltas;
}
function rummy_register(array &$store, string $id, mixed $username, mixed $name, mixed $password): string {
    rummy_require(!isset($store['users'][$id]), 'You are already signed in.');
    $username = rummy_username($username); $name = rummy_name($name); $hashInput = rummy_account_password($password);
    rummy_require(!isset($store['usernames'][$username]), 'That username is taken. Choose another.');
    rummy_require(count($store['users']) < 10000, 'Account limit reached. Contact your host.');
    $store['users'][$id] = [
        'id' => $id, 'username' => $username, 'name' => $name, 'passwordHash' => password_hash($hashInput, PASSWORD_DEFAULT),
        'points' => 0, 'wins' => 0, 'roundsPlayed' => 0, 'createdAt' => rummy_now(),
    ];
    $store['usernames'][$username] = $id;
    rummy_credit($store, $id, "signup:$id", rummy_rule('signup_points'), 'signup');
    return $id;
}
function rummy_verify_login(array &$store, mixed $username, mixed $password): string {
    // Uniform errors for wrong credentials; unknown usernames still do one
    // password verification so username existence is not a cheap timing signal.
    $validName = is_string($username) && preg_match('/^[a-z0-9_]{3,24}$/', strtolower(trim($username)));
    $id = $validName ? ($store['usernames'][strtolower(trim($username))] ?? null) : null;
    $hash = $id ? $store['users'][$id]['passwordHash'] : '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';
    $validPassword = is_string($password) && strlen($password) >= 10 && strlen($password) <= 128;
    $verified = password_verify(hash('sha256', $validPassword ? $password : ''), $hash);
    rummy_require($id !== null && $validPassword && $verified, 'Incorrect username or password.');
    if (password_needs_rehash($hash, PASSWORD_DEFAULT)) $store['users'][$id]['passwordHash'] = password_hash(hash('sha256', $password), PASSWORD_DEFAULT);
    return $id;
}
/** Avatar IDs map only to artwork bundled with the application. */
function rummy_set_avatar(array &$store, string $id, mixed $avatar): void {
    rummy_require(isset($store['users'][$id]), 'Sign in to change your avatar.');
    rummy_require(is_int($avatar) && $avatar >= 1 && $avatar <= 5, 'Choose one of the available avatars.');
    $store['users'][$id]['avatar'] = $avatar;
}
/** Keep the account ID, sessions and public player name stable when renaming. */
function rummy_change_username(array &$store, string $id, mixed $username, mixed $password): void {
    rummy_require(isset($store['users'][$id]), 'Sign in to change your username.');
    $username = rummy_username($username);
    $old = $store['users'][$id]['username'];
    rummy_require(rummy_verify_login($store, $old, $password) === $id, 'Incorrect current password.');
    rummy_require(!isset($store['usernames'][$username]) || $store['usernames'][$username] === $id, 'That username is taken. Choose another.');
    if ($username === $old) return;
    unset($store['usernames'][$old]);
    $store['usernames'][$username] = $id;
    $store['users'][$id]['username'] = $username;
}
/**
 * Balance and stats only, for every poll: reads one user record and never
 * scans the points ledger (rummy_profile does, for the history list).
 */
function rummy_account_summary(array $store, string $id): ?array {
    $user = $store['users'][$id] ?? null;
    if ($user === null) return null;
    $avatar = $user['avatar'] ?? null;
    return ['id' => $user['id'], 'name' => $user['name'], 'username' => $user['username'],
        'avatar' => is_int($avatar) && $avatar >= 1 && $avatar <= 5 ? $avatar : null,
        'points' => $user['points'], 'wins' => $user['wins'], 'roundsPlayed' => $user['roundsPlayed'], 'games' => $user['games'] ?? [], 'bonus' => rummy_bonus_status($user), 'social' => rummy_social_summary($store, $id)];
}
/*
 * Daily bonus: one claim per India calendar day (midnight IST). Day n of an
 * unbroken streak pays the daily_bonus rule x n, capped from day RUMMY_DAILY_CAP_DAY
 * on; missing a whole day starts again at day 1.
 */
const RUMMY_DAILY_CAP_DAY = 7;
const RUMMY_IST_OFFSET_MS = 19800000;
function rummy_ist_day(int $ms): string { return gmdate('Y-m-d', intdiv($ms + RUMMY_IST_OFFSET_MS, 1000)); }
function rummy_bonus_amount(int $day): int { return rummy_rule('daily_bonus') * max(1, min($day, RUMMY_DAILY_CAP_DAY)); }
/** What the home card shows: claimable today, the streak, today's and tomorrow's amounts, and the next reset. */
function rummy_bonus_status(array $user, ?int $now = null): array {
    $now ??= rummy_now();
    $today = rummy_ist_day($now); $yesterday = rummy_ist_day($now - 86400000);
    $last = $user['bonusDay'] ?? null; $streak = (int)($user['bonusStreak'] ?? 0);
    $claimed = $last === $today;
    $alive = $claimed || $last === $yesterday;
    $day = $claimed ? $streak : ($alive ? $streak + 1 : 1);
    $resetsAt = (intdiv($now + RUMMY_IST_OFFSET_MS, 86400000) + 1) * 86400000 - RUMMY_IST_OFFSET_MS;
    return ['available' => !$claimed, 'streak' => $alive ? $streak : 0, 'day' => $day, 'amount' => rummy_bonus_amount($day),
        'nextAmount' => rummy_bonus_amount($day + 1), 'capDay' => RUMMY_DAILY_CAP_DAY, 'resetsAt' => $resetsAt];
}
/** Claim today's bonus once; a second claim the same day is refused, so a double tap never pays twice. */
function rummy_claim_bonus(array &$store, string $id, ?int $now = null): array {
    $now ??= rummy_now();
    rummy_require(isset($store['users'][$id]), 'Sign in to claim your daily bonus.');
    $status = rummy_bonus_status($store['users'][$id], $now);
    rummy_require($status['available'], 'You already claimed today’s bonus. Come back tomorrow.');
    $today = rummy_ist_day($now);
    rummy_credit($store, $id, "daily:$id:$today", $status['amount'], 'daily', ['streak' => $status['day']]);
    $store['users'][$id]['bonusDay'] = $today; $store['users'][$id]['bonusStreak'] = $status['day'];
    rummy_check_badges($store, $id);
    return ['claimed' => $status['amount'], 'streak' => $status['day'], 'account' => rummy_account_summary($store, $id)];
}
function rummy_profile(array $store, string $id, int $offset = 0, string $filter = 'all'): ?array {
    if (!isset($store['users'][$id])) return null;
    rummy_require(in_array($filter, ['all', 'win', 'loss', 'signup'], true), 'Choose a valid history filter.');
    $p = $store['users'][$id]; unset($p['passwordHash'], $p['roundLog'], $p['bonusDay'], $p['bonusStreak'], $p['friends'], $p['friendIn'], $p['tableInvites'], $p['stats'], $p['badges']);
    $p['games'] ??= [];
    $p['stats'] = rummy_stats_view($store['users'][$id]);
    $p['social'] = rummy_social_summary($store, $id);
    $p['bonus'] = rummy_bonus_status($store['users'][$id]);
    $p['avatar'] = isset($p['avatar']) && is_int($p['avatar']) && $p['avatar'] >= 1 && $p['avatar'] <= 5 ? $p['avatar'] : null;
    $events = array_reverse(array_values(array_filter($store['pointEvents'], fn($event) => $event['userId'] === $id)));
    $p['historyAllTotal'] = count($events);
    // The Bonus tab ('signup') lists the welcome bonus and daily bonuses.
    if ($filter !== 'all') $events = array_values(array_filter($events, fn($event) => $event['type'] === $filter || ($filter === 'signup' && $event['type'] === 'daily')));
    $p['historyFilter'] = $filter;
    $p['history'] = array_map(function($event) { unset($event['userId']); return $event; }, array_slice($events, $offset, 20));
    $p['historyTotal'] = count($events); $p['historyOffset'] = $offset;
    return $p;
}
/** Called within the same storage lock/commit as a winning move or timeout. */
function rummy_settle(array &$store, array &$room): void {
    if (isset($room['kind'])) { game_settle($store, $room); return; }
    if (($room['mode'] ?? 'points') !== 'points') { rummy_settle_game($store, $room); return; }
    if ($room['status'] !== 'finished' || !empty($room['pointsSettled'])) return;
    // Historical/ongoing guest-only rounds have no reward snapshot: no
    // retroactive credits or guesses about who owned a previous guest seat.
    $eligible = $room['rewardParticipants'] ?? [];
    $humanRound = count($eligible) >= 2;
    $winner = $room['result']['winner'];
    $paid = $humanRound || ($eligible && rummy_bot_won($winner));
    $value = rummy_room_point_value($room);
    $owed = [];
    foreach ($room['result']['scores'] as $score) $owed[$score['id']] = (int)$score['penalty'] * $value;
    $deltas = rummy_payouts($store, $eligible, $winner, $owed);
    if ($paid) foreach ($eligible as $id) {
        if (!isset($store['users'][$id])) continue;
        $eventId = 'round:' . $room['roundId'] . ':' . $id;
        if (isset($store['pointEvents'][$eventId])) continue;
        $won = $id === $winner;
        $ownScore = null;
        foreach ($room['result']['scores'] as $score) if ($score['id'] === $id) { $ownScore = $score; break; }
        rummy_credit($store, $id, $eventId, $deltas[$id] ?? 0, $won ? 'win' : 'loss', [
            'room' => $room['code'], 'round' => $room['round'], 'opponents' => count($eligible) - 1, 'pointValue' => $value,
            'match' => ['winner' => $room['result']['winnerName'], 'reason' => $room['result']['reason'],
                'penalty' => $ownScore['penalty'] ?? null, 'totalPenalty' => $ownScore['total'] ?? null],
        ]);
        if (!$humanRound) continue; // Practice moves points, not the win record.
        $store['users'][$id]['roundsPlayed']++;
        if ($won) $store['users'][$id]['wins']++;
    }
    $room['result']['pointsAward'] = ['winner' => $winner, 'amount' => $deltas[$winner] ?? 0, 'eligible' => $paid, 'pointValue' => $value, 'deltas' => $deltas];
    rummy_record_round($store, $room);
    $room['pointsSettled'] = true;
    $room['version']++;
}
/** Play points per penalty point, snapshotted at the deal (1 for rooms dealt before it existed). */
function rummy_room_point_value(array $room): int {
    $value = $room['pointValue'] ?? 1;
    return is_int($value) && $value >= 1 && $value <= 100 ? $value : 1;
}
/**
 * Pool and deals: deals move no points; when the game ends every registered
 * human captured at its first deal pays their final total (× point value) to
 * the winner, including players who left the game early.
 */
function rummy_settle_game(array &$store, array &$room): void {
    $game = $room['game'] ?? null;
    if ($room['status'] === 'finished' && empty($room['pointsSettled'])) {
        $room['result']['pointsAward'] = ['winner' => $room['result']['winner'], 'amount' => 0, 'eligible' => count($game['participants'] ?? []) >= 2,
            'pointValue' => $game['pointValue'] ?? 1, 'deferred' => true];
        rummy_record_round($store, $room);
        $room['pointsSettled'] = true;
        $room['version']++;
    }
    if (!$game || empty($game['over']) || !empty($game['settled'])) return;
    $eligible = $game['participants'];
    $winner = $game['winner']; $humanGame = count($eligible) >= 2;
    $paid = $humanGame || ($eligible && rummy_bot_won($winner));
    $value = is_int($game['pointValue'] ?? null) && $game['pointValue'] >= 1 && $game['pointValue'] <= 100 ? $game['pointValue'] : 1;
    $totals = [];
    foreach ($game['departed'] ?? [] as $gone) $totals[$gone['id']] = $gone;
    foreach ($game['standings'] as $standing) $totals[$standing['id']] = $standing;
    $owed = [];
    foreach ($totals as $id => $row) $owed[$id] = (int)$row['total'] * $value;
    $deltas = rummy_payouts($store, $eligible, $winner, $owed);
    if ($paid) foreach ($eligible as $id) {
        if (!isset($store['users'][$id])) continue;
        $eventId = 'game:' . $game['id'] . ':' . $id;
        if (isset($store['pointEvents'][$eventId])) continue;
        $won = $id === $winner;
        $own = $totals[$id] ?? null;
        rummy_credit($store, $id, $eventId, $deltas[$id] ?? 0, $won ? 'win' : 'loss', [
            'room' => $room['code'], 'round' => $room['round'], 'opponents' => count($eligible) - 1, 'pointValue' => $value,
            'game' => ['mode' => $room['mode'], 'target' => $room['target'], 'deals' => $game['deal'], 'winner' => $game['winnerName'],
                'reason' => $game['reason'], 'totalPenalty' => $own['total'] ?? null, 'eliminated' => $own['eliminated'] ?? 0, 'left' => !empty($own['left'])],
        ]);
        if (!$humanGame) continue;
        $store['users'][$id]['roundsPlayed']++;
        if ($won) $store['users'][$id]['wins']++;
    }
    $award = ['winner' => $winner, 'amount' => $deltas[$winner] ?? 0, 'eligible' => $paid, 'pointValue' => $value, 'deltas' => $deltas, 'game' => true];
    $room['game']['settled'] = true; $room['game']['award'] = $award;
    if (is_array($room['result'])) $room['result']['pointsAward'] = $award;
    if (is_string($room['roundId'] ?? null)) rummy_record_award($store, $room['roundId'], $award);
    $room['version']++;
}
const RUMMY_WEEK_MS = 7 * 86400000;
function rummy_public_avatar(array $user): ?int {
    $avatar = $user['avatar'] ?? null;
    return is_int($avatar) && $avatar >= 1 && $avatar <= 5 ? $avatar : null;
}
/**
 * Top 20 by play points earned from wins in the period (the signup bonus is not
 * earned), wins breaking ties, plus the caller's own entry. One ledger pass.
 * Display names and avatars only: never usernames, IDs or password data.
 */
function rummy_leaderboard(array $store, string $id, mixed $period, ?int $now = null, bool $friendsOnly = false): array {
    rummy_require(is_string($period) && in_array($period, ['week', 'all'], true), 'Choose this week or all time.');
    $now ??= rummy_now();
    $since = $period === 'week' ? $now - RUMMY_WEEK_MS : 0;
    $tally = [];
    foreach ($store['pointEvents'] as $event) {
        // The leaderboard is rummy's own: other games' points are not earned there.
        if (isset($event['kind']) || ($event['type'] ?? '') !== 'win' || ($event['amount'] ?? 0) <= 0 || ($event['time'] ?? 0) < $since) continue;
        $user = $event['userId'] ?? null;
        if (!is_string($user) || !isset($store['users'][$user])) continue;
        if ($friendsOnly && $user !== $id && !rummy_are_friends($store, $id, $user)) continue;
        $tally[$user] ??= ['earned' => 0, 'wins' => 0];
        $tally[$user]['earned'] += $event['amount']; $tally[$user]['wins']++;
    }
    $rows = [];
    foreach ($tally as $user => $row) $rows[] = ['user' => (string)$user, 'name' => $store['users'][(string)$user]['name']] + $row;
    usort($rows, fn($a, $b) => [$b['earned'], $b['wins']] <=> [$a['earned'], $a['wins']] ?: strcmp($a['name'], $b['name']) ?: strcmp($a['user'], $b['user']));
    $rank = 0; $previous = null;
    foreach ($rows as $index => &$row) {
        if ([$row['earned'], $row['wins']] !== $previous) { $rank = $index + 1; $previous = [$row['earned'], $row['wins']]; }
        $row['rank'] = $rank;
    } unset($row);
    $entry = fn(array $row) => ['rank' => $row['rank'], 'name' => $row['name'], 'avatar' => rummy_public_avatar($store['users'][$row['user']]),
        'earned' => $row['earned'], 'wins' => $row['wins'], 'you' => $row['user'] === $id];
    $me = null;
    foreach ($rows as $row) if ($row['user'] === $id) { $me = $entry($row); break; }
    if ($me === null && isset($store['users'][$id])) {
        $me = ['rank' => null, 'name' => $store['users'][$id]['name'], 'avatar' => rummy_public_avatar($store['users'][$id]), 'earned' => 0, 'wins' => 0, 'you' => true];
    }
    return ['period' => $period, 'since' => $since, 'entries' => array_map($entry, array_slice($rows, 0, 20)), 'me' => $me, 'ranked' => count($rows)];
}
