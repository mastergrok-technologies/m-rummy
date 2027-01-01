<?php
declare(strict_types=1);

/**
 * Ludo. play: colors (player id => 0–3), tokens (player id => four places), dice (the roll still to be moved, or null),
 * sixes in a row, rolls (player id => their latest roll) and last (what just happened).
 * A place counts from the player's own start: -1 in the yard, 0–50 on the shared track, 51–55 on the home path, 56 home.
 */
const LUDO_YARD = -1;
const LUDO_TRACK_END = 50;
const LUDO_HOME = 56;
const LUDO_SAFE = [0, 8, 13, 21, 26, 34, 39, 47]; // The four starts and the four stars.

function ludo_start(array &$room): void {
    $room['turn'] = ($room['round'] - 1) % count($room['players']); $room['phase'] = 'roll';
    $colors = count($room['players']) === 2 ? [0, 2] : [0, 1, 2, 3]; // Two players sit opposite each other.
    $room['play'] = ['colors' => [], 'tokens' => [], 'dice' => null, 'sixes' => 0, 'rolls' => [], 'last' => null];
    foreach ($room['players'] as $i => $p) { $room['play']['colors'][$p['id']] = $colors[$i]; $room['play']['tokens'][$p['id']] = array_fill(0, 4, LUDO_YARD); }
}
/** The shared square a place stands on, or null in the yard, on the home path and at home. */
function ludo_square(int $color, int $place): ?int { return $place < 0 || $place > LUDO_TRACK_END ? null : ($color * 13 + $place) % 52; }
/** Where a token lands with this roll, or null when it cannot move. Home needs the exact number. */
function ludo_target(int $place, int $dice): ?int {
    if ($place === LUDO_YARD) return $dice === 6 ? 0 : null;
    return $place + $dice <= LUDO_HOME ? $place + $dice : null;
}
/** The tokens that can move, as numbers 0–3. */
function ludo_moves(array $tokens, int $dice): array { return array_keys(array_filter($tokens, fn($place) => ludo_target($place, $dice) !== null)); }
function ludo_move(array &$room, int $i, array $input): void {
    if (($input['roll'] ?? null) === true) {
        rummy_require($room['phase'] === 'roll', 'Choose a token to move first.');
        ludo_roll($room, $i, random_int(1, 6)); return;
    }
    rummy_require($room['phase'] === 'move', 'Roll the dice first.');
    $token = $input['token'] ?? null;
    rummy_require(is_int($token) && in_array($token, ludo_moves($room['play']['tokens'][$room['players'][$i]['id']], $room['play']['dice']), true), 'That token cannot move with this roll.');
    ludo_advance($room, $i, $token);
}
function ludo_roll(array &$room, int $i, int $dice): void {
    $id = $room['players'][$i]['id']; $play = &$room['play'];
    $play['rolls'][$id] = $dice; $play['sixes'] = $dice === 6 ? $play['sixes'] + 1 : 0;
    if ($play['sixes'] === 3) { ludo_pass($room, $id, $dice, 'sixes'); return; }
    $moves = ludo_moves($play['tokens'][$id], $dice);
    if (!$moves) { ludo_pass($room, $id, $dice, 'none'); return; }
    $play['dice'] = $dice; $room['phase'] = 'move';
    // Nothing to choose: the only token, or any one of several standing together.
    if (count(array_unique(array_map(fn($token) => $play['tokens'][$id][$token], $moves))) === 1) { ludo_advance($room, $i, $moves[0]); return; }
    game_clock($room); $room['version']++; $room['updatedAt'] = rummy_now();
}
function ludo_pass(array &$room, string $id, int $dice, string $what): void {
    $room['play']['last'] = ['id' => $id, 'dice' => $dice, 'what' => $what]; ludo_next($room);
}
function ludo_next(array &$room): void { $room['play']['dice'] = null; $room['play']['sixes'] = 0; $room['phase'] = 'roll'; game_next($room); }
function ludo_advance(array &$room, int $i, int $token): void {
    $play = &$room['play']; $id = $room['players'][$i]['id']; $dice = $play['dice'];
    $from = $play['tokens'][$id][$token]; $to = ludo_target($from, $dice); $play['tokens'][$id][$token] = $to;
    $hit = ludo_hit($play, $id, $to);
    foreach ($hit as [$other, $theirs]) $play['tokens'][$other][$theirs] = LUDO_YARD;
    $play['last'] = ['id' => $id, 'dice' => $dice, 'what' => $hit ? 'hit' : ($to === LUDO_HOME ? 'home' : ($from === LUDO_YARD ? 'out' : 'move')), 'token' => $token] + ($hit ? ['hit' => array_values(array_unique(array_column($hit, 0)))] : []);
    if (array_sum($play['tokens'][$id]) === 4 * LUDO_HOME) { $play['dice'] = null; game_finish($room, $i, 'home'); return; }
    if ($dice !== 6 && !$hit && $to !== LUDO_HOME) { ludo_next($room); return; }
    // A six, a capture or a token home: the same player rolls again.
    $play['dice'] = null; $room['phase'] = 'roll'; game_clock($room); $room['version']++; $room['updatedAt'] = rummy_now();
}
/** Other players' tokens sent back by landing on this place: [player id, token]. Nobody is sent back from a safe square. */
function ludo_hit(array $play, string $id, int $place): array {
    $square = ludo_square($play['colors'][$id], $place); $hit = [];
    if ($square === null || in_array($square, LUDO_SAFE, true)) return [];
    foreach ($play['tokens'] as $other => $tokens) if ((string)$other !== $id) foreach ($tokens as $token => $theirs) if (ludo_square($play['colors'][$other], $theirs) === $square) $hit[] = [(string)$other, $token];
    return $hit;
}
/** One roll, and its move, for a bot or a player whose time ran out. */
function ludo_tick(array &$room): void {
    $i = $room['turn']; $player = $room['players'][$i];
    if ($room['phase'] === 'roll') ludo_roll($room, $i, random_int(1, 6));
    // Still this player's choice to make (not a new roll after a six).
    if ($room['status'] === 'playing' && $room['phase'] === 'move' && $room['turn'] === $i) ludo_advance($room, $i, ludo_choice($room['play'], $player['id'], $player['level'] ?? 'medium'));
}
/** Someone is leaving: their tokens go with them, and the last player left wins. */
function ludo_left(array &$room, int $i): void {
    $id = $room['players'][$i]['id'];
    unset($room['play']['tokens'][$id], $room['play']['colors'][$id], $room['play']['rolls'][$id]);
    if (($room['play']['last']['id'] ?? null) === $id) $room['play']['last'] = null;
    if (count($room['players']) === 2) { game_finish($room, 1 - $i, 'left'); return; }
    if ($room['turn'] === $i) ludo_next($room);
}
/** Nothing in Ludo is hidden. 'moves': the tokens the player to move can choose from. */
function ludo_public(array $room, int $i): array {
    $play = $room['play']; $id = $room['players'][$room['turn']]['id'] ?? '';
    return $play + ['moves' => $room['status'] === 'playing' && $room['phase'] === 'move' ? ludo_moves($play['tokens'][$id], $play['dice']) : []];
}
/** Easy moves anything. Medium captures, gets home and brings tokens out. Hard also keeps away from tokens that could catch it. */
function ludo_choice(array $play, string $id, string $level): int {
    $moves = ludo_moves($play['tokens'][$id], $play['dice']);
    if ($level === 'easy') return $moves[random_int(0, count($moves) - 1)];
    $best = $moves[0]; $top = -INF;
    foreach ($moves as $token) {
        $from = $play['tokens'][$id][$token]; $to = ludo_target($from, $play['dice']); $score = $to / 10;
        foreach (ludo_hit($play, $id, $to) as [$other, $theirs]) $score += 50 + $play['tokens'][$other][$theirs];
        if ($to === LUDO_HOME) $score += 40;
        if ($from === LUDO_YARD) $score += 30;
        if ($from <= LUDO_TRACK_END && $to > LUDO_TRACK_END) $score += 15;
        if ($level === 'hard') $score += ludo_danger($play, $id, $from) * ($from + 10) / 3 - ludo_danger($play, $id, $to) * ($to + 10) / 3;
        if ($score > $top) { $top = $score; $best = $token; }
    }
    return $best;
}
/** How many tokens of other players stand one to six squares behind this place. */
function ludo_danger(array $play, string $id, int $place): int {
    $square = ludo_square($play['colors'][$id], $place); $count = 0;
    if ($square === null || in_array($square, LUDO_SAFE, true)) return 0;
    foreach ($play['tokens'] as $other => $tokens) if ((string)$other !== $id) foreach ($tokens as $theirs) {
        $at = ludo_square($play['colors'][$other], $theirs); if ($at === null) continue;
        $gap = ($square - $at + 52) % 52;
        if ($gap >= 1 && $gap <= 6 && $theirs + $gap <= LUDO_TRACK_END) $count++;
    }
    return $count;
}
