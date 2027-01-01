<?php
declare(strict_types=1);

/**
 * Tambola (Housie). play: tickets (player id => three rows of nine, 0 for an empty place), called (numbers in order),
 * wins (prize => at: how many numbers were called, ids, names), blocked (player id => no claims until more are called)
 * and last (the latest claim). The next number is drawn when it is called, so nothing in the saved state gives it away.
 */
const TAMBOLA_PRIZES = ['five' => 'Early Five', 'top' => 'Top Line', 'middle' => 'Middle Line', 'bottom' => 'Bottom Line', 'house' => 'Full House'];
const TAMBOLA_CALL_MS = 6000;
/** Once all 90 are out, the time left to claim. */
const TAMBOLA_LAST_MS = 20000;
/** After a prize is won, at least this long before the next number: another player may share it. */
const TAMBOLA_SHARE_MS = 4000;
/** How many numbers late a bot notices. */
const TAMBOLA_BOT_LAG = ['easy' => 4, 'medium' => 2, 'hard' => 0];

function tambola_start(array &$room): void {
    $room['turn'] = 0; $room['play'] = ['tickets' => [], 'called' => [], 'wins' => [], 'blocked' => [], 'last' => null];
    foreach ($room['players'] as $p) $room['play']['tickets'][$p['id']] = tambola_ticket();
    $room['deadline'] = rummy_now() + TAMBOLA_CALL_MS;
}
/** Fifteen numbers: five in each row, one to three in each column (1–9, 10–19 … 80–90), smallest at the top. */
function tambola_ticket(): array {
    do {
        // One number in every column, then six more where there is room.
        $counts = array_fill(0, 9, 1);
        for ($left = 6; $left > 0;) { $c = random_int(0, 8); if ($counts[$c] < 3) { $counts[$c]++; $left--; } }
        $rows = [[], [], []]; $fits = true;
        // Fullest columns first; each takes the emptiest rows.
        $order = range(0, 8); usort($order, fn($a, $b) => $counts[$b] <=> $counts[$a] ?: random_int(0, 1) * 2 - 1);
        foreach ($order as $c) {
            $free = [0, 1, 2]; usort($free, fn($a, $b) => count($rows[$a]) <=> count($rows[$b]) ?: random_int(0, 1) * 2 - 1);
            foreach (array_slice($free, 0, $counts[$c]) as $r) $rows[$r][] = $c;
        }
        foreach ($rows as $row) $fits = $fits && count($row) === 5;
    } while (!$fits);
    $ticket = array_fill(0, 3, array_fill(0, 9, 0));
    foreach ($counts as $c => $count) {
        $numbers = [];
        while (count($numbers) < $count) $numbers[random_int($c === 0 ? 1 : $c * 10, $c === 8 ? 90 : $c * 10 + 9)] = true;
        $numbers = array_keys($numbers); sort($numbers);
        foreach ([0, 1, 2] as $r) if (in_array($c, $rows[$r], true)) $ticket[$r][$c] = array_shift($numbers);
    }
    return $ticket;
}
/** How many more numbers a ticket needs for a prize. */
function tambola_missing(array $ticket, string $prize, array $called): int {
    $left = fn(array $row) => count(array_diff(array_filter($row), $called));
    return match ($prize) {
        'top' => $left($ticket[0]), 'middle' => $left($ticket[1]), 'bottom' => $left($ticket[2]),
        'five' => max(0, $left(array_merge(...$ticket)) - 10), 'house' => $left(array_merge(...$ticket)),
    };
}
/** Still to be won, or won since the latest number by someone else: then it is shared. */
function tambola_open(array $play, string $prize, string $id): bool {
    $win = $play['wins'][$prize] ?? null;
    return $win === null || ($win['at'] === count($play['called']) && !in_array($id, $win['ids'], true));
}
function tambola_move(array &$room, int $i, array $input): void {
    $prize = $input['claim'] ?? null; $player = $room['players'][$i]; $play = &$room['play']; $count = count($play['called']);
    rummy_require(is_string($prize) && isset(TAMBOLA_PRIZES[$prize]), 'Choose a prize to claim.');
    rummy_require(tambola_open($play, $prize, $player['id']), TAMBOLA_PRIZES[$prize] . ' is already won.');
    rummy_require(($play['blocked'][$player['id']] ?? -1) < $count, 'Wait for the next number before you claim again.');
    if (tambola_missing($play['tickets'][$player['id']], $prize, $play['called']) > 0) {
        // Saved, not refused: a wrong claim is announced, and costs the chance to claim on this number.
        $play['blocked'][$player['id']] = $count; $play['last'] = ['what' => 'wrong', 'id' => $player['id'], 'name' => $player['name'], 'prize' => $prize];
        $room['version']++; $room['updatedAt'] = rummy_now(); return;
    }
    tambola_win($room, $player, $prize);
    $room['deadline'] = max($room['deadline'], rummy_now() + TAMBOLA_SHARE_MS);
}
function tambola_win(array &$room, array $player, string $prize): void {
    $play = &$room['play']; $play['wins'][$prize] ??= ['at' => count($play['called']), 'ids' => [], 'names' => []];
    $play['wins'][$prize]['ids'][] = $player['id']; $play['wins'][$prize]['names'][] = $player['name'];
    $play['last'] = ['what' => 'won', 'id' => $player['id'], 'name' => $player['name'], 'prize' => $prize];
    rummy_log($room, $player['name'] . ' won ' . TAMBOLA_PRIZES[$prize] . '.');
}
/** Time for the next number. Bots claim first; a Full House ends the game once others had the chance to share it. */
function tambola_tick(array &$room): void {
    $play = &$room['play'];
    // Once all the numbers are out, even a slow bot has seen them.
    $lag = fn($p) => count($play['called']) === 90 ? 0 : TAMBOLA_BOT_LAG[$p['level'] ?? 'medium'];
    foreach ($room['players'] as $p) if ($p['bot']) {
        $seen = array_slice($play['called'], 0, max(0, count($play['called']) - $lag($p)));
        foreach (array_keys(TAMBOLA_PRIZES) as $prize) if (tambola_open($play, $prize, $p['id']) && tambola_missing($play['tickets'][$p['id']], $prize, $seen) === 0) tambola_win($room, $p, $prize);
    }
    if (isset($play['wins']['house'])) {
        $winners = array_values(array_filter($play['wins']['house']['ids'], fn($id) => rummy_find($room, $id) !== null));
        game_finish($room, $winners ? rummy_find($room, $winners[0]) : null, 'house', ['winners' => $winners, 'names' => $play['wins']['house']['names']]); return;
    }
    $left = array_values(array_diff(range(1, 90), $play['called']));
    if (!$left) { game_finish($room, null, 'unclaimed'); return; }
    $play['called'][] = $left[random_int(0, count($left) - 1)];
    $room['deadline'] = rummy_now() + (count($left) === 1 ? TAMBOLA_LAST_MS : TAMBOLA_CALL_MS);
    $room['version']++; $room['updatedAt'] = rummy_now();
}
/** Prizes already won stay won. The last player left wins the game. */
function tambola_left(array &$room, int $i): void {
    unset($room['play']['tickets'][$room['players'][$i]['id']], $room['play']['blocked'][$room['players'][$i]['id']]);
    if (count($room['players']) === 2) game_finish($room, 1 - $i, 'left');
}
/** Only your own ticket; everyone sees the numbers and the prizes. */
function tambola_public(array $room, int $i): array {
    $play = $room['play']; $id = $room['players'][$i]['id'];
    return ['ticket' => $play['tickets'][$id] ?? null, 'called' => $play['called'], 'wins' => (object)$play['wins'], 'last' => $play['last'],
        'open' => $room['status'] === 'playing' ? array_values(array_filter(array_keys(TAMBOLA_PRIZES), fn($prize) => tambola_open($play, $prize, $id))) : [],
        'waiting' => ($play['blocked'][$id] ?? -1) >= count($play['called'])];
}
