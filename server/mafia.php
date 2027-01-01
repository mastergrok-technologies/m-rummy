<?php
declare(strict_types=1);

/**
 * Mafia (Werewolf). play: roles and names (player id => …, also for players who left), dead (id => killed, voted or left),
 * day (1 from the first night), picks (tonight: id => the player they chose), saved (whom the doctor chose last night),
 * checks (what the detective learned: id => is mafia), ready and votes (today: id => …) and news (what everyone knows).
 * Phases: night, day (talk) and vote. Each ends when its time is up or when everyone it waits for has acted; bots act at the end.
 */
const MAFIA_ROLES = ['mafia' => 'Mafia', 'doctor' => 'Doctor', 'detective' => 'Detective', 'villager' => 'Villager'];
const MAFIA_MS = ['night' => 40000, 'day' => 90000, 'vote' => 40000];
/** A night in which only bots have something to do, and any phase once no person is left alive. */
const MAFIA_QUIET_MS = 9000;
const MAFIA_BOTS_MS = 4000;

function mafia_count(int $players): int { return $players >= 12 ? 3 : ($players >= 8 ? 2 : 1); }
function mafia_start(array &$room): void {
    $ids = rummy_shuffle(array_column($room['players'], 'id')); $roles = [];
    $deck = array_merge(array_fill(0, mafia_count(count($ids)), 'mafia'), ['doctor', 'detective']);
    foreach ($ids as $n => $id) $roles[$id] = $deck[$n] ?? 'villager';
    // In seat order: the saved order gives nothing away.
    $room['play'] = ['roles' => [], 'names' => [], 'dead' => [], 'day' => 0, 'picks' => [], 'saved' => null, 'checks' => [], 'ready' => [], 'votes' => [], 'news' => []];
    foreach ($room['players'] as $p) { $room['play']['roles'][$p['id']] = $roles[$p['id']]; $room['play']['names'][$p['id']] = $p['name']; }
    $room['turn'] = 0; mafia_phase($room, 'night');
}
function mafia_alive(array $play): array { return array_map('strval', array_values(array_diff(array_keys($play['roles']), array_keys($play['dead'])))); }
/** Players still alive who are people ($bots false) or bots. */
function mafia_living(array $room, bool $bots): array {
    return array_values(array_intersect(mafia_alive($room['play']), array_column(array_filter($room['players'], fn($p) => $p['bot'] === $bots), 'id')));
}
function mafia_phase(array &$room, string $phase): void {
    $play = &$room['play']; $room['phase'] = $phase; $play['ready'] = []; $play['votes'] = [];
    if ($phase === 'night') { $play['day']++; $play['picks'] = []; }
    $people = mafia_living($room, false); $busy = array_filter($people, fn($id) => $play['roles'][$id] !== 'villager');
    $room['deadline'] = rummy_now() + (!$people ? MAFIA_BOTS_MS : ($phase === 'night' && !$busy ? MAFIA_QUIET_MS : MAFIA_MS[$phase]));
    $room['version']++; $room['updatedAt'] = rummy_now();
}
/** Whom a player may choose now. 'none' in a vote: nobody goes. */
function mafia_targets(array $room, string $id): array {
    $play = $room['play']; $alive = mafia_alive($play);
    if ($room['status'] !== 'playing' || !in_array($id, $alive, true)) return [];
    if ($room['phase'] === 'vote') return [...array_values(array_diff($alive, [$id])), 'none'];
    if ($room['phase'] !== 'night') return [];
    return array_values(match ($play['roles'][$id]) {
        'mafia' => array_filter($alive, fn($one) => $play['roles'][$one] !== 'mafia'),
        'doctor' => array_diff($alive, [$play['saved']]),
        // One answer a night.
        'detective' => isset($play['picks'][$id]) ? [] : array_diff($alive, [$id], array_map('strval', array_keys($play['checks']))),
        default => [],
    });
}
function mafia_move(array &$room, int $i, array $input): void {
    $play = &$room['play']; $id = $room['players'][$i]['id']; $phase = $room['phase'];
    rummy_require(!isset($play['dead'][$id]), 'You are out of this game. Watch how it ends.');
    if (isset($input['ready'])) {
        if ($phase !== 'day') return; // Just too late: the vote is on already.
        $play['ready'][$id] = true;
    }
    else {
        $vote = isset($input['vote']); $target = $input['vote'] ?? $input['pick'] ?? null;
        rummy_require($phase === ($vote ? 'vote' : 'night'), $vote ? 'It is not time to vote.' : 'The night is over.');
        rummy_require(is_string($target) && in_array($target, mafia_targets($room, $id), true), 'You cannot choose that player now.');
        if ($vote) $play['votes'][$id] = $target; else mafia_pick($play, $id, $target);
    }
    $room['version']++; $room['updatedAt'] = rummy_now();
    if (mafia_done($room)) mafia_tick($room);
}
function mafia_pick(array &$play, string $id, string $target): void {
    $play['picks'][$id] = $target;
    if ($play['roles'][$id] === 'detective') $play['checks'][$target] = $play['roles'][$target] === 'mafia';
}
/** Whether everyone the phase waits for has acted. Bots never keep anyone waiting. */
function mafia_done(array $room): bool {
    $play = $room['play']; $people = mafia_living($room, false);
    if (!$people) return false;
    if ($room['phase'] === 'day') return count(array_intersect($people, array_map('strval', array_keys($play['ready'])))) * 2 > count($people);
    if ($room['phase'] === 'vote') return !array_diff($people, array_map('strval', array_keys($play['votes'])));
    $busy = array_filter($people, fn($id) => isset($play['picks'][$id]) || mafia_targets($room, $id)); $mafia = [];
    foreach ($busy as $id) { if (!isset($play['picks'][$id])) return false; if ($play['roles'][$id] === 'mafia') $mafia[$play['picks'][$id]] = true; }
    return $busy && count($mafia) <= 1; // The Mafia must agree, or wait for the morning.
}
/** The phase is over: bots act, and what was chosen happens. */
function mafia_tick(array &$room): void {
    $play = &$room['play'];
    if ($room['phase'] === 'day') { mafia_phase($room, 'vote'); return; }
    if ($room['phase'] === 'night') {
        foreach (mafia_living($room, true) as $id) if (($target = mafia_bot_pick($room, $id)) !== null) mafia_pick($play, $id, $target);
        $victim = mafia_most(array_filter($play['picks'], fn($id) => $play['roles'][$id] === 'mafia', ARRAY_FILTER_USE_KEY), true);
        $doctor = array_filter($play['picks'], fn($id) => $play['roles'][$id] === 'doctor', ARRAY_FILTER_USE_KEY); $play['saved'] = $doctor ? (string)reset($doctor) : null;
        if ($victim === null || $victim === $play['saved']) mafia_news($room, 'quiet'); else mafia_out($room, $victim, 'killed');
        if (!mafia_over($room)) mafia_phase($room, 'day');
        return;
    }
    $order = mafia_living($room, true); usort($order, fn($a, $b) => (int)($play['roles'][$b] === 'detective') <=> (int)($play['roles'][$a] === 'detective'));
    foreach ($order as $id) $play['votes'][$id] = mafia_bot_vote($room, $id);
    $out = mafia_most($play['votes'], false); $votes = $play['votes'];
    if ($out === null || $out === 'none') mafia_news($room, 'nobody', null, $votes); else mafia_out($room, $out, 'voted', $votes);
    if (!mafia_over($room)) mafia_phase($room, 'night');
}
/** The most chosen. On equal counts one of them by chance ($draw), or nobody. */
function mafia_most(array $choices, bool $draw): ?string {
    if (!$choices) return null;
    $counts = array_count_values($choices); $top = array_map('strval', array_keys($counts, max($counts), true));
    return count($top) === 1 || $draw ? $top[random_int(0, count($top) - 1)] : null;
}
function mafia_out(array &$room, string $id, string $how, array $votes = []): void { $room['play']['dead'][$id] = $how; mafia_news($room, $how, $id, $votes); }
function mafia_news(array &$room, string $what, ?string $id = null, array $votes = []): void {
    $play = &$room['play']; $play['news'][] = ['day' => $play['day'], 'what' => $what, 'id' => $id, 'name' => $id === null ? '' : $play['names'][$id], 'role' => $id === null ? null : $play['roles'][$id], 'votes' => (object)$votes];
    $text = ['quiet' => 'Nobody died in the night.', 'nobody' => 'The vote sent nobody away.', 'killed' => ' was killed in the night.', 'voted' => ' was voted out.', 'left' => ' left the game.'][$what];
    rummy_log($room, ($id === null ? '' : $play['names'][$id]) . $text . ($id === null ? '' : ' Role: ' . MAFIA_ROLES[$play['roles'][$id]] . '.'));
}
/** The town wins without Mafia, the Mafia once it is half of those alive. Everyone on the side wins, the dead too, but not who left. */
function mafia_over(array &$room): bool {
    $play = $room['play']; $alive = mafia_alive($play); $mafia = count(array_filter($alive, fn($id) => $play['roles'][$id] === 'mafia'));
    if ($mafia > 0 && $mafia * 2 < count($alive)) return false;
    $won = $mafia > 0; $winners = [];
    foreach ($room['players'] as &$p) if (($play['roles'][$p['id']] === 'mafia') === $won && ($play['dead'][$p['id']] ?? '') !== 'left') { $winners[] = $p['id']; $p['total']++; } unset($p);
    game_finish($room, null, $won ? 'mafia' : 'town', ['winners' => $winners, 'names' => array_map(fn($id) => $play['names'][$id], $winners)]);
    return true;
}
/** Leaving shows the role, like any other way out. */
function mafia_left(array &$room, int $i): void {
    $id = $room['players'][$i]['id']; $play = &$room['play'];
    if (isset($play['dead'][$id])) return;
    mafia_out($room, $id, 'left');
    foreach (['picks', 'votes'] as $list) $play[$list] = array_filter($play[$list], fn($target, $who) => (string)$who !== $id && $target !== $id, ARRAY_FILTER_USE_BOTH);
    if (mafia_over($room)) return;
    if (mafia_done($room)) mafia_tick($room); elseif (!mafia_living($room, false)) $room['deadline'] = min($room['deadline'], rummy_now() + MAFIA_BOTS_MS);
}
/** Why a player may not write in the chat now, or null. */
function mafia_hush(array $room, string $id): ?string {
    if ($room['status'] !== 'playing') return null;
    return isset($room['play']['dead'][$id]) ? 'You are out: no messages until the game ends.' : ($room['phase'] === 'night' ? 'The town sleeps. You can write again in the morning.' : null);
}
/** Your own role, the other Mafia if you are one, and what the detective learned if that is you. Everyone else's role only once out or at the end. */
function mafia_public(array $room, int $i): array {
    $play = $room['play']; $id = $room['players'][$i]['id']; $role = $play['roles'][$id]; $over = $room['status'] === 'finished'; $mine = $role === 'mafia';
    $town = array_map(fn($one) => ['id' => (string)$one, 'name' => $play['names'][$one], 'out' => $play['dead'][$one] ?? null,
        'role' => $over || (string)$one === $id || isset($play['dead'][$one]) || ($mine && $play['roles'][$one] === 'mafia') ? $play['roles'][$one] : null], array_keys($play['roles']));
    $picks = $room['phase'] === 'night' && !$over ? array_filter($play['picks'], fn($one) => (string)$one === $id || ($mine && $play['roles'][$one] === 'mafia'), ARRAY_FILTER_USE_KEY) : [];
    return ['day' => $play['day'], 'role' => $role, 'mafia' => count(array_filter($play['roles'], fn($one) => $one === 'mafia')), 'town' => $town, 'targets' => mafia_targets($room, $id), 'picks' => (object)$picks,
        'checks' => (object)($role === 'detective' ? $play['checks'] : []), 'ready' => array_map('strval', array_keys($play['ready'])), 'need' => intdiv(count(mafia_living($room, false)), 2) + 1, 'votes' => (object)$play['votes'], 'news' => $play['news']];
}

