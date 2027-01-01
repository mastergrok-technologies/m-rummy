<?php
declare(strict_types=1);

/**
 * Friends and table invites (docs/FRIENDS.md).
 *
 * users[id].friends       [friendId => sinceMs]        mutual, both sides
 * users[id].friendIn      [fromId => timeMs]           requests waiting for this user
 * users[id].tableInvites  [inviteId => invite]         invites to a table, 15 minutes each
 *
 * A request names a username. The reply is the same whether or not that username
 * exists. The Players list shows every account's display name and avatar with a
 * stand-in key, never the username people sign in with. Only accepted friends see
 * each other's username and online status.
 */
const RUMMY_FRIENDS_MAX = 100;
const RUMMY_FRIEND_REQUESTS_MAX = 50;
const RUMMY_TABLE_INVITES_MAX = 20;
const RUMMY_TABLE_INVITE_MS = 900000;

/** The account behind a username, or null; never an error, so callers can answer uniformly. */
function rummy_friend_lookup(array $store, mixed $username): ?string {
    if (!is_string($username)) return null;
    $username = strtolower(trim(ltrim(trim($username), '@')));
    if (!preg_match('/^[a-z0-9_]{3,24}$/', $username)) return null;
    $id = $store['usernames'][$username] ?? null;
    return is_string($id) && isset($store['users'][$id]) ? $id : null;
}
/** Stands for an account on the Players list, so its username stays private. */
function rummy_player_key(string $id): string { return substr(hash('sha256', "player:$id"), 0, 16); }
/** The username behind a Players list key; an unknown key reads like an unknown username. */
function rummy_player_username(array $store, mixed $key): string {
    foreach ($store['users'] as $id => $user) if (rummy_player_key((string)$id) === $key) return $user['username'];
    throw new RuntimeException('That player is no longer here.');
}
/** Everyone you could still add, by name; `asked` when your request is waiting. */
function rummy_friend_people(array $store, string $id): array {
    $people = [];
    foreach ($store['users'] as $other => $user) {
        $other = (string)$other;
        if ($other === $id || rummy_are_friends($store, $id, $other) || isset($store['users'][$id]['friendIn'][$other])) continue;
        $people[] = ['key' => rummy_player_key($other), 'name' => $user['name'], 'avatar' => rummy_public_avatar($user), 'asked' => isset($user['friendIn'][$id])];
    }
    usort($people, fn($a, $b) => strcasecmp($a['name'], $b['name']));
    return $people;
}
function rummy_friend_username(mixed $username): void {
    rummy_require(is_string($username) && preg_match('/^@?[a-z0-9_]{3,24}$/i', trim($username)) === 1, 'Enter your friend’s username: 3–24 letters, numbers or underscores.');
}
function rummy_are_friends(array $store, string $a, string $b): bool {
    return isset($store['users'][$a]['friends'][$b]);
}
function rummy_befriend(array &$store, string $a, string $b, int $now): void {
    foreach ([[$a, $b], [$b, $a]] as [$x, $y]) {
        $store['users'][$x]['friends'] ??= [];
        $store['users'][$x]['friends'][$y] = $now;
        unset($store['users'][$x]['friendIn'][$y]);
    }
    rummy_check_badges($store, $a); rummy_check_badges($store, $b);
}
/** Ask to be friends. Unknown names, yourself and existing friends all get the same quiet success. */
function rummy_friend_request(array &$store, string $id, mixed $username, ?int $now = null): array {
    $now ??= rummy_now();
    rummy_friend_username($username);
    $target = rummy_friend_lookup($store, $username);
    if ($target === null || $target === $id || rummy_are_friends($store, $id, $target)) return ['sent' => true];
    // They already asked you: accepting is what both want.
    if (isset($store['users'][$id]['friendIn'][$target])) {
        rummy_require(count($store['users'][$id]['friends'] ?? []) < RUMMY_FRIENDS_MAX && count($store['users'][$target]['friends'] ?? []) < RUMMY_FRIENDS_MAX, 'Friend list full (100 friends).');
        rummy_befriend($store, $id, $target, $now);
        return ['sent' => true];
    }
    rummy_require(count($store['users'][$id]['friends'] ?? []) < RUMMY_FRIENDS_MAX, 'Friend list full (100 friends).');
    $waiting = $store['users'][$target]['friendIn'] ?? [];
    if (!isset($waiting[$id]) && count($waiting) < RUMMY_FRIEND_REQUESTS_MAX) {
        $store['users'][$target]['friendIn'] = $waiting + [$id => $now];
    }
    return ['sent' => true];
}
function rummy_friend_answer(array &$store, string $id, mixed $username, bool $accept, ?int $now = null): void {
    $from = rummy_friend_lookup($store, $username);
    rummy_require($from !== null && isset($store['users'][$id]['friendIn'][$from]), 'That friend request is no longer waiting.');
    if (!$accept) { unset($store['users'][$id]['friendIn'][$from]); return; }
    rummy_require(count($store['users'][$id]['friends'] ?? []) < RUMMY_FRIENDS_MAX, 'Friend list full (100 friends).');
    rummy_require(count($store['users'][$from]['friends'] ?? []) < RUMMY_FRIENDS_MAX, 'Their friend list is full.');
    rummy_befriend($store, $id, $from, $now ?? rummy_now());
}
/** Unfriend both ways, and drop any table invites between the two. */
function rummy_friend_remove(array &$store, string $id, mixed $username): void {
    $other = rummy_friend_lookup($store, $username);
    rummy_require($other !== null && rummy_are_friends($store, $id, $other), 'That player is not on your friends list.');
    foreach ([[$id, $other], [$other, $id]] as [$x, $y]) {
        unset($store['users'][$x]['friends'][$y]);
        $store['users'][$x]['tableInvites'] = array_filter($store['users'][$x]['tableInvites'] ?? [], fn($invite) => $invite['from'] !== $y);
    }
}
/** Invite a friend to a table you sit at. A repeat invite to the same table refreshes the old one. */
function rummy_friend_invite(array &$store, string $id, mixed $username, mixed $code, ?int $now = null): array {
    $now ??= rummy_now();
    $friend = rummy_friend_lookup($store, $username);
    rummy_require($friend !== null && rummy_are_friends($store, $id, $friend), 'You can invite players on your friends list.');
    rummy_require(is_string($code) && preg_match(RUMMY_CODE_PATTERN, $code) === 1, 'Choose one of your tables.');
    $code = strtoupper($code); $room = $store['rooms'][$code] ?? null;
    rummy_require($room !== null && rummy_find($room, $id) !== null, 'Choose one of your tables.');
    rummy_require(rummy_find($room, $friend) === null, 'Your friend is already at this table.');
    rummy_require(count($room['players']) < rummy_capacity($room), 'This table is full.');
    $invites = array_filter(rummy_live_invites($store['users'][$friend], $now), fn($invite) => !($invite['from'] === $id && $invite['code'] === $code));
    if (count($invites) >= RUMMY_TABLE_INVITES_MAX) { uasort($invites, fn($a, $b) => $a['time'] <=> $b['time']); array_shift($invites); }
    $inviteId = bin2hex(random_bytes(8));
    $invites[$inviteId] = ['id' => $inviteId, 'from' => $id, 'code' => $code, 'mode' => $room['mode'] ?? 'points', 'target' => $room['target'] ?? 0, 'time' => $now] + (isset($room['kind']) ? ['kind' => $room['kind']] : []);
    $store['users'][$friend]['tableInvites'] = $invites;
    return ['invited' => true, 'expiresAt' => $now + RUMMY_TABLE_INVITE_MS];
}
/** The friends picked while creating a table. One who cannot be asked any more never stops the table. */
function rummy_invite_all(array &$store, string $id, mixed $usernames, string $code): void {
    foreach (is_array($usernames) ? array_slice($usernames, 0, 5) : [] as $username) {
        try { rummy_friend_invite($store, $id, $username, $code); } catch (RuntimeException) { /* No longer a friend. */ }
    }
}
function rummy_live_invites(array $user, int $now): array {
    return array_filter($user['tableInvites'] ?? [], fn($invite) => $now - $invite['time'] < RUMMY_TABLE_INVITE_MS);
}
/** Use an invite to join its table without the table password. Throws if it is not yours, expired or for another table. */
function rummy_take_invite(array &$store, string $id, mixed $inviteId, string $code, ?int $now = null): void {
    $now ??= rummy_now();
    rummy_require(is_string($inviteId) && preg_match('/^[a-f0-9]{16}$/D', $inviteId) === 1, 'That invite has expired. Ask your friend to invite you again.');
    $invite = rummy_live_invites($store['users'][$id] ?? [], $now)[$inviteId] ?? null;
    rummy_require($invite !== null && $invite['code'] === $code, 'That invite has expired. Ask your friend to invite you again.');
    unset($store['users'][$id]['tableInvites'][$inviteId]);
}
function rummy_invite_dismiss(array &$store, string $id, mixed $inviteId): void {
    if (is_string($inviteId)) unset($store['users'][$id]['tableInvites'][$inviteId]);
}
/** What each poll carries: waiting requests and live invites, with only the sender's display name. */
function rummy_social_summary(array $store, string $id, ?int $now = null): array {
    $now ??= rummy_now(); $user = $store['users'][$id] ?? [];
    $invites = [];
    foreach (rummy_live_invites($user, $now) as $invite) {
        $from = $store['users'][$invite['from']] ?? null;
        if ($from === null || !rummy_are_friends($store, $id, $invite['from'])) continue;
        // Nothing to join once the table is closed or full, or you already sit there.
        $room = $store['rooms'][$invite['code']] ?? null;
        if ($room === null || rummy_find($room, $id) !== null || count($room['players']) >= rummy_capacity($room) || !game_shown($room)) continue;
        $invites[] = ['id' => $invite['id'], 'fromName' => $from['name'], 'code' => $invite['code'], 'mode' => $invite['mode'], 'target' => $invite['target'],
            'time' => $invite['time'], 'expiresAt' => $invite['time'] + RUMMY_TABLE_INVITE_MS] + (isset($invite['kind']) ? ['kind' => $invite['kind']] : []);
    }
    usort($invites, fn($a, $b) => $b['time'] <=> $a['time']);
    return ['requests' => count($user['friendIn'] ?? []), 'invites' => $invites];
}
/** The Friends page: friends (online first), waiting requests and live invites. */
function rummy_friends_view(array $store, string $id, ?int $now = null): array {
    $now ??= rummy_now(); $user = $store['users'][$id];
    $card = fn(string $other) => ['username' => $store['users'][$other]['username'], 'name' => $store['users'][$other]['name'], 'avatar' => rummy_public_avatar($store['users'][$other])];
    $ids = array_values(array_filter(array_map('strval', array_keys($user['friends'] ?? [])), fn($other) => isset($store['users'][$other])));
    $presence = rummy_player_presence($store, array_map(fn($other) => ['id' => $other, 'bot' => false], $ids), $now);
    $mine = rummy_joined_codes($store, $id);
    $order = ['online' => 0, 'away' => 1, 'unknown' => 2, 'offline' => 2];
    $friends = array_map(fn($other) => $card($other) + ['presence' => $presence[$other] === 'unknown' ? 'offline' : $presence[$other], 'since' => $user['friends'][$other],
        // Your tables where this friend already sits, or holds a live invite from you.
        'seated' => array_values(array_filter($mine, fn($code) => rummy_find($store['rooms'][$code], $other) !== null)),
        'invited' => array_values(array_column(array_filter(rummy_live_invites($store['users'][$other], $now), fn($invite) => $invite['from'] === $id), 'code'))], $ids);
    usort($friends, fn($a, $b) => [$order[$a['presence']], strtolower($a['name'])] <=> [$order[$b['presence']], strtolower($b['name'])]);
    $requests = [];
    foreach ($user['friendIn'] ?? [] as $from => $time) if (isset($store['users'][(string)$from])) $requests[] = $card((string)$from) + ['time' => $time];
    return ['friends' => $friends, 'people' => rummy_friend_people($store, $id), 'requests' => $requests] + rummy_social_summary($store, $id, $now);
}
