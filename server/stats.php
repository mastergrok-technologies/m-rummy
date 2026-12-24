<?php
declare(strict_types=1);

/**
 * Player stats and badges (docs/STATS.md). users[id].stats is updated once per finished round or deal
 * (from rummy_record_round, practice rounds included) and once per won Pool/Deals game (from
 * rummy_record_award). users[id].badges maps a badge key to the time it was first earned.
 */
const RUMMY_BADGES = [
    'first_win' => ['First win', 'Win any round.'],
    'streak_5' => ['On a roll', 'Win 5 rounds in a row.'],
    'wins_25' => ['Seasoned', 'Win 25 rounds.'],
    'lightning' => ['Lightning', 'Win by declaring within your first 3 turns.'],
    'big_pot' => ['Big pot', 'Collect 150 or more play points in one win.'],
    'bot_breaker' => ['Bot breaker', 'Win a round with a Hard practice bot at the table.'],
    'all_rounder' => ['All-rounder', 'Win a round in Points, Pool and Deals.'],
    'champion' => ['Champion', 'Win a whole Pool or Deals game.'],
    'regular' => ['Regular', 'Reach a 7-day daily bonus streak.'],
    'friendly' => ['Friendly', 'Make your first friend.'],
];

/**
 * A player's stats. rummy_migrate seeds players who had none from their existing wins and rounds
 * ($seed), once; after that settlement bumps those counters before stats are recorded, so seeding
 * then would count the first round twice.
 */
function rummy_stats_of(array $user, bool $seed = false, ?int $now = null): array {
    $mode = ['played' => 0, 'won' => 0];
    return ($user['stats'] ?? null) ?: [
        'since' => $now ?? rummy_now(), 'played' => $seed ? (int)($user['roundsPlayed'] ?? 0) : 0, 'won' => $seed ? (int)($user['wins'] ?? 0) : 0,
        'dropped' => 0, 'declared' => 0, 'streak' => 0, 'bestStreak' => 0, 'lowestPenalty' => null, 'biggestWin' => 0,
        'gamesWon' => 0, 'modes' => ['points' => $mode, 'pool' => $mode, 'deals' => $mode],
    ];
}
/** One finished round or deal for every registered player dealt in. */
function rummy_stats_round(array &$store, array $room, array $record): void {
    $hardBot = (bool)array_filter($room['players'], fn($p) => !empty($p['bot']) && ($p['level'] ?? 'medium') === 'hard');
    $winnerSeat = null;
    foreach ($room['players'] as $p) if ($p['id'] === $record['winner']) { $winnerSeat = $p; break; }
    foreach ($record['scores'] as $score) {
        $id = $score['id'];
        if (!isset($store['users'][$id])) continue;
        $s = rummy_stats_of($store['users'][$id]);
        $won = $record['winner'] === $id; $mode = $record['mode'];
        $s['played']++; $s['modes'][$mode]['played']++;
        if ($won) {
            $s['won']++; $s['modes'][$mode]['won']++; $s['streak']++; $s['bestStreak'] = max($s['bestStreak'], $s['streak']);
            if ($record['reason'] === 'declaration') $s['declared']++;
        } else {
            $s['streak'] = 0;
            if ($score['dropped']) $s['dropped']++;
            else $s['lowestPenalty'] = $s['lowestPenalty'] === null ? (int)$score['penalty'] : min($s['lowestPenalty'], (int)$score['penalty']);
        }
        $gain = (int)($record['award']['deltas'][$id] ?? 0);
        if ($gain > 0) $s['biggestWin'] = max($s['biggestWin'], $gain);
        $store['users'][$id]['stats'] = $s;
        rummy_check_badges($store, $id, [
            'lightning' => $won && $record['reason'] === 'declaration' && $winnerSeat !== null && (int)$winnerSeat['turns'] <= 2,
            'bot_breaker' => $won && $hardBot,
        ]);
    }
}
/** A Pool or Deals game ended: the winner's game win and the play points every player moved. */
function rummy_stats_award(array &$store, array $record, array $award): void {
    foreach ($award['deltas'] ?? [] as $id => $delta) {
        $id = (string)$id;
        if (!isset($store['users'][$id])) continue;
        $s = rummy_stats_of($store['users'][$id]);
        if ($id === ($award['winner'] ?? null)) $s['gamesWon']++;
        if ($delta > 0) $s['biggestWin'] = max($s['biggestWin'], (int)$delta);
        $store['users'][$id]['stats'] = $s;
        rummy_check_badges($store, $id);
    }
}
/** Award any badge whose condition now holds; $facts are one-off events from the round just played. */
function rummy_check_badges(array &$store, string $id, array $facts = [], ?int $now = null): void {
    $user = $store['users'][$id] ?? null;
    if ($user === null) return;
    $s = rummy_stats_of($user);
    $held = [
        'first_win' => $s['won'] >= 1, 'streak_5' => $s['bestStreak'] >= 5, 'wins_25' => $s['won'] >= 25,
        'big_pot' => $s['biggestWin'] >= 150, 'champion' => $s['gamesWon'] >= 1,
        'all_rounder' => $s['modes']['points']['won'] > 0 && $s['modes']['pool']['won'] > 0 && $s['modes']['deals']['won'] > 0,
        'regular' => (int)($user['bonusStreak'] ?? 0) >= 7, 'friendly' => !empty($user['friends']),
    ] + array_map('boolval', $facts);
    foreach ($held as $key => $yes) {
        if ($yes && isset(RUMMY_BADGES[$key]) && !isset($user['badges'][$key])) $store['users'][$id]['badges'][$key] = $now ?? rummy_now();
    }
}
/** The Stats & badges page: figures, per-mode counts and every badge, earned or not. */
function rummy_stats_view(array $user): array {
    $s = rummy_stats_of($user);
    $badges = [];
    foreach (RUMMY_BADGES as $key => [$title, $detail]) $badges[] = ['key' => $key, 'title' => $title, 'detail' => $detail, 'earnedAt' => $user['badges'][$key] ?? null];
    return ['since' => $s['since'], 'played' => $s['played'], 'won' => $s['won'], 'winRate' => $s['played'] ? (int)round(100 * $s['won'] / $s['played']) : 0,
        'dropped' => $s['dropped'], 'declared' => $s['declared'], 'streak' => $s['streak'], 'bestStreak' => $s['bestStreak'],
        'lowestPenalty' => $s['lowestPenalty'], 'biggestWin' => $s['biggestWin'], 'gamesWon' => $s['gamesWon'], 'modes' => $s['modes'], 'badges' => $badges];
}