/** Bots know only what their role knows. */
function mafia_bot_pick(array $room, string $id): ?string {
    $play = $room['play']; $targets = mafia_targets($room, $id);
    if (!$targets) return null;
    // A Mafia bot backs whoever its partners chose.
    if ($play['roles'][$id] === 'mafia' && ($with = mafia_most(array_filter($play['picks'], fn($one) => $play['roles'][$one] === 'mafia', ARRAY_FILTER_USE_KEY), true)) !== null) return $with;
    return $targets[random_int(0, count($targets) - 1)];
}
/** A detective bot votes for the Mafia it found. Others often follow the vote so far; the Mafia never votes for its own. */
function mafia_bot_vote(array $room, string $id): string {
    $play = $room['play']; $alive = array_values(array_diff(mafia_alive($play), [$id])); $role = $play['roles'][$id];
    $level = $room['players'][rummy_find($room, $id)]['level'] ?? 'medium';
    if ($role === 'detective') {
        foreach ($play['checks'] as $one => $bad) if ($bad && in_array((string)$one, $alive, true)) return (string)$one;
        $alive = array_values(array_filter($alive, fn($one) => !isset($play['checks'][$one]))) ?: $alive;
    }
    if ($role === 'mafia') $alive = array_values(array_filter($alive, fn($one) => $play['roles'][$one] !== 'mafia'));
    $lead = mafia_most(array_filter($play['votes'], fn($one) => $one !== $id), true);
    if ($lead !== null && ($lead === 'none' || in_array($lead, $alive, true)) && random_int(1, 100) <= ['easy' => 40, 'medium' => 65, 'hard' => 85][$level]) return $lead;
    return $alive ? $alive[random_int(0, count($alive) - 1)] : 'none';
}
