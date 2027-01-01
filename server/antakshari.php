<?php
declare(strict_types=1);

/**
 * Antakshari, sung on voice or in one room. play: letter (to sing from), turns and songs
 * (player id => how many taken, how many counted), names (also of players who left), next (the letter the song being judged
 * ended on), votes (player id => whether it counts) and news (the latest results, newest last).
 * Phases: sing (the singer's turn) and vote (everyone else; nobody's turn, see game_turnless).
 */
const ANTAKSHARI_TURNS = 3;
const ANTAKSHARI_LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWYZ'; // Without Q and X.
const ANTAKSHARI_START = 'ABCDGHJKLMNPRST';
const ANTAKSHARI_SING_MS = 90000;
const ANTAKSHARI_VOTE_MS = 20000;
const ANTAKSHARI_NEWS = 40;

function antakshari_start(array &$room): void {
    $ids = array_column($room['players'], 'id');
    $room['play'] = ['letter' => ANTAKSHARI_START[random_int(0, strlen(ANTAKSHARI_START) - 1)], 'turns' => array_fill_keys($ids, 0), 'songs' => array_fill_keys($ids, 0), 'names' => array_combine($ids, array_column($room['players'], 'name')), 'next' => null, 'votes' => [], 'news' => []];
    $room['phase'] = 'sing'; $room['turn'] = ($room['round'] - 1) % count($ids);
}
/** The singer's time. Longer than a turn elsewhere, but short for a player who is away. */
function antakshari_clock(array &$room): void {
    game_clock($room);
    if (($room['players'][$room['turn']]['missed'] ?? 0) < GAME_MISSES) $room['deadline'] = rummy_now() + ANTAKSHARI_SING_MS;
}
/** Votes come from everyone but the singer, at the same moment. */
function antakshari_free(array $input): bool { return isset($input['vote']); }
function antakshari_move(array &$room, int $i, array $input): void {
    $play = &$room['play']; $id = $room['players'][$i]['id'];
    if (isset($input['vote'])) {
        rummy_require(is_bool($input['vote']), 'Say whether the song counts.');
        if ($room['phase'] !== 'vote') return; // Just too late: it is decided already.
        rummy_require($room['turn'] !== $i, 'The others decide about your song.');
        $play['votes'][$id] = $input['vote']; $room['version']++; $room['updatedAt'] = rummy_now(); antakshari_judge($room); return;
    }
    rummy_require($room['phase'] === 'sing', 'The others are voting on your song.');
    if (!empty($input['pass'])) { antakshari_next($room, 'pass'); return; }
    $letter = $input['letter'] ?? null;
    rummy_require(is_string($letter) && strlen($letter) === 1 && str_contains(ANTAKSHARI_LETTERS, $letter), 'Choose the letter your song ended on.');
    $play['next'] = $letter; $play['votes'] = []; $room['phase'] = 'vote'; $room['deadline'] = rummy_now() + ANTAKSHARI_VOTE_MS; $room['version']++; $room['updatedAt'] = rummy_now();
}
/** Decided once more votes cannot change it. Equal votes are in the singer's favour. $gone: a voter who is just leaving. */
function antakshari_judge(array &$room, bool $late = false, int $gone = 0): void {
    $votes = $room['play']['votes']; $yes = count(array_filter($votes)); $no = count($votes) - $yes; $voters = count($room['players']) - 1 - $gone;
    if ($no * 2 > $voters || ($late && $no > $yes)) antakshari_next($room, 'no');
    elseif ($yes * 2 >= $voters || $late) antakshari_next($room, 'song');
}
/** What became of the turn: song (counted), no (voted down), pass, or late. Only a song that counts changes the letter. */
function antakshari_next(array &$room, string $what): void {
    $play = &$room['play']; $player = $room['players'][$room['turn']]; $id = $player['id']; $yes = count(array_filter($play['votes'])); $from = $play['letter'];
    $play['turns'][$id]++; if ($what === 'song') { $play['songs'][$id]++; $play['letter'] = $play['next']; }
    $play['news'][] = ['what' => $what, 'id' => $id, 'name' => $player['name'], 'from' => $from, 'to' => $what === 'song' ? $play['next'] : null, 'yes' => $yes, 'no' => count($play['votes']) - $yes];
    $play['news'] = array_slice($play['news'], -ANTAKSHARI_NEWS); antakshari_turn($room, ($room['turn'] + 1) % count($room['players']));
}
/** The turn of the first player from seat $i on who still has one, or the end. */
function antakshari_turn(array &$room, int $i): void {
    $play = &$room['play']; $play['next'] = null; $play['votes'] = []; $n = count($room['players']);
    for ($k = 0; $k < $n; $k++) {
        $seat = ($i + $k) % $n; if ($play['turns'][$room['players'][$seat]['id']] >= ANTAKSHARI_TURNS) continue;
        $room['turn'] = $seat; $room['phase'] = 'sing'; antakshari_clock($room); $room['version']++; $room['updatedAt'] = rummy_now(); return;
    }
    $songs = array_intersect_key($play['songs'], array_flip(array_column($room['players'], 'id'))); $top = max($songs);
    if ($top < 1) { game_finish($room, null, 'nobody', ['winners' => [], 'names' => []]); return; }
    $seats = array_keys(array_filter($room['players'], fn($p) => $songs[$p['id']] === $top));
    foreach (array_slice($seats, 1) as $seat) $room['players'][$seat]['total']++;
    game_finish($room, $seats[0], 'songs', ['winners' => array_map(fn($seat) => $room['players'][$seat]['id'], $seats), 'names' => array_map(fn($seat) => $room['players'][$seat]['name'], $seats)]);
}
function antakshari_tick(array &$room): void { if ($room['phase'] === 'vote') antakshari_judge($room, true); else antakshari_next($room, 'late'); }
/** The last singer left wins. Otherwise a singer who leaves hands on the letter, and a voter's vote goes too. */
function antakshari_left(array &$room, int $i): void {
    $id = $room['players'][$i]['id']; unset($room['play']['votes'][$id]);
    if (count($room['players']) === 2) { game_finish($room, 1 - $i, 'left'); return; }
    $room['play']['turns'][$id] = ANTAKSHARI_TURNS; $room['play']['songs'][$id] = -1; // No more turns, and no win.
    if ($room['turn'] === $i) { antakshari_turn($room, ($i + 1) % count($room['players'])); return; }
    if ($room['phase'] === 'vote') antakshari_judge($room, false, 1);
}
function antakshari_public(array $room, int $i): array {
    $play = $room['play'];
    return ['letter' => $play['letter'], 'next' => $play['next'], 'singer' => $room['status'] === 'playing' ? $room['players'][$room['turn']]['id'] : null, 'turns' => (object)$play['turns'], 'songs' => (object)$play['songs'], 'of' => ANTAKSHARI_TURNS, 'votes' => (object)$play['votes'], 'news' => $play['news']];
}
