<?php
declare(strict_types=1);

// Points rummy: after a valid declaration, everyone still in the round gets time to group their own cards.
// The room stays 'playing' in the 'arrange' phase until all have submitted or the time is up. Loaded by game.php.
const RUMMY_ARRANGE_MS = 60000;

/** What a hand costs as its owner grouped it. Melds count only beside a pure sequence, and all of them only with a second sequence. */
function rummy_grouped_penalty(array $hand, mixed $groups, int $wild): int {
    $cards = array_column($hand, null, 'id'); $points = fn(array $list) => array_sum(array_map(fn($c) => rummy_points($c, $wild), $list));
    rummy_require(is_array($groups) && count($groups) <= 13, 'Group your cards, then submit them.');
    $total = $points($hand); $pure = 0; $sequences = 0; $saved = 0; $savedPure = 0;
    $count = function(array $group) use (&$pure, &$sequences, &$saved, &$savedPure, $points, $wild): void {
        $type = rummy_meld($group, $wild);
        if (!$type) return;
        $saved += $points($group);
        if ($type !== 'set') $sequences++;
        if ($type === 'pure') { $pure++; $savedPure += $points($group); }
    };
    foreach ($groups as $ids) {
        $group = [];
        foreach (is_array($ids) ? $ids : [null] as $id) {
            rummy_require(is_string($id) && isset($cards[$id]), 'Group only the cards in your hand.');
            $group[] = $cards[$id]; unset($cards[$id]);
        }
        $count($group);
    }
    // The cards left ungrouped lie together on the table, so they count when they make a set or sequence.
    $count(array_values($cards));
    return min(80, $total - ($pure ? ($sequences >= 2 ? $saved : $savedPure) : 0));
}
/** Players whose arrangement the table still waits for. */
function rummy_arranging(array $room): array {
    if ($room['status'] !== 'playing' || $room['phase'] !== 'arrange') return [];
    return array_values(array_filter(array_column($room['players'], 'id'), function($id) use ($room) {
        $p = $room['players'][rummy_find($room, $id)];
        return !$p['bot'] && !$p['dropped'] && empty($p['spectator']) && $id !== $room['showdown']['id'] && !isset($room['showdown']['penalties'][$id]);
    }));
}
function rummy_showdown(array &$room, int $winner, array $groups): void {
    $room['showdown'] = ['id' => $room['players'][$winner]['id'], 'groups' => $groups, 'penalties' => []];
    $room['phase'] = 'arrange'; $room['drawnOpen'] = null; $room['deadline'] = rummy_now() + RUMMY_ARRANGE_MS;
    if (!rummy_arranging($room)) { rummy_showdown_end($room); return; }
    rummy_log($room, $room['players'][$winner]['name'] . ' declared. Everyone else: arrange your cards and submit them.');
}
function rummy_submit(array &$room, string $id, mixed $groups): void {
    rummy_require(in_array($id, rummy_arranging($room), true), 'There is nothing to submit now.');
    $p = $room['players'][rummy_find($room, $id)];
    $room['showdown']['penalties'][$id] = rummy_grouped_penalty($p['hand'], $groups, $room['wildRank']);
    rummy_log($room, $p['name'] . ' submitted their cards.');
    if (!rummy_arranging($room)) rummy_showdown_end($room);
}
/** Anyone who never submitted (a lost connection, a bot) is scored on their best arrangement. */
function rummy_showdown_end(array &$room): void {
    rummy_finish($room, rummy_find($room, $room['showdown']['id']), $room['showdown']['groups']);
}
/** Who declared and who has submitted; never the cards or anyone's points. */
function rummy_showdown_public(array $room): ?array {
    if ($room['status'] !== 'playing' || $room['phase'] !== 'arrange') return null;
    $id = $room['showdown']['id'];
    return ['id' => $id, 'name' => $room['players'][rummy_find($room, $id)]['name'], 'waiting' => rummy_arranging($room)];
}
/**
 * Leaving during a round counts as a drop; after a declaration it costs your best arrangement instead.
 * The score stays with the round (`left`), so it is still paid when the round ends.
 */
function rummy_walk_out(array &$room, string $id): void {
    $i = rummy_find($room, $id); $p = $room['players'][$i];
    if ($room['phase'] === 'arrange') {
        // The declarer has won: nobody waits for a winner who is gone.
        if ($room['showdown']['id'] === $id) { rummy_showdown_end($room); return; }
        $cost = $p['dropped'] ? $p['penalty'] : $room['showdown']['penalties'][$id] ?? rummy_analyze($p['hand'], $room['wildRank'])['penalty'];
        $room['showdown']['penalties'][$id] = $cost;
        if (!rummy_arranging($room)) { rummy_showdown_end($room); return; }
    } else {
        if (!$p['dropped']) {
            if ($room['turn'] === $i) $room['phase'] = 'draw'; // A card already drawn goes with you.
            rummy_drop($room, $id);
        }
        if ($room['status'] !== 'playing') return;
        $cost = $room['players'][$i]['penalty'];
        // Only bots are left: the round is theirs, so leaving never saves you the points.
        if (!array_filter($room['players'], fn($q) => !$q['bot'] && $q['id'] !== $id)) {
            rummy_finish($room, array_key_first(array_filter($room['players'], fn($q) => !$q['dropped'])), [], 'last-player'); return;
        }
    }
    $room['players'][$i]['total'] += $cost;
    $room['left'][] = ['id' => $id, 'name' => $p['name'], 'penalty' => $cost, 'total' => $room['players'][$i]['total'], 'dropped' => true, 'hand' => $p['hand']];
}
