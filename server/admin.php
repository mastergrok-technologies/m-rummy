<?php
declare(strict_types=1);
require_once __DIR__ . '/admin-manage.php';

/**
 * The admin page (/admin, docs/ADMIN.md): settings and messages to every player. Off until data/admin.json holds
 * {"username": "...", "passwordHash": "..."}. Admin sign-ins are apart from player accounts: another cookie, eight hours.
 */
const RUMMY_ADMIN_SESSION_MS = 8 * 3600000;
const RUMMY_NOTICE_MS = 3 * 86400000;
/** Name on the page => [config key, lowest, highest], or [config key] for an on/off switch. */
const RUMMY_ADMIN_SETTINGS = ['signups' => ['signups'], 'newTables' => ['new_tables'], 'quickPlay' => ['quick_play'], 'pointValue' => ['point_value', 1, 100], 'maxRooms' => ['max_rooms', 1, 500],
    'turnSeconds' => ['turn_seconds', 20, 180], 'arrangeSeconds' => ['arrange_seconds', 20, 180], 'signupPoints' => ['signup_points', 0, 100000], 'dailyBonus' => ['daily_bonus', 10, 1000]];

/** Saved settings win over server/config.php. */
function rummy_admin_config(array $config, array $store): array {
    rummy_rule('turn_seconds', array_intersect_key($store['settings'] ?? [], RUMMY_RULES));
    return array_replace($config, $store['settings'] ?? []);
}
function rummy_admin_settings(array &$store, mixed $input): void {
    rummy_require(is_array($input) && count($input) === count(RUMMY_ADMIN_SETTINGS), 'Send every setting.');
    $saved = [];
    foreach (RUMMY_ADMIN_SETTINGS as $name => $rule) {
        $value = $input[$name] ?? null;
        if (count($rule) === 1) rummy_require(is_bool($value), 'Choose on or off for each switch.');
        else rummy_require(is_int($value) && $value >= $rule[1] && $value <= $rule[2], "Use whole numbers. $name can be $rule[1] to $rule[2].");
        $saved[$rule[0]] = $value;
    }
    $store['settings'] = $saved;
}
function rummy_admin_text(mixed $value, int $max, string $what): string {
    rummy_require(is_string($value) && strlen($value) <= $max * 4 && preg_match('//u', $value) === 1, "Write a $what of 1–$max characters.");
    $value = trim(preg_replace('/[\x00-\x1f\x7f]+/u', ' ', $value));
    rummy_require($value !== '' && count(preg_split('//u', $value, -1, PREG_SPLIT_NO_EMPTY)) <= $max, "Write a $what of 1–$max characters.");
    return $value;
}
/** Players see it on the website's home page; rummy_push_news sends it to every phone with alerts. */
function rummy_admin_notify(array &$store, array $input, int $now): void {
    $notice = ['id' => bin2hex(random_bytes(8)), 'title' => rummy_admin_text($input['title'] ?? null, 60, 'title'), 'body' => rummy_admin_text($input['body'] ?? null, 240, 'message'), 'time' => $now, 'phones' => count($store['push'] ?? [])];
    $store['notices'] = array_slice([$notice, ...($store['notices'] ?? [])], 0, 20);
}
/** The newest message, while players should still see it. */
function rummy_notice(array $store, int $now): ?array {
    $notice = $store['notices'][0] ?? null;
    if ($notice === null || !empty($notice['removed']) || $now - $notice['time'] > RUMMY_NOTICE_MS) return null;
    return ['id' => $notice['id'], 'title' => $notice['title'], 'body' => $notice['body'], 'time' => $notice['time']];
}
/** The sign-in on the server: the file's password until it is changed on the page. A new file always wins. */
function rummy_admin_account(array $store, array $config): ?array {
    $file = ($config['data_dir'] ?? '') . '/admin.json';
    $saved = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    if (!is_string($saved['username'] ?? null) || !is_string($saved['passwordHash'] ?? null) || password_get_info($saved['passwordHash'])['algoName'] === 'unknown') return null;
    $from = hash('sha256', $saved['passwordHash']); $own = $store['admin'] ?? null;
    return ['username' => strtolower(trim($saved['username'])), 'from' => $from, 'hash' => ($own['from'] ?? '') === $from ? $own['hash'] : $saved['passwordHash']];
}
function rummy_admin_view(array $store, array $config, ?array $session, int $now): array {
    if ($session === null) return ['signedIn' => false];
    $settings = [];
    foreach (RUMMY_ADMIN_SETTINGS as $name => $rule) $settings[$name] = $config[$rule[0]] ?? RUMMY_RULES[$rule[0]] ?? true;
    $phones = array_filter($store['push'] ?? [], fn($phone) => isset($store['users'][$phone['user']]));
    return ['signedIn' => true, 'csrf' => $session['csrf'], 'settings' => $settings, 'notices' => $store['notices'] ?? [], 'showing' => rummy_notice($store, $now)['id'] ?? null,
        'alerts' => is_file(($config['data_dir'] ?? '') . '/firebase.json'),
        'counts' => ['players' => count($store['users']), 'tables' => count($store['rooms']), 'playing' => count(array_filter($store['rooms'], fn($room) => $room['status'] === 'playing')), 'phones' => count($phones)]];
}
function rummy_admin_route(array &$store, array $config, string $method, array $input, string $ip, int $now): array {
    $account = rummy_admin_account($store, $config); $token = $_COOKIE['mr_admin'] ?? '';
    $key = is_string($token) ? hash('sha256', $token) : ''; $session = $store['adminSessions'][$key] ?? null;
    // A changed password ends every earlier sign-in.
    if ($account === null || $session === null || $session['expires'] < $now || !hash_equals(hash('sha256', $account['hash']), $session['for'])) $session = null;
    if ($method === 'GET') return rummy_admin_view($store, $config, $session, $now) + ($session === null ? [] : rummy_admin_page($store, $_GET, $now));
    $origin = $_SERVER['HTTP_ORIGIN'] ?? ''; $expected = ($config['app_origin'] ?? '') ?: 'http://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
    if ($origin && $origin !== $expected) throw new RummyApiError('Request verification failed. Reload the page.', 403);
    $cookie = fn(string $value, int $until) => setcookie('mr_admin', $value, ['expires' => intdiv($until, 1000), 'path' => '/api/admin', 'secure' => $config['secure_cookies'], 'httponly' => true, 'samesite' => 'Strict']);
    $action = $input['action'] ?? null;
    if ($action === 'login') {
        // Few tries for one address, and few from everywhere together: this one account controls the whole site.
        rummy_limit($store, 'admin:' . hash('sha256', $ip), 6, 900000); rummy_limit($store, 'admin-all', 40, 3600000);
        if ($account === null) throw new RummyApiError('The admin page is not set up on this server yet.', 503);
        [$name, $password] = [$input['username'] ?? null, $input['password'] ?? null];
        $right = is_string($password) && strlen($password) <= 72 && password_verify($password, $account['hash']);
        if (!is_string($name) || !hash_equals($account['username'], strtolower(trim($name))) || !$right) throw new RummyApiError('Incorrect username or password.', 401);
        unset($store['limits']['admin:' . hash('sha256', $ip)]);
        $token = bin2hex(random_bytes(32)); $session = ['csrf' => bin2hex(random_bytes(24)), 'expires' => $now + RUMMY_ADMIN_SESSION_MS, 'for' => hash('sha256', $account['hash'])];
        $store['adminSessions'] = array_filter($store['adminSessions'] ?? [], fn($old) => $old['expires'] > $now) + [hash('sha256', $token) => $session];
        $cookie($token, $session['expires']); rummy_admin_note($store, 'Signed in.', $now);
        return rummy_admin_view($store, $config, $session, $now);
    }
    if ($session === null) throw new RummyApiError('Sign in to the admin page.', 401);
    if (!hash_equals($session['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) throw new RummyApiError('Request verification failed. Reload the page.', 403);
    switch ($action) {
        case 'logout': unset($store['adminSessions'][$key]); $cookie('', 1000); return ['signedIn' => false];
        case 'settings': rummy_admin_settings($store, $input['settings'] ?? null); rummy_admin_note($store, 'Changed the settings.', $now); break;
        case 'notify': rummy_limit($store, 'admin-notify', 10, 3600000); rummy_admin_notify($store, $input, $now); rummy_admin_note($store, 'Sent a message to all players: ' . $store['notices'][0]['title'], $now); break;
        case 'removeNotice': if (isset($store['notices'][0])) $store['notices'][0]['removed'] = true; rummy_admin_note($store, 'Removed the message from the website.', $now); break;
        case 'password':
            rummy_limit($store, 'admin-password', 6, 900000);
            $next = $input['newPassword'] ?? null;
            rummy_require(is_string($input['password'] ?? null) && password_verify($input['password'], $account['hash']), 'Incorrect current password.');
            rummy_require(is_string($next) && strlen($next) >= 10 && strlen($next) <= 72, 'Use a new password with 10–72 characters.');
            $store['admin'] = ['from' => $account['from'], 'hash' => password_hash($next, PASSWORD_DEFAULT)];
            $store['adminSessions'] = [$key => ['for' => hash('sha256', $store['admin']['hash'])] + $session]; rummy_admin_note($store, 'Changed the admin password.', $now); break;
        default:
            $line = is_string($action) ? rummy_admin_manage($store, $action, $input) : null;
            if ($line === null) throw new RummyApiError('Unknown admin action.');
            rummy_admin_note($store, $line, $now);
    }
    return rummy_admin_view($store, rummy_admin_config($config, $store), $session, $now);
}
