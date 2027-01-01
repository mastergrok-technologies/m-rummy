<?php
declare(strict_types=1);
require_once __DIR__ . '/tictactoe.php';
require_once __DIR__ . '/ludo.php';
require_once __DIR__ . '/tambola.php';
require_once __DIR__ . '/teenpatti.php';
require_once __DIR__ . '/mafia.php';
require_once __DIR__ . '/antakshari.php';

/**
 * Games other than rummy (docs/GAMES.md). They sit at the same tables: seats, codes, invites, chat, voice, presence and
 * alerts are shared. Such a room has a 'kind' and keeps its own state in 'play'; a rummy room has neither.
 *
 * A game is an entry here and five functions named after its kind:
 *   KIND_start(&$room)            deal or set up; sets turn
 *   KIND_move(&$room, $i, $input) player $i's move; ends with game_next() or game_finish()
 *   KIND_tick(&$room)             the time ran out: play the bot's turn, or the absent player's
 *   KIND_left(&$room, $i)         player $i is about to leave during a round
 *   KIND_public($room, $i)        'play' as player $i may see it
 * 'together': there are no turns. KIND_start and KIND_tick set the deadline, and anyone may move at any time.
 * KIND_free($input), if there is one: a move that never waits for your turn.
 * KIND_clock(&$room), if there is one: how long a turn lasts, in place of game_clock().
 * KIND_hush($room, $id), if there is one: why this player may not write in the chat now, or null.
 * KIND_settle(&$store, &$room), if there is one: play points, once, after a finished round.
 */
const GAMES = [
    'tictactoe' => ['name' => 'Tic Tac Toe', 'min' => 2, 'max' => 2],
    'ludo' => ['name' => 'Ludo', 'min' => 2, 'max' => 4],
    'tambola' => ['name' => 'Tambola', 'min' => 2, 'max' => 10, 'together' => true],
    'teenpatti' => ['name' => 'Teen Patti', 'min' => 3, 'max' => 6],
    'mafia' => ['name' => 'Mafia', 'min' => 5, 'max' => 12, 'together' => true],
    'antakshari' => ['name' => 'Antakshari', 'min' => 3, 'max' => 10, 'people' => true],
];
/** What a player may do at such a table besides leaving, chat and voice. */
const GAME_ACTIONS = ['start', 'addBot', 'removeBot', 'move', 'leave', 'chat', 'voice'];
const GAME_BOT_MS = 1200;
/** After this many missed turns in a row a player's turns are short, so friends need not wait a minute for each. */
const GAME_MISSES = 2;
const GAME_ABSENT_MS = 8000;

function game_together(array $room): bool { return !empty(GAMES[$room['kind'] ?? '']['together']); }
/** No one player's turn: a game without turns, or one waiting for everybody's vote. */
function game_turnless(array $room): bool { return game_together($room) || $room['phase'] === 'vote'; }
/** Moves several players may make at the same moment, so they never depend on the table's version. */
function game_anytime(array $room, mixed $action, array $input): bool {
    if (game_together($room)) return in_array($action, ['move', 'chat', 'leave'], true);
    return $action === 'move' && function_exists(($room['kind'] ?? '') . '_free') && ($room['kind'] . '_free')($input);
}
/** What each account at the table holds, for a game played for play points. Never shown to others. */
function game_purses(array $store, array &$room): void {
    if (isset($room['kind'])) foreach ($room['players'] as &$p) $p['purse'] = $p['bot'] ? null : ($store['users'][$p['id']]['points'] ?? null);
}
function game_name(array $room): string { return GAMES[$room['kind'] ?? '']['name'] ?? 'Rummy'; }
/**
 * The games this client can show, from its X-Games header. A phone app or an open tab from before a game existed never
 * sees a table it could not draw.
 */
