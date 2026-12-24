<?php
declare(strict_types=1);

/**
 * Round history: every finished round or deal, saved once for each registered
 * player dealt into it, so it can be reopened from the profile after the table
 * is gone. Records hold the finished round's public result only (hands are
 * public once a round ends). Each player keeps their newest RUMMY_ROUND_LOG_KEEP
 * rounds; a record is deleted when no player's list points at it any more.
 */
const RUMMY_ROUND_LOG_KEEP = 50;

/** Called once per finished round, inside the settlement that marks it settled. */
function rummy_record_round(array &$store, array $room): void {
    $result = $room['result'] ?? null;
    $rid = $room['roundId'] ?? null;
    if (!is_array($result) || !is_string($rid) || isset($store['roundLog'][$rid])) return;
    $owners = [];
    foreach ($result['scores'] as $score) if (isset($store['users'][$score['id']])) $owners[] = $score['id'];
    if (!$owners) return;
    $bots = [];
    foreach ($room['players'] as $p) if (!empty($p['bot'])) $bots[$p['id']] = true;
    $mode = $room['mode'] ?? 'points';
    $game = $room['game'] ?? null;
    $award = $result['pointsAward'] ?? null;
    $store['roundLog'][$rid] = [
        'id' => $rid, 'time' => rummy_now(), 'room' => $room['code'], 'round' => $room['round'],
        'mode' => $mode, 'target' => $room['target'] ?? 0, 'deal' => $mode === 'points' ? 0 : ($game['deal'] ?? 0),
        'gameOver' => $mode !== 'points' && !empty($game['over']), 'gameWinner' => $mode !== 'points' && !empty($game['over']) ? ($game['winner'] ?? null) : null,
        'gameWinnerName' => $mode !== 'points' && !empty($game['over']) ? ($game['winnerName'] ?? '') : '',
        'winner' => $result['winner'], 'winnerName' => $result['winnerName'], 'reason' => $result['reason'],
        'groups' => $result['groups'], 'indicator' => $room['indicator'] ?? null,
        'scores' => array_map(fn($s) => ['id' => $s['id'], 'name' => $s['name'], 'bot' => isset($bots[$s['id']]),
            'penalty' => $s['penalty'], 'total' => $s['total'], 'dropped' => $s['dropped'], 'hand' => $s['hand']], $result['scores']),
        'award' => is_array($award) && empty($award['deferred']) ? rummy_round_award($award) : null,
        'owners' => $owners,
    ];
    foreach ($owners as $id) {
        $list = $store['users'][$id]['roundLog'] ?? [];
        array_unshift($list, $rid);
        foreach (array_slice($list, RUMMY_ROUND_LOG_KEEP) as $old) rummy_release_round($store, $old, $id);
        $store['users'][$id]['roundLog'] = array_slice($list, 0, RUMMY_ROUND_LOG_KEEP);
    }
    rummy_stats_round($store, $room, $store['roundLog'][$rid]);
}
/** One player lets go of a record; the last one out deletes it. */
function rummy_release_round(array &$store, string $rid, string $id): void {
    if (!isset($store['roundLog'][$rid])) return;
    $owners = array_values(array_filter($store['roundLog'][$rid]['owners'], fn($owner) => $owner !== $id));
    if ($owners) $store['roundLog'][$rid]['owners'] = $owners; else unset($store['roundLog'][$rid]);
}
/** Record a round's play-points award after it is known (game wins are paid at the end). */
function rummy_record_award(array &$store, string $rid, ?array $award): void {
    if (!isset($store['roundLog'][$rid]) || !is_array($award)) return;
    $store['roundLog'][$rid]['award'] = rummy_round_award($award);
    if (!empty($award['game'])) rummy_stats_award($store, $store['roundLog'][$rid], $award);
}
/** The saved part of a points award: the winner, their gain and each player's signed change. */
function rummy_round_award(array $award): array {
    return ['winner' => $award['winner'] ?? null, 'amount' => (int)($award['amount'] ?? 0), 'deltas' => is_array($award['deltas'] ?? null) ? $award['deltas'] : []];
}
/** Your signed play-points change for a saved round; records saved before deltas existed paid only the winner. */
function rummy_round_delta(?array $award, string $id): int {
    if (!$award) return 0;
    if (isset($award['deltas'][$id])) return (int)$award['deltas'][$id];
    return ($award['winner'] ?? null) === $id ? (int)($award['amount'] ?? 0) : 0;
}
/**
 * The caller's own view of a record: other players' account IDs are replaced by
 * "you" and "winner" flags, so the history never exposes who owns which account.
 */
function rummy_round_view(array $record, string $id, bool $full): array {
    $mine = null;
    foreach ($record['scores'] as $score) if ($score['id'] === $id) { $mine = $score; break; }
    $award = $record['award'];
    $view = ['id' => $record['id'], 'time' => $record['time'], 'room' => $record['room'], 'round' => $record['round'],
        'mode' => $record['mode'], 'target' => $record['target'], 'deal' => $record['deal'],
        'winnerName' => $record['winnerName'], 'reason' => $record['reason'], 'won' => $record['winner'] === $id,
        'players' => count($record['scores']), 'practice' => count(array_filter($record['scores'], fn($s) => !$s['bot'])) < 2,
        'penalty' => $mine['penalty'] ?? null, 'total' => $mine['total'] ?? null, 'dropped' => (bool)($mine['dropped'] ?? false),
        'delta' => rummy_round_delta($award, $id), 'earned' => max(0, rummy_round_delta($award, $id)),
        'gameOver' => $record['gameOver'], 'gameWinnerName' => $record['gameWinnerName'], 'wonGame' => $record['gameOver'] && $record['gameWinner'] === $id];
    if (!$full) return $view;
    $view['indicator'] = $record['indicator'];
    $view['groups'] = $record['groups'];
    $view['scores'] = array_map(fn($s) => ['name' => $s['name'], 'you' => $s['id'] === $id, 'winner' => $s['id'] === $record['winner'], 'bot' => $s['bot'],
        'penalty' => $s['penalty'], 'total' => $s['total'], 'dropped' => $s['dropped'], 'hand' => $s['hand']], $record['scores']);
    return $view;
}
/** Newest first, 20 a page: summaries only, no hands. */
function rummy_round_list(array $store, string $id, int $offset = 0): array {
    $ids = array_values(array_filter($store['users'][$id]['roundLog'] ?? [], fn($rid) => isset($store['roundLog'][$rid])));
    return ['rounds' => array_map(fn($rid) => rummy_round_view($store['roundLog'][$rid], $id, false), array_slice($ids, $offset, 20)),
        'total' => count($ids), 'offset' => $offset];
}
/** One round with every hand, only for a player who was dealt into it. */
function rummy_round_detail(array $store, string $id, mixed $rid): array {
    rummy_require(is_string($rid) && preg_match('/^[a-f0-9]{32}$/D', $rid) === 1, 'Choose a round from your history.');
    $record = $store['roundLog'][$rid] ?? null;
    rummy_require($record !== null && in_array($rid, $store['users'][$id]['roundLog'] ?? [], true), 'That round is no longer in your history.');
    return rummy_round_view($record, $id, true);
}
