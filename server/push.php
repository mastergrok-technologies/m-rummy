<?php
declare(strict_types=1);

/**
 * Alerts on the phone app while it is closed, through Firebase Cloud Messaging. Off until the project's
 * service account key is saved as data/firebase.json. Phones are kept in $store['push'][token], apart from the
 * accounts, so no profile or poll can ever include them.
 */
const RUMMY_PUSH_PHONES = 5;

function rummy_push_route(array &$store, string $id, array $input, int $now): array {
    $token = $input['token'] ?? null; $on = $input['on'] ?? null;
    rummy_require(is_string($token) && preg_match('/^[A-Za-z0-9_:\-]{20,400}$/D', $token) === 1 && is_bool($on), 'Invalid phone for alerts.');
    rummy_limit($store, "push:$id", 20);
    // A phone belongs to whoever signed in on it last.
    if ($on || ($store['push'][$token]['user'] ?? null) === $id) unset($store['push'][$token]);
    if ($on) $store['push'][$token] = ['user' => $id, 'time' => $now];
    foreach (array_slice(rummy_push_phones($store, $id), 0, -RUMMY_PUSH_PHONES) as $old) unset($store['push'][$old]);
    return ['ok' => true];
}
/** Oldest first. */
function rummy_push_phones(array $store, string $id): array {
    return array_map('strval', array_keys(array_filter($store['push'] ?? [], fn($phone) => $phone['user'] === $id)));
}
/** Who a table is waiting for: the player to move, or everyone still arranging after a declaration. */
function rummy_push_waiting(?array $room): array {
    if (($room['status'] ?? '') !== 'playing' || game_together($room)) return [];
    if ($room['phase'] === 'arrange') return array_fill_keys(rummy_arranging($room), 'arrange:' . $room['round']);
    $player = $room['players'][$room['turn']];
    return $player['bot'] ? [] : [$player['id'] => 'turn:' . $room['round']];
}
/** What one request changed that a player who is not looking would want to know. */
function rummy_push_news(array $before, array $store, int $now): array {
    if (empty($store['push'])) return [];
    $news = [];
    $notice = $store['notices'][0] ?? null;
    if ($notice !== null && $notice['id'] !== ($before['notices'][0]['id'] ?? null)) foreach (array_unique(array_column($store['push'], 'user')) as $id) {
        if (isset($store['users'][$id])) $news[] = ['user' => (string)$id, 'title' => $notice['title'], 'body' => $notice['body'], 'code' => '', 'ttl' => 86400, 'tag' => 'news'];
    }
    foreach ($store['rooms'] as $code => $room) {
        $old = $before['rooms'][$code] ?? null;
        if ($old !== null && $old['version'] === $room['version']) continue;
        $known = rummy_push_waiting($old);
        foreach (rummy_push_waiting($room) as $id => $why) {
            if (($known[$id] ?? '') === $why) continue;
            $arrange = $room['phase'] === 'arrange' ? $room['players'][rummy_find($room, $room['showdown']['id'])]['name'] : null;
            $news[] = ['user' => (string)$id, 'title' => $arrange !== null ? "$arrange declared" : 'It’s your turn',
                'body' => $arrange !== null ? 'Arrange your cards and submit them.' : "Table $code is waiting for you.", 'code' => (string)$code, 'ttl' => max(1, intdiv($room['deadline'] - $now, 1000))];
        }
    }
    foreach ($store['users'] as $id => $user) {
        $id = (string)$id; $old = $before['users'][$id] ?? [];
        foreach (array_diff_key($user['tableInvites'] ?? [], $old['tableInvites'] ?? []) as $invite) {
            $news[] = ['user' => $id, 'title' => $store['users'][$invite['from']]['name'] . ' invited you to play', 'body' => 'Open M Rummy to join their table.', 'code' => '', 'ttl' => intdiv(RUMMY_TABLE_INVITE_MS, 1000)];
        }
        foreach (array_keys(array_diff_key($user['friendIn'] ?? [], $old['friendIn'] ?? [])) as $from) {
            $news[] = ['user' => $id, 'title' => $store['users'][$from]['name'] . ' wants to be friends', 'body' => 'Open M Rummy to answer.', 'code' => '', 'ttl' => 86400];
        }
    }
    if (!$news) return [];
    $presence = rummy_player_presence($store, array_map(fn($one) => ['id' => $one['user'], 'bot' => false], $news), $now);
    $messages = [];
    foreach ($news as $one) {
        // A message to everyone also reaches a player whose browser is open: the phone app hides it while in use.
        if ($presence[$one['user']] === 'online' && !isset($one['tag'])) continue;
        foreach (rummy_push_phones($store, $one['user']) as $token) $messages[] = ['token' => $token] + $one;
    }
    return $messages;
}
/** The answer has gone out and the storage lock is free: a slow Google never holds up a game. */
function rummy_push_send(array $config, array $messages): void {
    $file = $config['data_dir'] . '/firebase.json';
    if (!$messages || !is_file($file) || !function_exists('curl_init')) return;
    set_time_limit(300);
    try {
        $account = json_decode((string)file_get_contents($file), true, 8, JSON_THROW_ON_ERROR);
        // HTTP tests only, like RUMMY_TEST_VOICE.
        $base = getenv('RUMMY_TEST_DATA_DIR') ? (string)getenv('RUMMY_TEST_PUSH_URL') : 'https://fcm.googleapis.com';
        $access = rummy_push_access($config['data_dir'] . '/firebase-access.json', $account);
        foreach ($messages as $one) {
            $message = ['token' => $one['token'], 'notification' => ['title' => $one['title'], 'body' => $one['body']], 'data' => ['code' => $one['code']],
                'android' => ['priority' => 'HIGH', 'ttl' => $one['ttl'] . 's', 'notification' => ['channel_id' => 'game', 'tag' => $one['tag'] ?? ($one['code'] ?: 'friends')]]];
            rummy_push_post("$base/v1/projects/{$account['project_id']}/messages:send", json_encode(['message' => $message], JSON_THROW_ON_ERROR), ['Content-Type: application/json', "Authorization: Bearer $access"]);
        }
    } catch (Throwable $e) { error_log('M Rummy alerts: ' . $e->getMessage()); }
}
/** Google's one-hour pass, kept until shortly before it runs out. */
function rummy_push_access(string $cache, array $account): string {
    $saved = is_file($cache) ? json_decode((string)file_get_contents($cache), true) : null;
    if (is_array($saved) && ($saved['until'] ?? 0) > time() && ($saved['for'] ?? '') === $account['client_email']) return $saved['token'];
    $part = fn(string $text) => rtrim(strtr(base64_encode($text), '+/', '-_'), '=');
    $claim = $part(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . $part(json_encode(['iss' => $account['client_email'], 'scope' => 'https://www.googleapis.com/auth/firebase.messaging',
        'aud' => $account['token_uri'], 'iat' => time(), 'exp' => time() + 3600], JSON_UNESCAPED_SLASHES));
    if (!openssl_sign($claim, $signature, $account['private_key'], OPENSSL_ALGO_SHA256)) throw new LogicException('The service account key cannot sign.');
    $reply = json_decode(rummy_push_post($account['token_uri'], http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $claim . '.' . $part($signature)]), []), true);
    if (!is_string($reply['access_token'] ?? null)) throw new LogicException('Google refused the service account.');
    $temp = $cache . '.' . bin2hex(random_bytes(4));
    file_put_contents($temp, json_encode(['token' => $reply['access_token'], 'until' => time() + (int)($reply['expires_in'] ?? 3600) - 300, 'for' => $account['client_email']]));
    chmod($temp, 0600); rename($temp, $cache);
    return $reply['access_token'];
}
function rummy_push_post(string $url, string $body, array $headers): string {
    // One connection for a whole batch.
    static $curl = null; $curl ??= curl_init();
    curl_setopt_array($curl, [CURLOPT_URL => $url, CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5]);
    $reply = curl_exec($curl); $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    // A phone that removed the app answers 404 for good; everything else is worth a line in the log.
    if ($status !== 200 && $status !== 404) error_log("M Rummy alerts: HTTP $status");
    return is_string($reply) ? $reply : '';
}
