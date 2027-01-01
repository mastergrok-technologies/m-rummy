<?php
declare(strict_types=1);
require_once __DIR__ . '/rules.php';
require_once __DIR__ . '/bots.php';
require_once __DIR__ . '/voice.php';
require_once __DIR__ . '/showdown.php';
require_once __DIR__ . '/late-join.php';
require_once __DIR__ . '/games.php';
/** Rules the admin page can change (docs/ADMIN.md), with their usual values. */
const RUMMY_RULES = ['turn_seconds' => 60, 'arrange_seconds' => 60, 'signup_points' => 10000, 'daily_bonus' => 100];
/** $saved: the admin's choices, set once for each request. */
function rummy_rule(string $name, ?array $saved = null): int {
    static $own = [];
    if ($saved !== null) $own = $saved;
    return $own[$name] ?? RUMMY_RULES[$name];
}
function rummy_now(): int { return (int) floor(microtime(true) * 1000); }
function rummy_require(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
function rummy_name(mixed $value): string {
    rummy_require(is_string($value), 'Enter your name.');
    $value = preg_replace('/[\x00-\x1f\x7f]/u', '', trim($value));
    rummy_require(is_string($value) && preg_match('//u', $value) === 1, 'Use a valid name.');
    $chars = preg_split('//u', $value, -1, PREG_SPLIT_NO_EMPTY);
    rummy_require(count($chars) >= 2, 'Use a name with at least 2 characters.');
    return implode('', array_slice($chars, 0, 24));
}
function rummy_player(string $id, string $name, bool $bot = false): array {
    return ['id' => $id, 'name' => $name, 'bot' => $bot, 'hand' => [], 'dropped' => false, 'penalty' => 0, 'total' => 0, 'turns' => 0,
        'spectator' => false, 'eliminated' => 0, 'sitOut' => false];
}
/** Points (default), Pool 101/201 and Deals 2/3/6. See docs/GAME_MODES.md. */
const RUMMY_MODES = ['points' => [0], 'pool' => [101, 201], 'deals' => [2, 3, 6]];
function rummy_mode(mixed $mode, mixed $target): array {
    if ($mode === null || $mode === '' || $mode === 'points') return ['points', 0];
    rummy_require(is_string($mode) && array_key_exists($mode, RUMMY_MODES), 'Choose Points, Pool or Deals.');
    if (is_string($target) && preg_match('/^[0-9]{1,3}$/D', $target)) $target = (int)$target;
    rummy_require(is_int($target) && in_array($target, RUMMY_MODES[$mode], true), $mode === 'pool' ? 'Choose Pool 101 or Pool 201.' : 'Choose 2, 3 or 6 deals.');
    return [$mode, $target];
}
function rummy_mode_label(string $mode, int $target): string {
    return $mode === 'pool' ? "Pool $target" : ($mode === 'deals' ? "Deals · $target deals" : 'Points rummy');
}
/** Idempotent defaults for rooms and seats saved before game modes existed. */
function rummy_room_upgrade(array &$room): void {
    $room['mode'] ??= 'points'; $room['target'] ??= 0;
    if (!array_key_exists('game', $room)) $room['game'] = null;
    foreach ($room['players'] as &$p) { $p['spectator'] ??= false; $p['eliminated'] ??= 0; $p['sitOut'] ??= false; } unset($p);
}
/** A pool or deals game has been dealt and has no winner yet. */
function rummy_game_active(array $room): bool {
    return ($room['mode'] ?? 'points') !== 'points' && !empty($room['game']) && empty($room['game']['over']);
}
const RUMMY_DROP_PENALTIES = [20, 40]; // Before your first turn ends, then later. The same in every mode.
function rummy_log(array &$room, string $text): void {
    array_unshift($room['activity'], ['id' => bin2hex(random_bytes(8)), 'text' => $text, 'time' => rummy_now()]);
    $room['activity'] = array_slice($room['activity'], 0, 40);
    $room['updatedAt'] = rummy_now(); $room['version']++;
}
/** What a 13-card hand would cost if the round ended now (0–80). Private to its owner. */
function rummy_hand_value(array $hand, int $wild): ?int {
    return count($hand) === 13 ? rummy_analyze($hand, $wild)['penalty'] : null;
}
/** New tables get five digits. Twelve-character codes from before stay valid until those tables close. */
const RUMMY_CODE_PATTERN = '/^(?:[0-9]{5}|[A-Fa-f0-9]{12})$/D';
function rummy_code(): string {
    return (string)random_int(10000, 99999);
}
/** A code no open table uses and no live invite still names: an old invite must never open somebody else's new table. */
function rummy_free_code(array $store): string {
    $taken = $store['rooms'] ?? [];
    foreach ($store['users'] ?? [] as $user) foreach ($user['tableInvites'] ?? [] as $invite) $taken[$invite['code']] = true;
    do $code = rummy_code(); while (isset($taken[$code]));
    return $code;
}
/** The host's terms for a friends table: how many players it waits for (0: the host deals) and play points per card point (null: the server's). */
function rummy_table_terms(mixed $seats, mixed $value): array {
    $whole = fn(mixed $input, int $min, int $max) => filter_var($input, FILTER_VALIDATE_INT, ['options' => ['min_range' => $min, 'max_range' => $max]]);
    $seats = $seats === null || $seats === '' ? 0 : $whole($seats, 0, 6); $value = $value === null || $value === '' ? null : $whole($value, 1, 100);
    rummy_require($seats !== false && $seats !== 1, 'Choose 2 to 6 players.');
    rummy_require($value !== false, 'Choose a points value from 1 to 100.');
    return ['seats' => $seats, 'value' => $value];
}
function rummy_capacity(array $room): int {
    if (isset($room['kind'])) return GAMES[$room['kind']]['max'];
    return ($room['seats'] ?? 0) ?: 6;
}
function rummy_create(string $id, mixed $name, mixed $password = '', mixed $mode = null, mixed $target = null): array {
    rummy_require(is_string($password) && strlen($password) <= 200, 'Room password is too long.');
    [$mode, $target] = rummy_mode($mode, $target);
    return ['mode' => $mode, 'target' => $target, 'game' => null,
        'code' => rummy_code(), 'host' => $id, 'status' => 'lobby', 'round' => 0, 'version' => 0,
        'createdAt' => rummy_now(), 'updatedAt' => rummy_now(),
        'passwordHash' => $password !== '' ? password_hash(hash('sha256', $password), PASSWORD_DEFAULT) : '',
        'players' => [rummy_player($id, rummy_name($name))], 'activity' => [], 'messages' => [], 'history' => [],
        'stock' => [], 'discard' => [], 'indicator' => null, 'wildRank' => 0, 'turn' => 0, 'phase' => 'draw', 'deadline' => 0,
        'drawnOpen' => null, 'result' => null,
    ];
}
function rummy_find(array $room, string $id): ?int {
    foreach ($room['players'] as $i => $p) if ($p['id'] === $id) return $i;
    return null;
}
/** $invited: the player holds a friend's live invite to this table, which stands in for the password. */
function rummy_join(array &$room, string $id, mixed $name, mixed $password, bool $invited = false): void {
    if (rummy_find($room, $id) !== null) return;
    if (!$invited) {
        rummy_require(is_string($password) && strlen($password) <= 200, 'Incorrect room password.');
        rummy_require(!$room['passwordHash'] || password_verify(hash('sha256', $password), $room['passwordHash']), 'Incorrect room password.');
    }
    $late = rummy_late_open($room);
    rummy_require($late || $room['status'] !== 'playing', 'This round has started. Join after the round ends.');
    rummy_require($late || !rummy_game_active($room), 'A game is in progress at this table. Join after it ends.');
    rummy_require(count($room['players']) < rummy_capacity($room), 'This table is full.');
    $p = rummy_player($id, rummy_name($name));
    if ($late) { rummy_late_seat($room, $p); return; }
    $room['players'][] = $p;
    rummy_log($room, $p['name'] . ' joined the table.');
}
function rummy_bot(array &$room, string $id, mixed $level = 'medium'): void {
    rummy_require(is_string($level) && in_array($level, RUMMY_BOT_LEVELS, true), 'Choose an easy, medium or hard bot.');
    rummy_require($room['host'] === $id, 'Only the host can add practice bots.');
    rummy_require(empty($room['seats']) && empty(GAMES[$room['kind'] ?? '']['people']), 'This table is for friends only, without bots.');
    rummy_require($room['status'] !== 'playing', 'Wait until the round ends.');
    rummy_require(!rummy_game_active($room), 'Add practice bots between games.');
    rummy_require(count($room['players']) < rummy_capacity($room), 'This table is full.');
    $number = 1 + count(array_filter($room['players'], fn($p) => $p['bot']));
    $p = rummy_player('bot-' . bin2hex(random_bytes(8)), "Bot $number", true);
    $p['level'] = $level;
    $room['players'][] = $p; rummy_log($room, $p['name'] . ' joined for practice.');
}
function rummy_start(array &$room, string $id, array $accountIds = [], int $pointValue = 1): void {
    if (isset($room['kind'])) { game_start($room, $id, $accountIds); return; }
    rummy_require($room['host'] === $id, 'Only the host can deal a round.');
    rummy_require($room['status'] !== 'playing', 'A round is already in progress.');
    rummy_require(count($room['players']) >= 2, 'Invite a friend or add a practice bot first.');
    // A Pool host need not wait: friends who come later join the game (late-join.php).
    rummy_require($room['round'] > 0 || ($room['mode'] ?? '') === 'pool' || count($room['players']) >= ($room['seats'] ?? 0), 'The cards are dealt when everyone has joined.');
    $pointValue = $room['value'] ?? $pointValue;
    $mode = $room['mode'] ?? 'points';
    if ($mode !== 'points') {
        rummy_require(empty($room['game']['over']), 'This game is over. Start a new game to play again.');
        if (empty($room['game'])) rummy_game_begin($room, $accountIds, $pointValue);
        rummy_late_deal_in($room, $accountIds);
    }
    // Eliminated pool players and deals players outside a tie watch this deal.
    foreach ($room['players'] as &$p) $p['spectator'] = $mode !== 'points' && ($p['eliminated'] || $p['sitOut']); unset($p);
    rummy_require(count(array_filter($room['players'], fn($p) => !$p['spectator'])) >= 2, 'At least two players must still be in the game.');
    $room['roundId'] = bin2hex(random_bytes(16));
    $room['pickups'] = []; $room['left'] = [];
    $room['rewardParticipants'] = array_values(array_map(fn($p) => $p['id'], array_filter($room['players'], fn($p) => !$p['bot'] && in_array($p['id'], $accountIds, true))));
    $room['pointValue'] = $pointValue;
    $room['pointsSettled'] = false;
    $room['stock'] = rummy_shuffle(rummy_deck()); $room['discard'] = []; $room['indicator'] = array_pop($room['stock']);
    $room['wildRank'] = $room['indicator']['rank'] ?: 1;
    // Spectators count as dropped, so turn order and the last-player rule skip them.
    foreach ($room['players'] as &$p) { $p['hand'] = []; $p['dropped'] = $p['spectator']; $p['penalty'] = 0; $p['turns'] = 0; } unset($p);
    for ($i = 0; $i < 13; $i++) {
        foreach ($room['players'] as &$p) { if (!$p['spectator']) $p['hand'][] = array_pop($room['stock']); }
        unset($p);
    }
    foreach ($room['players'] as &$p) $p['handValue'] = $p['spectator'] ? null : rummy_hand_value($p['hand'], $room['wildRank']); unset($p);
    $room['discard'][] = array_pop($room['stock']); $room['round']++; $room['status'] = 'playing';
    $room['turn'] = ($room['round'] - 1) % count($room['players']);
    while ($room['players'][$room['turn']]['spectator']) $room['turn'] = ($room['turn'] + 1) % count($room['players']);
    $room['phase'] = 'draw'; $room['result'] = null; $room['drawnOpen'] = null;
    $room['deadline'] = rummy_now() + ($room['players'][$room['turn']]['bot'] ? 1800 : rummy_rule('turn_seconds') * 1000);
    if ($mode !== 'points') $room['game']['deal']++;
    $label = $mode === 'points' ? 'Round ' . $room['round'] : ($mode === 'deals' ? 'Deal ' . $room['game']['deal'] . ($room['game']['tiebreak'] ? ' (tie-break)' : ' of ' . $room['target']) : rummy_mode_label($mode, $room['target']) . ' deal ' . $room['game']['deal']);
    rummy_log($room, $label . ' dealt. ' . $room['players'][$room['turn']]['name'] . ' plays first.');
}
function rummy_actor(array $room, string $id, string $phase): int {
    rummy_require($room['status'] === 'playing', 'No round in progress.');
    $p = $room['players'][$room['turn']];
    rummy_require($p['id'] === $id && !$p['dropped'], 'Wait for your turn.');
    rummy_require($room['phase'] === $phase, $phase === 'draw' ? 'Discard a card first.' : 'Draw a card first.');
    return $room['turn'];
}
function rummy_next(array &$room): void {
    do { $room['turn'] = ($room['turn'] + 1) % count($room['players']); } while ($room['players'][$room['turn']]['dropped']);
    $room['phase'] = 'draw'; $room['drawnOpen'] = null;
    $room['deadline'] = rummy_now() + ($room['players'][$room['turn']]['bot'] ? 1800 : rummy_rule('turn_seconds') * 1000);
}
function rummy_draw(array &$room, string $id, mixed $source): void {
    $i = rummy_actor($room, $id, 'draw');
    rummy_require(in_array($source, ['stock', 'discard'], true), 'Choose the closed or open deck.');
    if ($source === 'stock' && !$room['stock']) {
        $top = array_pop($room['discard']); $room['stock'] = rummy_shuffle($room['discard']); $room['discard'] = $top ? [$top] : [];
    }
    rummy_require(count($room[$source]) > 0, 'This deck is empty. Choose the other deck.');
    $top = $room[$source][count($room[$source]) - 1];
    rummy_require($source !== 'discard' || !rummy_wild($top, $room['wildRank']), 'Jokers cannot be picked from the open deck.');
    $card = array_pop($room[$source]); $room['players'][$i]['hand'][] = $card; $room['phase'] = 'discard';
    $room['drawnOpen'] = $source === 'discard' ? $card['id'] : null;
    // Open-pile pickups are public at the table; hard bots read them.
    if ($source === 'discard') $room['pickups'][] = ['id' => $room['players'][$i]['id'], 'card' => $card];
    rummy_log($room, $room['players'][$i]['name'] . ' drew from the ' . ($source === 'stock' ? 'closed' : 'open') . ' deck.');
}
function rummy_discard(array &$room, string $id, mixed $cardId): void {
    $i = rummy_actor($room, $id, 'discard');
    rummy_require(is_string($cardId) && $cardId !== $room['drawnOpen'], 'Choose a different discard from your hand.');
    $index = array_search($cardId, array_column($room['players'][$i]['hand'], 'id'), true);
    rummy_require($index !== false, 'Choose a card from your hand.');
    $card = array_splice($room['players'][$i]['hand'], $index, 1)[0];
    $room['discard'][] = $card; $room['players'][$i]['turns']++;
    $room['players'][$i]['handValue'] = rummy_hand_value($room['players'][$i]['hand'], $room['wildRank']);
    $name = $room['players'][$i]['name']; rummy_next($room); rummy_log($room, "$name discarded a card.");
}
function rummy_finish(array &$room, int $winner, array $groups = [], string $reason = 'declaration'): void {
    $scores = [];
    foreach ($room['players'] as $i => &$p) {
        if (!empty($p['spectator'])) continue;
        $penalty = $i === $winner ? 0 : ($p['dropped'] ? $p['penalty'] : $room['showdown']['penalties'][$p['id']] ?? rummy_analyze($p['hand'], $room['wildRank'])['penalty']);
        $p['total'] += $penalty; $p['penalty'] = $penalty;
        $scores[] = ['id' => $p['id'], 'name' => $p['name'], 'penalty' => $penalty, 'total' => $p['total'], 'dropped' => $p['dropped'], 'hand' => $p['hand']];
    } unset($p);
    array_push($scores, ...($room['left'] ?? [])); // Players who left during the round.
    $room['status'] = 'finished'; $room['deadline'] = 0; $room['showdown'] = null; $p = $room['players'][$winner];
    $room['result'] = ['winner' => $p['id'], 'winnerName' => $p['name'], 'groups' => $groups, 'reason' => $reason, 'scores' => $scores];
    array_unshift($room['history'], ['round' => $room['round'], 'winner' => $p['name'], 'scores' => array_map(fn($s) => ['name' => $s['name'], 'penalty' => $s['penalty'], 'total' => $s['total']], $scores)]);
    $room['history'] = array_slice($room['history'], 0, 20);
    rummy_log($room, $p['name'] . ' won round ' . $room['round'] . ($reason === 'last-player' ? ' as the last player at the table!' : ' with a valid declaration!'));
    if (($room['mode'] ?? 'points') !== 'points' && !empty($room['game'])) rummy_game_after_deal($room);
}
/** First deal of a pool or deals game: fresh totals and the play-points snapshot. */
function rummy_game_begin(array &$room, array $accountIds, int $pointValue): void {
    foreach ($room['players'] as &$p) { $p['total'] = 0; $p['eliminated'] = 0; $p['sitOut'] = false; unset($p['late']); } unset($p);
    $room['game'] = ['id' => bin2hex(random_bytes(16)), 'deal' => 0, 'over' => false, 'tiebreak' => false, 'tied' => [],
        'participants' => array_values(array_map(fn($p) => $p['id'], array_filter($room['players'], fn($p) => !$p['bot'] && in_array($p['id'], $accountIds, true)))),
        'pointValue' => $pointValue, 'departed' => [], 'eliminations' => [], 'winner' => null, 'winnerName' => '', 'reason' => '', 'standings' => [],
        'settled' => false, 'award' => null];
}
/** Eliminations, the deals count and tie-breaks, after each finished deal. */
function rummy_game_after_deal(array &$room): void {
    $deal = $room['game']['deal'];
    if ($room['mode'] === 'pool') {
        foreach ($room['players'] as &$p) {
            if ($p['spectator'] || $p['eliminated'] || $p['total'] < $room['target']) continue;
            $p['eliminated'] = $deal;
            $room['game']['eliminations'][] = ['id' => $p['id'], 'name' => $p['name'], 'deal' => $deal, 'total' => $p['total']];
        } unset($p);
        foreach ($room['game']['eliminations'] as $out) if ($out['deal'] === $deal) rummy_log($room, $out['name'] . ' reached ' . $out['total'] . ' and is out of the game.');
        $standing = rummy_in_game($room); rummy_late_totals($room);
        if (count($standing) <= 1) rummy_game_end($room, $standing[0] ?? null, 'last-standing');
        return;
    }
    if ($deal < $room['target']) return;
    $contenders = array_values(array_filter($room['players'], fn($p) => !$p['spectator']));
    $low = min(array_column($contenders, 'total'));
    $tied = array_values(array_filter($contenders, fn($p) => $p['total'] === $low));
    if (count($tied) === 1) { rummy_game_end($room, $tied[0], $room['game']['tiebreak'] ? 'tiebreak' : 'lowest-total'); return; }
    $ids = array_column($tied, 'id');
    foreach ($room['players'] as &$p) $p['sitOut'] = !in_array($p['id'], $ids, true); unset($p);
    $room['game']['tiebreak'] = true; $room['game']['tied'] = $ids;
    rummy_log($room, implode(' and ', array_column($tied, 'name')) . " are tied on $low. They play an extra deal.");
}
function rummy_game_end(array &$room, ?array $winner, string $reason): void {
    $players = array_values(array_filter($room['players'], fn($p) => empty($p['late'])));
    $wid = $winner['id'] ?? null;
    // Winner first, then players still in the game, then later eliminations; lower totals rank higher.
    usort($players, fn($a, $b) => [(int)($a['id'] !== $wid), (int)($a['eliminated'] > 0), -$a['eliminated'], $a['total']]
        <=> [(int)($b['id'] !== $wid), (int)($b['eliminated'] > 0), -$b['eliminated'], $b['total']]);
    $room['game']['over'] = true; $room['game']['winner'] = $wid; $room['game']['winnerName'] = $winner['name'] ?? '';
    $room['game']['reason'] = $reason; $room['game']['endedAt'] = rummy_now();
    $room['game']['standings'] = array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'bot' => $p['bot'], 'total' => $p['total'], 'eliminated' => $p['eliminated']], $players);
    rummy_log($room, $winner ? $winner['name'] . ' won the ' . rummy_mode_label($room['mode'], $room['target']) . ' game!' : 'The game ended without a winner.');
}
/** After a contender leaves between deals: the last one left wins the game. */
function rummy_game_departure(array &$room): void {
    if (!rummy_game_active($room) || $room['status'] === 'playing') return;
    $standing = rummy_in_game($room); rummy_late_totals($room);
    if (count($standing) <= 1) rummy_game_end($room, $standing[0] ?? null, 'last-standing');
}
/** Host only, after a pool or deals game ends: clear totals and return to the waiting room. */
function rummy_new_game(array &$room, string $id): void {
    rummy_require($room['host'] === $id, 'Only the host can start a new game.');
    rummy_require(($room['mode'] ?? 'points') !== 'points' && !empty($room['game']['over']) && $room['status'] !== 'playing', 'Finish the current game first.');
    foreach ($room['players'] as &$p) {
        $p['hand'] = []; $p['dropped'] = false; $p['penalty'] = 0; $p['total'] = 0; $p['turns'] = 0;
        $p['spectator'] = false; $p['eliminated'] = 0; $p['sitOut'] = false;
    } unset($p);
    $room['game'] = null; $room['status'] = 'lobby'; $room['result'] = null; $room['deadline'] = 0;
    $room['stock'] = []; $room['discard'] = []; $room['indicator'] = null; $room['wildRank'] = 0; $room['phase'] = 'draw'; $room['drawnOpen'] = null;
    rummy_log($room, 'A new ' . rummy_mode_label($room['mode'], $room['target']) . ' game is ready. Totals are back to zero.');
}
/** Host only, in the waiting room before a game's first deal. */
function rummy_set_mode(array &$room, string $id, mixed $mode, mixed $target): void {
    rummy_require(empty($room['quick']), 'Quick Play tables keep their game mode.');
    rummy_require($room['host'] === $id, 'Only the host can change the game mode.');
    rummy_require($room['status'] === 'lobby', 'Change the mode in the waiting room, before the first deal.');
    rummy_require(!rummy_game_active($room), 'Change the mode between games.');
    [$mode, $target] = rummy_mode($mode, $target);
    if ($mode === ($room['mode'] ?? 'points') && $target === ($room['target'] ?? 0)) return;
    $room['mode'] = $mode; $room['target'] = $target; $room['game'] = null;
    rummy_log($room, 'Game mode set to ' . rummy_mode_label($mode, $target) . '.');
}
/** The requester's own hand only, grouped by the exact solver. Read-only: no version change. */
function rummy_arrange(array $room, string $id): array {
    $i = rummy_find($room, $id); rummy_require($i !== null, 'Join this room first.');
    $hand = $room['players'][$i]['hand'];
    rummy_require(count($hand) > 0, 'You have no cards to arrange yet.');
    $result = rummy_analyze($hand, $room['wildRank']);
    $count = fn(string $type) => count(array_filter($result['groups'], fn($g) => $g['type'] === $type));
    return ['groups' => $result['groups'], 'loose' => $result['loose'], 'valid' => $result['valid'], 'deadwood' => $result['deadwood'],
        'counts' => ['pure' => $count('pure'), 'sequence' => $count('sequence'), 'set' => $count('set'), 'loose' => count($result['loose'])]];
}
function rummy_declare(array &$room, string $id, mixed $cardId): void {
    $i = rummy_actor($room, $id, 'discard');
    rummy_require(is_string($cardId) && $cardId !== $room['drawnOpen'], 'Choose a different final discard.');
    $index = array_search($cardId, array_column($room['players'][$i]['hand'], 'id'), true);
    rummy_require($index !== false, 'Select your final discard first.');
    $hand = $room['players'][$i]['hand']; $card = array_splice($hand, $index, 1)[0];
    $result = rummy_analyze($hand, $room['wildRank']);
    rummy_require(count($hand) === 13 && $result['valid'], 'Not a valid declaration: all 13 cards need valid groups, including two sequences and one pure sequence.');
    $room['players'][$i]['hand'] = $hand; $room['discard'][] = $card;
    if (($room['mode'] ?? 'points') === 'points') rummy_showdown($room, $i, $result['groups']); else rummy_finish($room, $i, $result['groups']);
}
function rummy_drop(array &$room, string $id): void {
    rummy_require($room['status'] === 'playing', 'No round in progress.');
    $i = rummy_find($room, $id); rummy_require($i !== null && !$room['players'][$i]['dropped'], 'You are already out of this round.');
    rummy_require($room['phase'] !== 'arrange', 'It is too late to drop. Arrange your cards and submit them.');
    rummy_require(!($room['turn'] === $i && $room['phase'] === 'discard'), 'Discard before dropping.');
    [$first, $middle] = RUMMY_DROP_PENALTIES;
    $room['players'][$i]['dropped'] = true; $room['players'][$i]['penalty'] = $room['players'][$i]['turns'] === 0 ? $first : $middle;
    rummy_log($room, $room['players'][$i]['name'] . ' dropped for ' . $room['players'][$i]['penalty'] . ' points.');
    $active = array_keys(array_filter($room['players'], fn($p) => !$p['dropped']));
    if (count($active) === 1) rummy_finish($room, $active[0], [], 'last-player');
    elseif ($room['turn'] === $i) rummy_next($room);
}
function rummy_leave(array &$room, string $id): void {
    if (isset($room['kind'])) { game_leave($room, $id); return; }
    $i = rummy_find($room, $id);
    rummy_require($i !== null, 'You are not seated here.');
    // Spectators (out of a pool game, or outside a deals tie) owe nothing for this deal.
    if ($room['status'] === 'playing' && empty($room['players'][$i]['spectator'])) rummy_walk_out($room, $id);
    rummy_voice_remove($room, $id);
    $p = array_splice($room['players'], $i, 1)[0];
    if (rummy_game_active($room) && in_array($p['id'], $room['game']['participants'], true)) {
        $room['game']['departed'][] = ['id' => $p['id'], 'name' => $p['name'], 'total' => $p['total'], 'eliminated' => $p['eliminated'], 'left' => true];
    }
    if ($room['status'] === 'playing' && $i < $room['turn']) $room['turn']--;
    if ($room['host'] === $id) {
        $humans = array_values(array_filter($room['players'], fn($p) => !$p['bot']));
        $room['host'] = $humans[0]['id'] ?? null;
    }
    rummy_log($room, $p['name'] . ' left the table.');
    rummy_game_departure($room);
}
function rummy_tick(array &$room, ?int $now = null): bool {
    if (isset($room['kind'])) return game_tick($room, $now);
    if ($room['status'] !== 'playing' || ($now ?? rummy_now()) < $room['deadline']) return false;
    if ($room['phase'] === 'arrange') { rummy_showdown_end($room); return true; }
    // A bot plays its own turn: it may drop, pick from the open pile, declare or discard.
    if ($room['players'][$room['turn']]['bot']) { rummy_bot_turn($room); return true; }
    $id = $room['players'][$room['turn']]['id'];
    if ($room['phase'] === 'draw') rummy_draw($room, $id, 'stock');
    $hand = $room['players'][$room['turn']]['hand'];
    $eligible = array_values(array_filter($hand, fn($c) => $c['id'] !== $room['drawnOpen']));
    rummy_discard($room, $id, $eligible[count($eligible) - 1]['id']);
    rummy_log($room, "A missed turn was played automatically for " . $room['players'][rummy_find($room, $id)]['name'] . '.');
    return true;
}
/** Friends still playing, with their cards, for a player who is out of this round. Null for everyone else, and among Quick Play strangers. */
function rummy_watch(array $room, string $id): ?array {
    if ($room['status'] !== 'playing' || !empty($room['quick']) || !$room['players'][rummy_find($room, $id)]['dropped']) return null;
    $playing = array_values(array_filter($room['players'], fn($p) => !$p['dropped'] && !$p['bot']));
    return array_map(function($p) {
        usort($p['hand'], fn($a, $b) => [strpos('SHCDJ', $a['suit']), $a['rank']] <=> [strpos('SHCDJ', $b['suit']), $b['rank']]);
        return ['id' => $p['id'], 'name' => $p['name'], 'hand' => $p['hand']];
    }, $playing);
}
function rummy_public(array $room, string $id): array {
    if (isset($room['kind'])) return game_public($room, $id);
    $i = rummy_find($room, $id); rummy_require($i !== null, 'Join this room first.');
    $players = array_map(function($p) { $p['count'] = count($p['hand']); unset($p['hand'], $p['handValue']); return $p; }, $room['players']);
    $turnId = $room['players'][$room['turn']]['id'] ?? null;
    return [
        'code' => $room['code'], 'host' => $room['host'], 'status' => $room['status'], 'round' => $room['round'], 'version' => $room['version'],
        'players' => $players, 'hand' => $room['players'][$i]['hand'], 'handValue' => $room['players'][$i]['handValue'] ?? null, 'me' => $id, 'stockCount' => count($room['stock']),
        'topDiscard' => $room['discard'] ? $room['discard'][count($room['discard']) - 1] : null,
        'indicator' => $room['indicator'], 'wildRank' => $room['wildRank'], 'turn' => $turnId,
        'phase' => $room['phase'], 'deadline' => $room['deadline'], 'serverTime' => rummy_now(), 'drawnOpen' => $turnId === $id ? $room['drawnOpen'] : null,
        'result' => $room['result'], 'history' => $room['history'], 'activity' => array_slice($room['activity'], 0, 15),
        'messages' => $room['messages'], 'hasPassword' => (bool)$room['passwordHash'],
        'mode' => $room['mode'] ?? 'points', 'target' => $room['target'] ?? 0, 'dropPenalties' => RUMMY_DROP_PENALTIES, 'turnSeconds' => rummy_rule('turn_seconds'),
        'game' => rummy_game_public($room['game'] ?? null),
        'watch' => rummy_watch($room, $id), 'showdown' => rummy_showdown_public($room), 'seats' => $room['seats'] ?? 0, 'value' => $room['value'] ?? null,
        'quick' => !empty($room['quick']), 'quickStartAt' => $room['quickStartAt'] ?? null,
    ];
}
/** Public game progress: no participant snapshot or internal IDs beyond seats already shown. */
function rummy_game_public(?array $game): ?array {
    if (!$game) return null;
    return ['deal' => $game['deal'], 'over' => $game['over'], 'tiebreak' => $game['tiebreak'], 'tied' => $game['tied'],
        'winner' => $game['winner'], 'winnerName' => $game['winnerName'], 'reason' => $game['reason'],
        'standings' => $game['standings'], 'eliminations' => $game['eliminations'], 'award' => $game['award']];
}
