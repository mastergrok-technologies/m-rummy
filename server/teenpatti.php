<?php
declare(strict_types=1);

/**
 * Teen Patti, three cards each. play: hands (player id => cards), put (player id => in the pot, also for players who left),
 * seen and packed (player id => true), purse (player id => most they can put in this round), stake (what a blind player pays),
 * real (play points, or pretend chips with a bot at the table), side (the question being asked: from, to), shown (pairs who
 * compared cards) and last. Play points move once, when the round has ended: teenpatti_settle().
 */
const TEENPATTI_BOOT = 10;
const TEENPATTI_POT = 1000;     // Full: everyone still in shows.
const TEENPATTI_STAKE = 80;     // The most a blind player pays at once; a seen player pays double.
const TEENPATTI_CHIPS = 1000;   // Pretend chips for each practice round.
const TEENPATTI_RANKS = ['High card', 'Pair', 'Colour', 'Sequence', 'Pure sequence', 'Trail'];

function teenpatti_start(array &$room): void {
    $players = $room['players']; $real = !array_filter($players, fn($p) => $p['bot'] || !isset($p['purse']));
    $play = ['hands' => [], 'put' => [], 'seen' => [], 'packed' => [], 'purse' => [], 'stake' => TEENPATTI_BOOT, 'real' => $real, 'side' => null, 'shown' => [], 'last' => null, 'names' => []];
    $deck = []; foreach (['S', 'H', 'D', 'C'] as $suit) for ($rank = 1; $rank <= 13; $rank++) $deck[] = ['suit' => $suit, 'rank' => $rank];
    $deck = rummy_shuffle($deck); $in = 0;
    foreach ($players as $p) {
        $id = $p['id']; $purse = $real ? $p['purse'] : TEENPATTI_CHIPS; $play['names'][$id] = $p['name']; $play['purse'][$id] = $purse;
        // Without enough for the boot you sit this round out.
        if ($purse < TEENPATTI_BOOT) { $play['packed'][$id] = true; $play['put'][$id] = 0; continue; }
        $play['hands'][$id] = [array_pop($deck), array_pop($deck), array_pop($deck)]; $play['put'][$id] = TEENPATTI_BOOT; $in++;
    }
    rummy_require($in >= 2, 'At least two players need ' . TEENPATTI_BOOT . ' play points to start.');
    $room['rewardParticipants'] = array_values(array_filter($room['rewardParticipants'], fn($id) => isset($play['hands'][$id])));
    $room['play'] = $play; $room['phase'] = 'bet'; $room['turn'] = ($room['round'] - 1) % count($players);
    if (isset($play['packed'][$players[$room['turn']]['id']])) $room['turn'] = teenpatti_after($room, $room['turn']);
}
function teenpatti_in(array $room): array {
    return array_values(array_filter(array_keys($room['players']), fn($i) => !isset($room['play']['packed'][$room['players'][$i]['id']])));
}
/** The next, or with $step -1 the previous, seat still in the round. */
function teenpatti_after(array $room, int $i, int $step = 1): int {
    $n = count($room['players']);
    do $i = ($i + $step + $n) % $n; while (isset($room['play']['packed'][$room['players'][$i]['id']]));
    return $i;
}
function teenpatti_pot(array $play): int { return array_sum($play['put']); }
/** What a hand is worth, comparable with <=>: its kind, then its cards. A-K-Q is the best run and A-2-3 the second. */
function teenpatti_score(array $hand): array {
    $ranks = array_map(fn($c) => $c['rank'] === 1 ? 14 : $c['rank'], $hand); rsort($ranks); [$a, $b, $c] = $ranks;
    $flush = count(array_unique(array_column($hand, 'suit'))) === 1;
    if ($a === $b && $b === $c) return [5, $a, 0, 0];
    $run = $a - $b === 1 && $b - $c === 1 ? ($a === 14 ? 15 : $a) : ($ranks === [14, 3, 2] ? 14 : 0);
    if ($run) return [$flush ? 4 : 3, $run, 0, 0];
    if ($flush) return [2, $a, $b, $c];
    if ($a === $b) return [1, $a, $c, 0];
    if ($b === $c) return [1, $b, $a, 0];
    return [0, $a, $b, $c];
}
/** What seat $i can do on its turn, with the amounts. 'all': this bet is the last, for want of points or room in the pot, and everyone shows. */
function teenpatti_options(array $room, int $i): array {
    $play = $room['play']; $id = $room['players'][$i]['id'];
    if ($room['status'] !== 'playing' || $room['turn'] !== $i) return [];
    if ($room['phase'] === 'side') return ['answer' => true];
    $seen = isset($play['seen'][$id]); $left = $play['purse'][$id] - $play['put'][$id]; $space = TEENPATTI_POT - teenpatti_pot($play);
    $bet = $play['stake'] * ($seen ? 2 : 1); $pay = min($bet, $left, $space); $options = ['pack' => true, 'bet' => $pay];
    if ($bet >= min($left, $space)) $options['all'] = true;
    if ($play['stake'] * 2 <= TEENPATTI_STAKE && $bet * 2 <= min($left, $space)) $options['raise'] = $bet * 2;
    $in = teenpatti_in($room);
    if (count($in) === 2) { if (!isset($options['all'])) $options['show'] = $pay; }
    elseif ($seen && isset($play['seen'][$room['players'][teenpatti_after($room, $i, -1)]['id']]) && $bet < min($left, $space)) $options['side'] = $pay;
    return $options;
}
/** Looking at your own cards is free and never waits for your turn. */
function teenpatti_free(array $input): bool { return ($input['move'] ?? null) === 'see'; }
function teenpatti_move(array &$room, int $i, array $input): void {
    $play = &$room['play']; $id = $room['players'][$i]['id']; $move = $input['move'] ?? null;
    if ($move === 'see') {
        rummy_require(!isset($play['packed'][$id]), 'You are out of this round.');
        if (isset($play['seen'][$id])) return;
        $play['seen'][$id] = true; teenpatti_said($room, $id, 'seen'); return;
    }
    $options = teenpatti_options($room, $i);
    if ($move === 'accept' || $move === 'decline') {
        rummy_require(isset($options['answer']), 'Nobody has asked you for a side show.'); teenpatti_answer($room, $move === 'accept'); return;
    }
    rummy_require(is_string($move) && in_array($move, ['pack', 'bet', 'raise', 'show', 'side'], true), 'Choose what to do.');
    rummy_require(isset($options[$move]), isset($options['answer']) ? 'Answer the side show first.' : 'You cannot do that now.');
    if ($move === 'pack') { teenpatti_pack($room, $i, 'pack'); return; }
    $play['put'][$id] += $options[$move]; teenpatti_said($room, $id, $move, $options[$move]);
    if ($move === 'show') { teenpatti_show($room, 'show', $id); return; }
    if ($move === 'raise') $play['stake'] *= 2;
    if (teenpatti_pot($play) >= TEENPATTI_POT) { teenpatti_show($room, 'limit'); return; }
    if (isset($options['all']) && $move === 'bet') { teenpatti_show($room, 'all'); return; }
    if ($move === 'side') {
        $to = teenpatti_after($room, $i, -1); $play['side'] = ['from' => $id, 'to' => $room['players'][$to]['id']];
        $room['phase'] = 'side'; $room['turn'] = $to; game_clock($room); return;
    }
    teenpatti_next($room, $i);
}
function teenpatti_said(array &$room, string $id, string $what, int $amount = 0): void {
    $room['play']['last'] = ['id' => $id, 'name' => $room['play']['names'][$id], 'what' => $what, 'amount' => $amount];
    $room['version']++; $room['updatedAt'] = rummy_now();
}
function teenpatti_next(array &$room, int $i): void {
    $room['play']['side'] = null; $room['phase'] = 'bet'; $room['turn'] = teenpatti_after($room, $i); game_clock($room); $room['version']++;
}
/** Out of the round. The last player in takes the pot, without showing. */
function teenpatti_pack(array &$room, int $i, string $what): void {
    $room['play']['packed'][$room['players'][$i]['id']] = true; teenpatti_said($room, $room['players'][$i]['id'], $what); $in = teenpatti_in($room);
    if (count($in) === 1) { teenpatti_end($room, $in, 'packed', []); return; }
    teenpatti_next($room, $i);
}
/** The asker's side show: the lower hand packs, and the asker on a tie. Only the two of them see the cards. */
function teenpatti_answer(array &$room, bool $accept): void {
    $play = &$room['play']; ['from' => $from, 'to' => $to] = $play['side']; $asker = rummy_find($room, $from);
    $play['side'] = null; $room['phase'] = 'bet'; $room['turn'] = $asker;
    if (!$accept) { teenpatti_said($room, $to, 'declined'); teenpatti_next($room, $asker); return; }
    $play['shown'][] = [$from, $to]; $lost = (teenpatti_score($play['hands'][$from]) <=> teenpatti_score($play['hands'][$to])) > 0 ? $to : $from;
    $play['packed'][$lost] = true; teenpatti_said($room, $lost, 'side-lost'); teenpatti_next($room, $asker);
}
/** Everyone still in shows. Equal hands share the pot, except that the player who asked for the show loses a tie. */
function teenpatti_show(array &$room, string $reason, ?string $asker = null): void {
    $in = teenpatti_in($room); $score = fn(int $i) => teenpatti_score($room['play']['hands'][$room['players'][$i]['id']]);
    $best = array_reduce($in, fn($top, $i) => $top === null || ($score($i) <=> $top) > 0 ? $score($i) : $top);
    $winners = array_values(array_filter($in, fn($i) => $score($i) === $best));
    if (count($winners) > 1 && $asker !== null) $winners = array_values(array_filter($winners, fn($i) => $room['players'][$i]['id'] !== $asker));
    teenpatti_end($room, $winners, $reason, array_map(fn($i) => $room['players'][$i]['id'], $in));
}
function teenpatti_end(array &$room, array $winners, string $reason, array $shown): void {
    $play = $room['play']; $ids = array_map(fn($i) => $room['players'][$i]['id'], $winners); $room['play']['side'] = null;
    $hands = []; foreach ($shown as $id) $hands[$id] = ['cards' => $play['hands'][$id], 'name' => TEENPATTI_RANKS[teenpatti_score($play['hands'][$id])[0]]];
    game_finish($room, $winners[0], $reason, ['winners' => $ids, 'names' => array_map(fn($id) => $play['names'][$id], $ids), 'pot' => teenpatti_pot($play), 'real' => $play['real'], 'hands' => $hands]);
}
/** A bot's turn, or a player's whose time ran out: that player packs, or declines the side show. */
function teenpatti_tick(array &$room): void {
    $i = $room['turn']; $player = $room['players'][$i];
    if (!$player['bot']) { teenpatti_move($room, $i, ['move' => $room['phase'] === 'side' ? 'decline' : 'pack']); return; }
    if ($room['phase'] !== 'side' && !isset($room['play']['seen'][$player['id']]) && random_int(1, 100) <= (($player['level'] ?? '') === 'easy' ? 50 : 30)) teenpatti_move($room, $i, ['move' => 'see']);
    teenpatti_move($room, $i, ['move' => teenpatti_choice($room, $i)]);
}
/** What a player put in stays in the pot when they leave. */
function teenpatti_left(array &$room, int $i): void {
    $id = $room['players'][$i]['id']; $play = &$room['play'];
    if (isset($play['packed'][$id])) return;
    // Half of a side show is gone: the question falls away, and the turn passes on from the player who asked.
    if ($play['side'] !== null && in_array($id, $play['side'], true)) $room['turn'] = rummy_find($room, $play['side']['from']);
    elseif ($room['turn'] !== $i) {
        $play['packed'][$id] = true; teenpatti_said($room, $id, 'left'); $in = teenpatti_in($room);
        if (count($in) === 1) teenpatti_end($room, $in, 'packed', []);
        return;
    }
    $asker = $room['turn']; $play['packed'][$id] = true; teenpatti_said($room, $id, 'left'); $in = teenpatti_in($room);
    if (count($in) === 1) teenpatti_end($room, $in, 'packed', []); else teenpatti_next($room, $asker);
}
/** Your own cards once you have looked, those you compared, and after a show those on the table. Never that a hand exists beyond its back. */
function teenpatti_public(array $room, int $i): array {
    $play = $room['play']; $id = $room['players'][$i]['id']; $over = $room['status'] === 'finished';
    $compared = []; foreach ($play['shown'] as [$a, $b]) { if ($a === $id && isset($play['hands'][$b])) $compared[$b] = $play['hands'][$b]; if ($b === $id && isset($play['hands'][$a])) $compared[$a] = $play['hands'][$a]; }
    $hand = isset($play['hands'][$id]) && ($over || isset($play['seen'][$id])) ? $play['hands'][$id] : null;
    return ['pot' => teenpatti_pot($play), 'limit' => TEENPATTI_POT, 'stake' => $play['stake'], 'real' => $play['real'], 'put' => (object)$play['put'], 'seen' => (object)$play['seen'], 'packed' => (object)$play['packed'],
        'dealt' => isset($play['hands'][$id]), 'hand' => $hand, 'handName' => $hand ? TEENPATTI_RANKS[teenpatti_score($hand)[0]] : null, 'left' => $play['purse'][$id] - $play['put'][$id],
        'compared' => (object)$compared, 'side' => $play['side'], 'last' => $play['last'], 'options' => (object)teenpatti_options($room, $i)];
}
/** Once per round, under the storage lock: everyone pays what they put in, and the winners share exactly what was paid. */
function teenpatti_settle(array &$store, array &$room): void {
    $play = $room['play']; $winners = array_values(array_filter($room['result']['winners'], fn($id) => isset($store['users'][$id])));
    if (!$play['real'] || !$winners) return;
    $paid = []; foreach ($play['put'] as $id => $amount) if (isset($store['users'][$id])) $paid[$id] = min($amount, $store['users'][$id]['points']);
    $pot = array_sum($paid); $share = intdiv($pot, count($winners)); $deltas = [];
    foreach ($paid as $id => $amount) $deltas[$id] = (in_array((string)$id, $winners, true) ? $share + ((string)$id === $winners[0] ? $pot % count($winners) : 0) : 0) - $amount;
    foreach ($deltas as $id => $amount) if ($play['put'][$id] > 0) rummy_credit($store, (string)$id, "teenpatti:{$room['roundId']}:$id", $amount, in_array((string)$id, $winners, true) && $amount >= 0 ? 'win' : 'loss',
        ['kind' => 'teenpatti', 'room' => $room['code'], 'round' => $room['round'], 'opponents' => count($play['put']) - 1, 'match' => ['winner' => implode(' and ', $room['result']['names']), 'reason' => $room['result']['reason'], 'pot' => $pot, 'penalty' => null, 'totalPenalty' => null]]);
    $room['result']['deltas'] = $deltas;
}

