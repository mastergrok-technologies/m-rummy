<?php
declare(strict_types=1);

// A pool game between friends can start before everyone is there. A friend who arrives later is dealt in from the next
// deal, with the highest total of the players still in the game. Loaded by game.php.

function rummy_late_open(array $room): bool {
    return !empty($room['seats']) && $room['mode'] === 'pool' && rummy_game_active($room);
}
/** Still in the game and already dealt cards in it. */
function rummy_in_game(array $room): array {
    return array_values(array_filter($room['players'], fn($p) => !$p['eliminated'] && !$p['sitOut'] && empty($p['late'])));
}
/** Latecomers show the highest total until they are dealt in: it can still change with the current deal. */
function rummy_late_totals(array &$room): void {
    $highest = max([0, ...array_column(rummy_in_game($room), 'total')]);
    foreach ($room['players'] as &$p) if (!empty($p['late'])) $p['total'] = $highest;
}
function rummy_late_seat(array &$room, array $player): void {
    // Leaving and coming back must not wipe out a worse score.
    rummy_require(!in_array($player['id'], array_column($room['game']['departed'], 'id'), true), 'You left this game. Join again after it ends.');
    $playing = $room['status'] === 'playing';
    $room['players'][] = array_replace($player, ['late' => true, 'spectator' => $playing, 'dropped' => $playing]);
    rummy_late_totals($room);
    rummy_log($room, $player['name'] . ' joined late and plays from the next deal.');
}
/** At the next deal latecomers become ordinary players, who win or pay play points like everyone else. */
function rummy_late_deal_in(array &$room, array $accountIds): void {
    rummy_late_totals($room);
    foreach ($room['players'] as &$p) {
        if (empty($p['late'])) continue;
        unset($p['late']);
        if (in_array($p['id'], $accountIds, true)) $room['game']['participants'][] = $p['id'];
        rummy_log($room, $p['name'] . ' starts with ' . $p['total'] . ' points, the highest total at the table.');
    }
}
