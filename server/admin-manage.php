<?php
declare(strict_types=1);

// Players, tables, suggestions and the log on the admin page. Loaded by admin.php; docs/ADMIN.md.
// It never shows cards, passwords, table passwords or table chat.

const RUMMY_ADMIN_PAGE = 25;
const RUMMY_ADMIN_LOG = 200;

function rummy_admin_note(array &$store, string $text, int $now): void {
    $store['adminLog'] = array_slice([['time' => $now, 'text' => $text], ...($store['adminLog'] ?? [])], 0, RUMMY_ADMIN_LOG);
}
function rummy_admin_player(array $store, mixed $username): string {
    $id = rummy_friend_lookup($store, $username);
    rummy_require($id !== null, 'That player is no longer here.');
    return $id;
}
/** What the open tab lists. */
function rummy_admin_page(array $store, array $query, int $now): array {
    $offset = filter_var($query['offset'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]) ?: 0;
    switch ($query['view'] ?? '') {
        case 'players': return rummy_admin_players($store, is_string($query['q'] ?? null) ? trim($query['q']) : '', $offset, $now);
        case 'player': return ['player' => rummy_admin_player_view($store, rummy_admin_player($store, $query['username'] ?? null), $now)];
        case 'tables': return ['tables' => array_map(fn($code) => rummy_admin_table($store, (string)$code), array_keys($store['rooms']))];
        case 'suggestions':
            $entries = $store['feedback'] ?? []; usort($entries, fn($a, $b) => [!empty($a['done']), $b['time']] <=> [!empty($b['done']), $a['time']]);
            return ['total' => count($entries), 'suggestions' => array_map(fn($one) => ['id' => $one['id'], 'category' => $one['category'], 'message' => $one['message'], 'time' => $one['time'], 'done' => !empty($one['done']),
                'name' => $store['users'][$one['userId']]['name'] ?? 'Deleted player', 'username' => $store['users'][$one['userId']]['username'] ?? null], array_slice($entries, $offset, RUMMY_ADMIN_PAGE))];
        case 'log': return ['log' => $store['adminLog'] ?? []];
    }
    return [];
}
function rummy_admin_players(array $store, string $search, int $offset, int $now): array {
    $match = fn($user) => $search === '' || stripos($user['name'], ltrim($search, '@')) !== false || str_contains($user['username'], strtolower(ltrim($search, '@')));
    $users = array_values(array_filter($store['users'], $match)); usort($users, fn($a, $b) => $b['createdAt'] <=> $a['createdAt']);
    $page = array_slice($users, $offset, RUMMY_ADMIN_PAGE); $presence = rummy_player_presence($store, array_map(fn($user) => ['id' => $user['id'], 'bot' => false], $page), $now);
    return ['total' => count($users), 'players' => array_map(fn($user) => ['name' => $user['name'], 'username' => $user['username'], 'points' => $user['points'], 'online' => $presence[$user['id']] === 'online', 'blocked' => !empty($user['blocked'])], $page)];
}
function rummy_admin_player_view(array $store, string $id, int $now): array {
    $user = $store['users'][$id]; $events = array_reverse(array_values(array_filter($store['pointEvents'], fn($event) => $event['userId'] === $id)));
    return ['name' => $user['name'], 'username' => $user['username'], 'points' => $user['points'], 'wins' => $user['wins'], 'roundsPlayed' => $user['roundsPlayed'], 'createdAt' => $user['createdAt'],
        'online' => rummy_player_presence($store, [['id' => $id, 'bot' => false]], $now)[$id] === 'online', 'blocked' => !empty($user['blocked']), 'friends' => count($user['friends'] ?? []),
        'phones' => count(rummy_push_phones($store, $id)), 'tables' => rummy_joined_codes($store, $id),
        'events' => array_map(fn($event) => ['type' => empty($event['admin']) ? $event['type'] : 'admin', 'amount' => $event['amount'], 'balance' => $event['balance'], 'time' => $event['time'], 'note' => $event['note'] ?? ''], array_slice($events, 0, 15))];
}
function rummy_admin_table(array $store, string $code): array {
    $room = $store['rooms'][$code];
    return ['code' => $code, 'game' => isset($room['kind']) ? game_name($room) : null, 'mode' => $room['mode'] ?? 'points', 'target' => $room['target'] ?? 0, 'status' => $room['status'], 'round' => $room['round'], 'quick' => !empty($room['quick']), 'updatedAt' => $room['updatedAt'],
        'players' => array_map(fn($p) => ['name' => $p['name'], 'username' => $store['users'][$p['id']]['username'] ?? null, 'bot' => $p['bot'], 'host' => $p['id'] === $room['host'], 'total' => $p['total']], $room['players'])];
}
/** The same as the player leaving by themselves: a round in progress costs them what leaving costs. */
function rummy_admin_unseat(array &$store, string $code, string $id): void {
    $room = &$store['rooms'][$code];
    rummy_leave($room, $id); rummy_settle($store, $room);
    if (!array_filter($room['players'], fn($p) => !$p['bot'])) unset($store['rooms'][$code]);
}
function rummy_admin_sign_out(array &$store, string $id): void {
    $store['sessions'] = array_filter($store['sessions'], fn($session) => $session['id'] !== $id);
    foreach (rummy_push_phones($store, $id) as $token) unset($store['push'][$token]);
}
function rummy_admin_delete(array &$store, string $id): void {
    foreach (rummy_joined_codes($store, $id) as $code) rummy_admin_unseat($store, $code, $id);
    rummy_admin_sign_out($store, $id);
    foreach ($store['users'][$id]['roundLog'] ?? [] as $rid) rummy_release_round($store, $rid, $id);
    $store['pointEvents'] = array_filter($store['pointEvents'], fn($event) => $event['userId'] !== $id);
    $store['usernames'] = array_filter($store['usernames'], fn($owner) => $owner !== $id);
    unset($store['users'][$id]);
    foreach ($store['users'] as &$user) {
        unset($user['friends'][$id], $user['friendIn'][$id]);
        if (isset($user['tableInvites'])) $user['tableInvites'] = array_filter($user['tableInvites'], fn($invite) => $invite['from'] !== $id);
    } unset($user);
}
/** Runs one action and returns its line for the log, or null when there is no such action. */
function rummy_admin_manage(array &$store, string $action, array $input): ?string {
    if (in_array($action, ['suggestionDone', 'deleteSuggestion'], true)) {
        $id = $input['id'] ?? null; rummy_require(is_string($id) && isset($store['feedback'][$id]), 'That suggestion is no longer here.');
        if ($action === 'deleteSuggestion') { unset($store['feedback'][$id]); return 'Deleted a suggestion.'; }
        $store['feedback'][$id]['done'] = ($input['done'] ?? null) === true; return $store['feedback'][$id]['done'] ? 'Marked a suggestion as done.' : 'Reopened a suggestion.';
    }
    if ($action === 'closeTable') {
        $code = $input['code'] ?? null; rummy_require(is_string($code) && isset($store['rooms'][$code]), 'That table is already closed.');
        unset($store['rooms'][$code]); return "Closed table $code. No points moved.";
    }
    if (!in_array($action, ['unseat', 'block', 'unblock', 'rename', 'resetPassword', 'points', 'signOut', 'deletePlayer'], true)) return null;
    $id = rummy_admin_player($store, $input['username'] ?? null); $user = &$store['users'][$id]; $who = $user['name'] . ' (@' . $user['username'] . ')';
    switch ($action) {
        case 'unseat':
            $code = $input['code'] ?? null; rummy_require(is_string($code) && isset($store['rooms'][$code]) && rummy_find($store['rooms'][$code], $id) !== null, 'They are no longer at that table.');
            rummy_admin_unseat($store, $code, $id); return "Removed $who from table $code.";
        case 'block':
            $user['blocked'] = true; foreach (rummy_joined_codes($store, $id) as $code) rummy_admin_unseat($store, $code, $id);
            rummy_admin_sign_out($store, $id); return "Blocked $who.";
        case 'unblock': unset($user['blocked']); return "Unblocked $who.";
        case 'rename':
            $name = rummy_name($input['name'] ?? null); $user['name'] = $name;
            foreach (rummy_joined_codes($store, $id) as $code) { $store['rooms'][$code]['players'][rummy_find($store['rooms'][$code], $id)]['name'] = $name; rummy_log($store['rooms'][$code], "$name has a new player name."); }
            return "Renamed $who to $name.";
        case 'resetPassword': $user['passwordHash'] = password_hash(rummy_account_password($input['password'] ?? null), PASSWORD_DEFAULT); rummy_admin_sign_out($store, $id); return "Set a new password for $who.";
        case 'points':
            $amount = $input['amount'] ?? null; $note = rummy_admin_text($input['note'] ?? null, 80, 'reason');
            rummy_require(is_int($amount) && $amount !== 0 && abs($amount) <= 100000, 'Enter a whole number from −100,000 to 100,000, not 0.');
            rummy_require($user['points'] + $amount >= 0, 'They have only ' . $user['points'] . ' points.');
            // Listed with the bonuses, which apps already installed know how to show.
            rummy_credit($store, $id, 'admin:' . bin2hex(random_bytes(12)), $amount, 'daily', ['admin' => true, 'note' => $note]);
            return ($amount > 0 ? "Gave $who $amount" : "Took " . -$amount . " from $who") . " points: $note";
        case 'signOut': rummy_admin_sign_out($store, $id); return "Signed $who out everywhere.";
        case 'deletePlayer': unset($user); rummy_admin_delete($store, $id); return "Deleted $who.";
    }
    return null;
}