/** The share of all hands that this one beats, 0 to 1. */
function teenpatti_strength(array $hand): float {
    [$kind, $a, $b, $c] = teenpatti_score($hand); $a -= 2; $b -= 2; $c -= 2;
    $high = ($a * ($a - 1) * ($a - 2) / 6 + $b * ($b - 1) / 2 + $c) / 286;
    return match ($kind) { 5 => 1.0, 4 => 0.997, 3 => 0.963 + $a / 400, 2 => 0.914 + $high * 0.049, 1 => 0.744 + ($a + $b / 13) / 13 * 0.17, default => $high * 0.744 };
}
/** Bots look at their own cards only, and only once seen. Easy is careless; medium and hard weigh the chance to win against the price. */
function teenpatti_choice(array $room, int $i): string {
    $play = $room['play']; $id = $room['players'][$i]['id']; $level = $room['players'][$i]['level'] ?? 'medium'; $options = teenpatti_options($room, $i); $luck = random_int(0, 99) / 100;
    if (!isset($play['seen'][$id])) return isset($options['answer']) ? 'decline' : (isset($options['raise']) && $luck < 0.1 ? 'raise' : 'bet');
    $strength = teenpatti_strength($play['hands'][$id]); $chance = 1.0;
    if (isset($options['answer'])) return $strength > 0.75 || $luck < 0.2 ? 'accept' : 'decline';
    if ($level === 'easy') return $strength < 0.5 && $luck < 0.35 ? 'pack' : (isset($options['raise']) && $luck > 0.85 ? 'raise' : (isset($options['show']) && $luck < 0.6 ? 'show' : 'bet'));
    // A player who has looked and stays in rarely holds a poor hand.
    foreach (teenpatti_in($room) as $seat) if ($seat !== $i) $chance *= isset($play['seen'][$room['players'][$seat]['id']]) ? max(0.03, ($strength - 0.4) / 0.6) : $strength;
    if ($level === 'medium') $chance = min(1, max(0, $chance + random_int(-40, 30) / 100));
    $worth = $chance * (teenpatti_pot($play) + $options['bet']);
    if (isset($options['show'])) return $worth < $options['show'] ? 'pack' : ($chance > 0.85 && $luck < 0.8 ? (isset($options['raise']) ? 'raise' : 'bet') : 'show');
    if ($worth < $options['bet'] * 1.3) return 'pack';
    if (isset($options['side']) && $chance < 0.6 && $luck < 0.5) return 'side';
    return isset($options['raise']) && $chance > 0.6 && $luck < 0.7 ? 'raise' : 'bet';
}