function game_shown(array $room): bool {
    return !isset($room['kind']) || in_array($room['kind'], explode(',', (string)($_SERVER['HTTP_X_GAMES'] ?? '')), true);
}
function game_require_shown(array $room): void {
    rummy_require(game_shown($room), 'This is a ' . game_name($room) . ' table. Update the app or reload the page to play it.');
}
/** Turns a new room into a table for $kind. */
function game_make(array $room, mixed $kind): array {
    rummy_require(is_string($kind) && isset(GAMES[$kind]), 'Choose one of the games.');
    return ['kind' => $kind, 'play' => null, 'seats' => 0, 'value' => null] + $room;
}
function game_start(array &$room, string $id, array $accountIds = []): void {
    // The host opens the first round. After that anyone seated can ask for another.
    rummy_require($room['round'] > 0 ? rummy_find($room, $id) !== null : $room['host'] === $id, 'Only the host can start the game.');
    rummy_require($room['status'] !== 'playing', 'A game is already in progress.');
    rummy_require(count($room['players']) >= GAMES[$room['kind']]['min'], 'Invite a friend or add a practice bot first.');
    foreach ($room['players'] as &$p) $p['missed'] = 0; unset($p);
    $room['round']++; $room['status'] = 'playing'; $room['phase'] = 'play'; $room['result'] = null; $room['pointsSettled'] = false;
    $room['roundId'] = bin2hex(random_bytes(16));
    $room['rewardParticipants'] = array_values(array_intersect(array_column(array_filter($room['players'], fn($p) => !$p['bot']), 'id'), array_map('strval', $accountIds)));
    ($room['kind'] . '_start')($room);
    if (game_together($room)) { rummy_log($room, game_name($room) . ' started.'); return; }
    $clock = $room['kind'] . '_clock'; if (function_exists($clock)) $clock($room); else game_clock($room);
    rummy_log($room, game_name($room) . ' started. ' . $room['players'][$room['turn']]['name'] . ' goes first.');
}
function game_clock(array &$room): void {
    $player = $room['players'][$room['turn']];
    $room['deadline'] = rummy_now() + ($player['bot'] ? GAME_BOT_MS : (($player['missed'] ?? 0) >= GAME_MISSES ? GAME_ABSENT_MS : rummy_rule('turn_seconds') * 1000));
}
/** The next seat's turn. */
function game_next(array &$room): void {
    $room['turn'] = ($room['turn'] + 1) % count($room['players']); game_clock($room);
    $room['version']++; $room['updatedAt'] = rummy_now();
}
function game_move(array &$room, string $id, array $input): void {
    rummy_require(isset($room['kind']), 'Unknown table action.');
    rummy_require($room['status'] === 'playing', 'No game in progress.');
    $i = rummy_find($room, $id); rummy_require($room['turn'] === $i || game_anytime($room, 'move', $input), 'Wait for your turn.');
    $room['players'][$i]['missed'] = 0;
    ($room['kind'] . '_move')($room, $i, $input);
}
/** $winner: a seat, or null for a draw or no winner. 'winners' in $more: the ids when several share the win. 'total' counts a player's wins at this table. */
function game_finish(array &$room, ?int $winner, string $reason, array $more = []): void {
    $player = $winner === null ? null : $room['players'][$winner];
    if ($winner !== null) $room['players'][$winner]['total']++;
    $room['status'] = 'finished'; $room['deadline'] = 0;
    $room['result'] = ['winner' => $player['id'] ?? null, 'winnerName' => $player['name'] ?? '', 'reason' => $reason] + $more;
    rummy_log($room, $player === null ? ($reason === 'draw' ? 'The game is a draw.' : 'The game is over.') : $player['name'] . ' won the game.');
}
function game_tick(array &$room, ?int $now = null): bool {
    if ($room['status'] !== 'playing' || ($now ?? rummy_now()) < $room['deadline']) return false;
    if (game_turnless($room)) { ($room['kind'] . '_tick')($room); return true; }
    $player = $room['players'][$room['turn']];
    if (!$player['bot']) $room['players'][$room['turn']]['missed'] = ($player['missed'] ?? 0) + 1;
    ($room['kind'] . '_tick')($room);
    if (!$player['bot']) rummy_log($room, "A missed turn was played automatically for {$player['name']}.");
    return true;
}
function game_leave(array &$room, string $id): void {
    $i = rummy_find($room, $id); rummy_require($i !== null, 'You are not seated here.');
    if ($room['status'] === 'playing') ($room['kind'] . '_left')($room, $i);
    rummy_voice_remove($room, $id);
    $p = array_splice($room['players'], $i, 1)[0];
    if ($room['status'] === 'playing' && $i < $room['turn']) $room['turn']--;
    if ($room['host'] === $id) $room['host'] = array_values(array_filter($room['players'], fn($one) => !$one['bot']))[0]['id'] ?? null;
    // The score belongs to the players who made it.
    foreach ($room['players'] as &$one) $one['total'] = 0; unset($one);
    rummy_log($room, $p['name'] . ' left the table.');
}
/** Wins and draws against people, for each game. Practice with bots is not counted, and only a game with its own settle moves play points. */
function game_settle(array &$store, array &$room): void {
    if ($room['status'] !== 'finished' || !empty($room['pointsSettled'])) return;
    $players = $room['rewardParticipants'] ?? [];
    if (count($players) >= 2) foreach ($players as $id) {
        if (!isset($store['users'][$id])) continue;
        $record = ($store['users'][$id]['games'][$room['kind']] ?? []) + ['played' => 0, 'won' => 0, 'drawn' => 0];
        $record['played']++;
        if (in_array($id, $room['result']['winners'] ?? [$room['result']['winner']], true)) $record['won']++; elseif ($room['result']['reason'] === 'draw') $record['drawn']++;
        $store['users'][$id]['games'][$room['kind']] = $record;
    }
    if (function_exists($room['kind'] . '_settle')) ($room['kind'] . '_settle')($store, $room);
    $room['pointsSettled'] = true; $room['version']++;
}
function game_public(array $room, string $id): array {
    $i = rummy_find($room, $id); rummy_require($i !== null, 'Join this room first.');
    return [
        'kind' => $room['kind'], 'code' => $room['code'], 'host' => $room['host'], 'status' => $room['status'], 'round' => $room['round'], 'version' => $room['version'],
        'players' => array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'bot' => $p['bot'], 'total' => $p['total']] + (isset($p['level']) ? ['level' => $p['level']] : []), $room['players']),
        'me' => $id, 'turn' => $room['status'] === 'playing' && !game_turnless($room) ? $room['players'][$room['turn']]['id'] : null, 'phase' => $room['phase'],
        'deadline' => $room['deadline'], 'serverTime' => rummy_now(), 'turnSeconds' => rummy_rule('turn_seconds'), 'result' => $room['result'],
        'play' => $room['play'] === null ? null : ($room['kind'] . '_public')($room, $i), 'min' => GAMES[$room['kind']]['min'], 'max' => GAMES[$room['kind']]['max'],
        'activity' => array_slice($room['activity'], 0, 15), 'messages' => $room['messages'], 'hasPassword' => (bool)$room['passwordHash'],
        // Shared client code reads these for every table.
        'hand' => [], 'history' => [], 'seats' => 0,
    ];
}
