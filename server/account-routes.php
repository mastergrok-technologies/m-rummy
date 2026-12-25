<?php
declare(strict_types=1);

/**
 * Signed-in account pages: profile, friends, daily bonus, My rounds and the leaderboard.
 * Returns the response, or null when the route is not one of these (rummy_handle goes on).
 */
function rummy_account_route(array &$store, string $route, string $method, array $input, ?array $session, string $id): ?array {
    if (!in_array($route, ['profile', 'friends', 'bonus', 'rounds', 'leaderboard'], true)) return null;
    if ($route === 'profile') {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to view your profile.', 401);
        if ($method === 'POST') {
            rummy_require(count($input) === 1 && array_key_exists('avatar', $input), 'Only avatar changes are supported.');
            rummy_set_avatar($store, $id, $input['avatar']);
            return rummy_profile($store, $id);
        }
        $offset = filter_var($_GET['offset'] ?? 0, FILTER_VALIDATE_INT);
        rummy_require($offset !== false && $offset >= 0 && $offset <= 1000000, 'Invalid history page.');
        $filter = $_GET['filter'] ?? 'all';
        rummy_require(is_string($filter), 'Choose a valid history filter.');
        return rummy_profile($store, $id, $offset, $filter);
    }
    if ($route === 'friends') {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to see your friends.', 401);
        if ($method === 'GET') { rummy_limit($store, "friends:$id", 60); return rummy_friends_view($store, $id); }
        $op = $input['op'] ?? null;
        rummy_require(is_string($op) && in_array($op, ['request', 'accept', 'decline', 'remove', 'invite', 'dismiss'], true), 'Choose a friends action.');
        if ($op === 'request') rummy_limit($store, "friend-request:$id", 20, 600000);
        else rummy_limit($store, "friends-change:$id", 40);
        $extra = match ($op) {
            'request' => rummy_friend_request($store, $id, isset($input['player']) ? rummy_player_username($store, $input['player']) : $input['username'] ?? null),
            'invite' => rummy_friend_invite($store, $id, $input['username'] ?? null, $input['code'] ?? null),
            default => [],
        };
        if ($op === 'accept' || $op === 'decline') rummy_friend_answer($store, $id, $input['username'] ?? null, $op === 'accept');
        if ($op === 'remove') rummy_friend_remove($store, $id, $input['username'] ?? null);
        if ($op === 'dismiss') rummy_invite_dismiss($store, $id, $input['invite'] ?? null);
        return $extra + rummy_friends_view($store, $id);
    }
    if ($route === 'bonus') {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to claim your daily bonus.', 401);
        if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
        rummy_require($input === ['claim' => true], 'Send a bonus claim.');
        rummy_limit($store, "bonus:$id", 10);
        return rummy_claim_bonus($store, $id);
    }
    if ($route === 'rounds') {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to see your rounds.', 401);
        if ($method !== 'GET') throw new RummyApiError('Method not allowed.', 405);
        rummy_limit($store, "rounds:$id", 60);
        if (isset($_GET['id'])) return rummy_round_detail($store, $id, $_GET['id']);
        $offset = filter_var($_GET['offset'] ?? 0, FILTER_VALIDATE_INT);
        rummy_require($offset !== false && $offset >= 0 && $offset <= 1000, 'Invalid history page.');
        return rummy_round_list($store, $id, $offset);
    }
    if ($route === 'leaderboard') {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to see the leaderboard.', 401);
        if ($method !== 'GET') throw new RummyApiError('Method not allowed.', 405);
        rummy_limit($store, "leaderboard:$id", 30);
        return rummy_leaderboard($store, $id, $_GET['period'] ?? 'week', null, ($_GET['friends'] ?? '') === '1');
    }
    return null;
}
