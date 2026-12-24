<?php
declare(strict_types=1);

/**
 * Quick Play (docs/QUICK_PLAY.md): one tap seats a signed-in player at an open table in the
 * chosen mode, or opens one. Quick tables deal themselves: RUMMY_QUICK_FILL_MS after opening,
 * sooner once a second player arrives, at once when full, and RUMMY_QUICK_NEXT_MS after each
 * result. A player alone is joined by two medium practice bots. Quick tables keep their mode.
 */
const RUMMY_QUICK_FILL_MS = 20000;
const RUMMY_QUICK_GATHER_MS = 8000;
const RUMMY_QUICK_NEXT_MS = 15000;
/** Alone at any other new table this long, with nothing happening there: a medium bot sits down and the first round starts. */
const RUMMY_ALONE_MS = 120000;

/** An open quick table a player can join now: same mode, no password, seats left, between rounds. */
function rummy_quick_open(array $room, string $mode, int $target): bool {
    return !empty($room['quick']) && ($room['mode'] ?? 'points') === $mode && ($room['target'] ?? 0) === $target
        && $room['status'] !== 'playing' && !rummy_game_active($room) && !$room['passwordHash'] && count($room['players']) < 6
        && array_filter($room['players'], fn($p) => !$p['bot']);
}
/** Seat the player at the busiest open quick table in that mode, or open a new one. Returns its code. */
function rummy_quick_play(array &$store, array $config, string $id, mixed $mode, mixed $target, ?int $now = null): string {
    $now ??= rummy_now();
    [$mode, $target] = rummy_mode($mode, $target);
    $best = null; $bestHumans = 0;
    foreach ($store['rooms'] as $code => $room) {
        $code = (string)$code;
        if (rummy_find($room, $id) !== null) {
            // Already waiting at a quick table in this mode: go back to it.
            if (!empty($room['quick']) && ($room['mode'] ?? 'points') === $mode && ($room['target'] ?? 0) === $target && $room['status'] !== 'playing') return $code;
            continue;
        }
        if (!rummy_quick_open($room, $mode, $target)) continue;
        $humans = count(array_filter($room['players'], fn($p) => !$p['bot']));
        if ($humans > $bestHumans) { $best = $code; $bestHumans = $humans; }
    }
    rummy_require(count(rummy_joined_codes($store, $id)) < RUMMY_TABLE_LIMIT, 'You can join up to 3 tables. Leave a table between rounds before adding another.');
    $name = $store['users'][$id]['name'];
    if ($best !== null) {
        $room = &$store['rooms'][$best];
        rummy_join($room, $id, $name, '');
        if ($room['status'] === 'lobby') {
            $humans = count(array_filter($room['players'], fn($p) => !$p['bot']));
            $soon = count($room['players']) >= 6 ? $now : $now + RUMMY_QUICK_GATHER_MS;
            if ($humans >= 2) $room['quickStartAt'] = min($room['quickStartAt'] ?? $soon, $soon);
        }
        unset($room);
        return $best;
    }
    // With a host access code configured, only hosts open tables: Quick Play can join one but not open one.
    rummy_require(($config['create_room_key'] ?? '') === '', 'No Quick Play table is open right now. Ask your host to open one.');
    rummy_require(count($store['rooms']) < ($config['max_rooms'] ?? 100), 'Server is full. Please try later.');
    $room = rummy_create($id, $name, '', $mode, $target);
    $room['code'] = rummy_free_code($store);
    $room['quick'] = true; $room['quickStartAt'] = $now + RUMMY_QUICK_FILL_MS;
    rummy_log($room, $room['players'][0]['name'] . ' opened a Quick Play table.');
    $store['rooms'][$room['code']] = $room;
    return $room['code'];
}
/**
 * Runs on every poll of a quick table, after turns and settlement: schedules the next deal once
 * per result and deals when it is due. Never throws: a deal that cannot start just waits.
 */
function rummy_quick_tick(array &$store, array &$room, array $config, ?int $now = null): void {
    $now ??= rummy_now();
    if (empty($room['quick'])) {
        if ($room['status'] !== 'lobby' || count($room['players']) !== 1 || $now - $room['updatedAt'] < RUMMY_ALONE_MS) return;
        rummy_bot($room, $room['host'], 'medium');
        rummy_start($room, $room['host'], array_keys($store['users']), (int)($config['point_value'] ?? 1));
        return;
    }
    if ($room['status'] === 'playing') return;
    $humans = array_values(array_filter($room['players'], fn($p) => !$p['bot']));
    if (!$humans) return;
    if ($room['status'] === 'finished' && ($room['quickAfter'] ?? null) !== ($room['roundId'] ?? null)) {
        $room['quickAfter'] = $room['roundId'] ?? null; $room['quickStartAt'] = $now + RUMMY_QUICK_NEXT_MS; $room['version']++;
    }
    if (empty($room['quickStartAt']) || $now < $room['quickStartAt']) return;
    try {
        if (($room['mode'] ?? 'points') !== 'points' && !empty($room['game']['over'])) rummy_new_game($room, $room['host']);
        if (count($humans) === 1 && !rummy_game_active($room)) while (count($room['players']) < 3) rummy_bot($room, $room['host'], 'medium');
        $room['quickStartAt'] = null;
        rummy_start($room, $room['host'], array_keys($store['users']), (int)($config['point_value'] ?? 1));
    } catch (RuntimeException) {
        // For example a pool game left with one player: wait for the next poll after a change.
        $room['quickStartAt'] = null;
    }
}
