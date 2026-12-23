<?php
declare(strict_types=1);

/**
 * Practice bots at three levels. A bot sees only its own hand, the wild rank,
 * the open pile and which cards players picked up from it this round (public at
 * the table). Never the stock order or another player's hand.
 *
 * easy:   always draws from the closed deck; discards its highest card that is
 *         not in a pure sequence, even if that breaks a set or sequence.
 * medium: picks up the open card when it fits a group; discards its highest
 *         ungrouped card.
 * hard:   medium, plus keeps cards that are close to groups, avoids discarding
 *         what the next player has been collecting, and drops a hopeless hand
 *         on its first turn (20 instead of up to 80).
 * Every level declares as soon as its hand is valid.
 */
const RUMMY_BOT_LEVELS = ['easy', 'medium', 'hard'];

function rummy_bot_level(array $player): string {
    $level = $player['level'] ?? 'medium';
    return in_array($level, RUMMY_BOT_LEVELS, true) ? $level : 'medium';
}

/** The bot whose turn it is plays its whole turn: maybe drop, then draw, then declare or discard. */
function rummy_bot_turn(array &$room): void {
    $i = $room['turn']; $bot = $room['players'][$i]; $id = $bot['id'];
    $level = rummy_bot_level($bot); $wild = $room['wildRank'];
    if ($room['phase'] === 'draw') {
        if ($level === 'hard' && $bot['turns'] === 0 && rummy_bot_should_drop($bot['hand'], $wild)) { rummy_drop($room, $id); return; }
        $open = $level !== 'easy' && rummy_bot_wants_open($room, $bot['hand']);
        rummy_draw($room, $id, $open ? 'discard' : 'stock');
    }
    $hand = $room['players'][$i]['hand'];
    $eligible = array_values(array_filter($hand, fn($c) => $c['id'] !== $room['drawnOpen']));
    $arranged = rummy_analyze($hand, $wild);
    // At most one loose card means a valid 13-card finish may exist: try each discard.
    if (count($arranged['loose']) <= 1) {
        $tries = $eligible;
        usort($tries, fn($a, $b) => (int)in_array($b['id'], $arranged['loose'], true) <=> (int)in_array($a['id'], $arranged['loose'], true));
        foreach ($tries as $candidate) {
            $rest = array_values(array_filter($hand, fn($c) => $c['id'] !== $candidate['id']));
            if (rummy_analyze($rest, $wild)['valid']) { rummy_declare($room, $id, $candidate['id']); return; }
        }
    }
    rummy_discard($room, $id, rummy_bot_discard($room, $i, $eligible, $arranged, $level));
}

/** Take the open card only if it is pickable, lands in a group, and does not add deadwood. */
function rummy_bot_wants_open(array $room, array $hand): bool {
    $top = $room['discard'] ? $room['discard'][count($room['discard']) - 1] : null;
    if (!$top || rummy_wild($top, $room['wildRank'])) return false;
    $with = rummy_analyze([...$hand, $top], $room['wildRank']);
    $grouped = false;
    foreach ($with['groups'] as $group) if (in_array($top['id'], $group['ids'], true)) { $grouped = true; break; }
    return $grouped && $with['deadwood'] <= rummy_analyze($hand, $room['wildRank'])['deadwood'];
}

/** Choose the discard for this level from the cards the bot may discard. */
function rummy_bot_discard(array $room, int $i, array $eligible, array $arranged, string $level): string {
    $wild = $room['wildRank'];
    $points = fn(array $c) => rummy_points($c, $wild);
    if ($level === 'easy') {
        $pure = [];
        foreach ($arranged['groups'] as $group) if ($group['type'] === 'pure') foreach ($group['ids'] as $cid) $pure[$cid] = true;
        $pool = array_values(array_filter($eligible, fn($c) => !isset($pure[$c['id']]) && !rummy_wild($c, $wild))) ?: $eligible;
        usort($pool, fn($a, $b) => $points($b) <=> $points($a));
        return $pool[0]['id'];
    }
    $loose = array_flip($arranged['loose']);
    if ($level === 'medium') {
        $pool = $eligible;
        usort($pool, fn($a, $b) => ((int)isset($loose[$b['id']]) <=> (int)isset($loose[$a['id']])) ?: ($points($b) <=> $points($a)));
        return $pool[0]['id'];
    }
    // Hard: score ungrouped, non-wild cards; keep partial groups, starve the next player.
    $hand = $room['players'][$i]['hand'];
    $pool = array_values(array_filter($eligible, fn($c) => isset($loose[$c['id']]) && !rummy_wild($c, $wild)))
        ?: array_values(array_filter($eligible, fn($c) => !rummy_wild($c, $wild))) ?: $eligible;
    $wanted = rummy_bot_next_pickups($room, $i);
    $best = null; $bestScore = null;
    foreach ($pool as $card) {
        $score = $points($card) - 4 * rummy_bot_connectors($card, $hand, $wild);
        foreach ($wanted as $picked) if (rummy_bot_related($card, $picked)) $score -= 6;
        if ($bestScore === null || $score > $bestScore) { $best = $card; $bestScore = $score; }
    }
    return $best['id'];
}

/** Same rank, or same suit within two ranks (aces count high and low), ignoring wild cards. */
function rummy_bot_related(array $a, array $b): bool {
    if ($a['suit'] === 'J' || $b['suit'] === 'J') return false;
    if ($a['rank'] === $b['rank']) return true;
    if ($a['suit'] !== $b['suit']) return false;
    $gap = abs($a['rank'] - $b['rank']);
    if ($a['rank'] === 1 || $b['rank'] === 1) $gap = min($gap, abs(($a['rank'] === 1 ? 14 : $a['rank']) - ($b['rank'] === 1 ? 14 : $b['rank'])));
    return $gap >= 1 && $gap <= 2;
}
function rummy_bot_connectors(array $card, array $hand, int $wild): int {
    $count = 0;
    foreach ($hand as $other) if ($other['id'] !== $card['id'] && !rummy_wild($other, $wild) && rummy_bot_related($card, $other)) $count++;
    return $count;
}
/** Open-pile cards the next player still in the round picked up this round: public at the table. */
function rummy_bot_next_pickups(array $room, int $i): array {
    $n = count($room['players']);
    for ($step = 1; $step < $n; $step++) {
        $next = $room['players'][($i + $step) % $n];
        if (!$next['dropped']) return array_values(array_map(fn($p) => $p['card'], array_filter($room['pickups'] ?? [], fn($p) => $p['id'] === $next['id'])));
    }
    return [];
}
/** Hard bots fold a first-turn hand with no pure sequence, under two jokers and under two sequence starts, worth 60+. */
function rummy_bot_should_drop(array $hand, int $wild): bool {
    $result = rummy_analyze($hand, $wild);
    foreach ($result['groups'] as $group) if ($group['type'] === 'pure') return false;
    if (count(array_filter($hand, fn($c) => rummy_wild($c, $wild))) >= 2) return false;
    $natural = array_values(array_filter($hand, fn($c) => !rummy_wild($c, $wild)));
    $starts = 0;
    foreach ($natural as $x => $a) foreach (array_slice($natural, $x + 1) as $b) if ($a['suit'] === $b['suit'] && rummy_bot_related($a, $b)) $starts++;
    return $starts < 2 && $result['penalty'] >= 60;
}
