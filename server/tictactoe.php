<?php
declare(strict_types=1);

// Tic Tac Toe. play: cells (9 of '', 'X', 'O', row by row) and marks (player id => mark). The opener plays X and alternates.
const TICTACTOE_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function tictactoe_start(array &$room): void {
    $room['turn'] = ($room['round'] - 1) % 2;
    $room['play'] = ['cells' => array_fill(0, 9, ''), 'marks' => [$room['players'][$room['turn']]['id'] => 'X', $room['players'][1 - $room['turn']]['id'] => 'O']];
}
function tictactoe_line(array $cells, string $mark): ?array {
    foreach (TICTACTOE_LINES as $line) if ($cells[$line[0]] === $mark && $cells[$line[1]] === $mark && $cells[$line[2]] === $mark) return $line;
    return null;
}
function tictactoe_free(array $cells): array { return array_keys($cells, '', true); }
function tictactoe_move(array &$room, int $i, array $input): void {
    $cell = $input['cell'] ?? null;
    rummy_require(is_int($cell) && $cell >= 0 && $cell <= 8, 'Choose a square on the board.');
    rummy_require($room['play']['cells'][$cell] === '', 'That square is taken. Choose an empty one.');
    $mark = $room['play']['marks'][$room['players'][$i]['id']];
    $room['play']['cells'][$cell] = $mark; $room['play']['last'] = $cell;
    $line = tictactoe_line($room['play']['cells'], $mark);
    if ($line !== null) game_finish($room, $i, 'line', ['line' => $line]);
    elseif (!tictactoe_free($room['play']['cells'])) game_finish($room, null, 'draw');
    else game_next($room);
}
function tictactoe_tick(array &$room): void {
    $player = $room['players'][$room['turn']]; $cells = $room['play']['cells']; $free = tictactoe_free($cells);
    $cell = $player['bot'] ? tictactoe_choice($cells, $room['play']['marks'][$player['id']], $player['level'] ?? 'medium') : $free[random_int(0, count($free) - 1)];
    tictactoe_move($room, $room['turn'], ['cell' => $cell]);
}
function tictactoe_left(array &$room, int $i): void { game_finish($room, 1 - $i, 'left'); }
function tictactoe_public(array $room, int $i): array { return $room['play'] + ['last' => null]; }

/** Easy plays anywhere, medium wins or blocks when it can, hard never loses. */
function tictactoe_choice(array $cells, string $mark, string $level): int {
    $free = tictactoe_free($cells); $other = $mark === 'X' ? 'O' : 'X';
    if ($level === 'hard') {
        $best = []; $top = -99;
        foreach ($free as $cell) {
            $next = $cells; $next[$cell] = $mark; $score = -tictactoe_score($next, $other, $mark);
            if ($score > $top) { $top = $score; $best = []; }
            if ($score === $top) $best[] = $cell;
        }
        return $best[random_int(0, count($best) - 1)];
    }
    if ($level === 'medium') foreach ([$mark, $other] as $who) foreach ($free as $cell) {
        $next = $cells; $next[$cell] = $who;
        if (tictactoe_line($next, $who) !== null) return $cell;
    }
    return $free[random_int(0, count($free) - 1)];
}
/** How good the board is for $mark, who moves next: quicker wins score higher. */
function tictactoe_score(array $cells, string $mark, string $other): int {
    static $known = [];
    $key = implode(',', $cells) . $mark;
    if (isset($known[$key])) return $known[$key];
    $free = tictactoe_free($cells);
    if (tictactoe_line($cells, $other) !== null) return $known[$key] = -1 - count($free);
    if (!$free) return $known[$key] = 0;
    $top = -99;
    foreach ($free as $cell) { $next = $cells; $next[$cell] = $mark; $top = max($top, -tictactoe_score($next, $other, $mark)); }
    return $known[$key] = $top;
}
