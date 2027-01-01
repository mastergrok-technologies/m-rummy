<?php
declare(strict_types=1);
require_once __DIR__ . '/accounts.php';
require_once __DIR__ . '/feedback.php';
require_once __DIR__ . '/presence.php';
require_once __DIR__ . '/account-routes.php';
require_once __DIR__ . '/account-security.php';
require_once __DIR__ . '/quickplay.php';
require_once __DIR__ . '/push.php';
require_once __DIR__ . '/admin.php';

final class RummyApiError extends RuntimeException {
    public function __construct(string $message, public int $status = 400, public ?array $state = null) { parent::__construct($message); }
}
function rummy_limit(array &$store, string $key, int $max, int $period = 60000): void {
    $now = rummy_now();
    if (!isset($store['limits'][$key]) || $store['limits'][$key]['until'] < $now) $store['limits'][$key] = ['count' => 0, 'until' => $now + $period];
    if (++$store['limits'][$key]['count'] > $max) throw new RummyApiError('Too many requests. Please wait a minute.', 429);
}
/** One game at a time: a player leaves their table before taking a seat at another. */
function rummy_table_limit(array $config): int { return max(1, (int)($config['max_tables'] ?? 1)); }
function rummy_joined_codes(array $store, string $id): array {
    $codes = [];
    foreach ($store['rooms'] as $code => $room) if (rummy_find($room, $id) !== null) $codes[] = (string)$code;
    return $codes;
}
function rummy_current(array $store, string $id): ?string {
    return rummy_joined_codes($store, $id)[0] ?? null;
}
function rummy_tables_view(array &$store, string $id, string $selected = '', array $config = []): array {
    $tables = []; $active = null;
    foreach (rummy_joined_codes($store, $id) as $code) {
        $room = &$store['rooms'][$code];
        if (!game_shown($room)) { unset($room); continue; }
        // Resolve deadlines for inactive tables too, under the same storage lock.
        rummy_tick($room); rummy_settle($store, $room); rummy_quick_tick($store, $room, $config);
        $me = $room['players'][rummy_find($room, $id)];
        $tables[] = ['code' => $code, 'version' => $room['version'], 'round' => $room['round'],
            'status' => $room['status'], 'phase' => $room['phase'], 'deadline' => $room['deadline'],
            'yourTurn' => game_together($room) ? false : ($room['phase'] === 'arrange' ? in_array($id, rummy_arranging($room), true) : $room['status'] === 'playing' && !$me['dropped'] && $room['players'][$room['turn']]['id'] === $id),
            'dropped' => $me['dropped'], 'playerCount' => count($room['players']),
            'mode' => $room['mode'] ?? 'points', 'target' => $room['target'] ?? 0,
            'gameDeal' => $room['game']['deal'] ?? 0, 'gameOver' => !empty($room['game']['over']), 'quick' => !empty($room['quick']), 'kind' => $room['kind'] ?? 'rummy', 'max' => rummy_capacity($room)];
        if ($code === $selected) $active = $code;
        unset($room);
    }
    $active = $active !== null ? rummy_room_view($store, $store['rooms'][$active], $id, $config) : null;
    // Every client polls this, on every page: the balance must follow wins
    // settled at any table, including ones that are not open on screen.
    return ['tables' => $tables, 'active' => $active, 'account' => rummy_account_summary($store, $id),
        'tableLimit' => rummy_table_limit($config), 'serverTime' => rummy_now(), 'notice' => rummy_notice($store, rummy_now())];
}
function rummy_session_cookie(string $token, array $session, array $config): void {
    setcookie('mr_session', $token, ['expires' => (int)($session['expires'] / 1000), 'path' => '/', 'secure' => $config['secure_cookies'], 'httponly' => true, 'samesite' => 'Strict']);
}
function rummy_session_view(array $store, array $session, array $config = []): array {
    $rooms = array_values(array_filter(rummy_joined_codes($store, $session['id']), fn($code) => game_shown($store['rooms'][$code])));
    return ['id' => $session['id'], 'csrf' => $session['csrf'], 'room' => $rooms[0] ?? null,
        'rooms' => $rooms, 'tableLimit' => rummy_table_limit($config),
        'account' => !empty($session['accountId']) ? rummy_profile($store, $session['id']) : null];
}
function rummy_rotate_session(array &$store, string $oldToken, string $id, bool $signedIn, array $config): array {
    unset($store['sessions'][$oldToken]);
    $token = bin2hex(random_bytes(32));
    $session = ['id' => $id, 'csrf' => bin2hex(random_bytes(24)), 'expires' => rummy_now() + 30 * 86400000, 'accountId' => $signedIn ? $id : null];
    $store['sessions'][$token] = $session; rummy_session_cookie($token, $session, $config);
    return rummy_session_view($store, $session, $config);
}
function rummy_room_view(array $store, array $room, string $id, array $config = []): array {
    $view = rummy_public($room, $id);
    $presence = rummy_player_presence($store, $view['players'], rummy_now());
    foreach ($view['players'] as &$player) {
        $player['presence'] = $presence[$player['id']];
        $avatar = $store['users'][$player['id']]['avatar'] ?? null;
        $player['avatar'] = is_int($avatar) && $avatar >= 1 && $avatar <= 5 ? $avatar : null;
    }
    unset($player);
    return array_merge($view, ['account' => rummy_account_summary($store, $id),
        'voiceEnabled' => rummy_voice_config($config)['enabled'], 'voice' => rummy_voice_roster($room, rummy_now())]);
}
// Call setup only: it never changes the room version, so it cannot invalidate a pending move.
function rummy_voice_action(array &$store, array $config, string $code, string $id, array $input, int $now): array {
    rummy_limit($store, "voice:$id", 40);
    $op = $input['op'] ?? null;
    $room = &$store['rooms'][$code];
    switch ($op) {
        case 'join':
            rummy_require(rummy_voice_config($config)['enabled'], 'Voice chat is not set up on this server.');
            // One call at a time: leave voice everywhere else first.
            foreach (array_keys($store['rooms']) as $other) {
                if ((string)$other !== $code) rummy_voice_leave($store['rooms'][$other], $id);
            }
            rummy_voice_join($room, $id, $now);
            return rummy_voice_ice_view($config, $id, $now);
        case 'ice':
            // Fresh relay credentials for a long call's ICE restart: read-only, like a poll.
            rummy_require(rummy_voice_config($config)['enabled'], 'Voice chat is not set up on this server.');
            rummy_voice_require_member($room, $id);
            return rummy_voice_ice_view($config, $id, $now);
        case 'leave': rummy_voice_leave($room, $id); break;
        case 'mute':
            rummy_require(is_bool($input['muted'] ?? null), 'Invalid mute setting.');
            rummy_voice_mute($room, $id, $input['muted']); break;
        case 'signal':
            $to = $input['to'] ?? null; $kind = $input['kind'] ?? null; $sdp = $input['sdp'] ?? null;
            rummy_require(is_string($to) && is_string($kind) && is_string($sdp), 'Invalid voice signal.');
            rummy_voice_signal($room, $id, $to, $kind, $sdp, $now); break;
        default: throw new RummyApiError('Unknown voice action.');
    }
    return ['ok' => true];
}
function rummy_handle(array &$store, array $config, string $route, string $method, array $input): array {
    $now = rummy_now(); $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    rummy_limit($store, 'ip:' . hash('sha256', $ip), 1800);
    if ($route === 'admin') return rummy_admin_route($store, $config, $method, $input, $ip, $now);
    $token = $_COOKIE['mr_session'] ?? '';
    $session = is_string($token) ? ($store['sessions'][$token] ?? null) : null;
    if ($session && $session['expires'] < $now) $session = null;
    if ($route === 'session' && $method === 'GET') {
        if (!$session) {
            rummy_limit($store, 'new:' . hash('sha256', $ip), 30);
            rummy_require(count($store['sessions']) < 10000, 'Server session limit reached. Please try later.');
            $token = bin2hex(random_bytes(32));
            $session = ['id' => bin2hex(random_bytes(16)), 'csrf' => bin2hex(random_bytes(24)), 'expires' => $now + 30 * 86400000];
            $store['sessions'][$token] = $session;
            rummy_session_cookie($token, $session, $config);
        }
        return rummy_session_view($store, $session, $config);
    }
    if (!$session) throw new RummyApiError('Your session expired. Reload this page.', 401);
    $id = $session['id']; rummy_limit($store, "user:$id", 180);
    if ($method === 'POST') {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $expected = $config['app_origin'] ?: 'http://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
        if (($origin && $origin !== $expected) || !hash_equals($session['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) throw new RummyApiError('Request verification failed. Reload the page.', 403);
        rummy_limit($store, "actions:$id", 60);
    }
    if (in_array($route, ['register', 'login', 'logout'], true)) {
        if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
        rummy_limit($store, 'auth:' . hash('sha256', $ip), 20);
        if ($route === 'logout') return rummy_rotate_session($store, $token, bin2hex(random_bytes(16)), false, $config);
        rummy_require(empty($session['accountId']), 'Sign out before switching accounts.');
        if ($route === 'register') {
            rummy_require($config['signups'] ?? true, 'New accounts are closed for now. Please try again later.');
            rummy_limit($store, 'signup:' . hash('sha256', $ip), 30, 3600000);
            rummy_register($store, $id, $input['username'] ?? null, $input['name'] ?? null, $input['password'] ?? null);
            foreach ($store['rooms'] as &$existingRoom) {
                $seat = rummy_find($existingRoom, $id);
                if ($seat !== null) {
                    $existingRoom['players'][$seat]['name'] = $store['users'][$id]['name'];
                    rummy_log($existingRoom, $store['users'][$id]['name'] . ' saved their player profile.');
                }
            } unset($existingRoom);
            return rummy_rotate_session($store, $token, $id, true, $config);
        }
        rummy_require(rummy_current($store, $id) === null, 'Leave your guest table first, or create an account to keep that seat.');
        $accountId = rummy_verify_login($store, $input['username'] ?? null, $input['password'] ?? null);
        if (!empty($store['users'][$accountId]['blocked'])) throw new RummyApiError('This account is blocked. Contact the person who runs this game.', 403);
        return rummy_rotate_session($store, $token, $accountId, true, $config);
    }
    if (in_array($route, ['password', 'deleteaccount'], true)) return rummy_security_route($store, $route, $method, $input, $session, $token, $config);
    if (in_array($route, ['username', 'feedback'], true)) {
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to use account settings.', 401);
        if ($route === 'username') {
            if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
            rummy_require(count($input) === 2 && isset($input['username'], $input['currentPassword']), 'Enter your new username and current password.');
            rummy_limit($store, "username:$id", 5, 900000);
            rummy_change_username($store, $id, $input['username'], $input['currentPassword']);
            return rummy_profile($store, $id);
        }
        return $method === 'POST' ? rummy_submit_feedback($store, $id, $input) : rummy_feedback_receipt($store, $id, $_GET['id'] ?? null);
    }
    $accountPage = rummy_account_route($store, $route, $method, $input, $session, $id);
    if ($accountPage !== null) return $accountPage;
    if ($route === 'tables' && $method === 'GET') {
        $selected = $_GET['code'] ?? '';
        rummy_require(is_string($selected) && ($selected === '' || preg_match(RUMMY_CODE_PATTERN, $selected)), 'Invalid selected table.');
        $presence = rummy_presence_input($_GET);
        if ($presence !== null) rummy_record_presence($store['sessions'][$token], $presence, $now);
        if (!isset($_GET['voice'])) return rummy_tables_view($store, $id, strtoupper($selected), $config);
        $call = $_GET['voice'];
        rummy_require(is_string($call) && preg_match(RUMMY_CODE_PATTERN, $call) === 1, 'Invalid voice table.');
        $ack = filter_var($_GET['voiceAck'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
        rummy_require($ack !== false, 'Invalid voice acknowledgement.');
        $call = strtoupper($call); $voice = null;
        // Poll before building the view, so its roster already counts this heartbeat.
        if (isset($store['rooms'][$call]) && rummy_find($store['rooms'][$call], $id) !== null) {
            $voice = ['code' => $call] + rummy_voice_poll($store['rooms'][$call], $id, $ack, $now);
        }
        return rummy_tables_view($store, $id, strtoupper($selected), $config) + ['voice' => $voice];
    }
    if ($route === 'push') {
        if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
        if (empty($session['accountId'])) throw new RummyApiError('Sign in to get alerts.', 401);
        return rummy_push_route($store, $id, $input, $now);
    }
    if (in_array($route, ['create', 'join', 'quickplay'], true) && empty($session['accountId'])) throw new RummyApiError('Create an account or sign in to play.', 401);
    if ($route === 'quickplay') {
        if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
        rummy_require(($config['quick_play'] ?? true) && ($config['new_tables'] ?? true), 'Quick Play is closed for now. Please try again later.');
        rummy_limit($store, "quickplay:$id", 10);
        $code = rummy_quick_play($store, $config, $id, $input['mode'] ?? null, $input['target'] ?? null);
        return rummy_room_view($store, $store['rooms'][$code], $id, $config);
    }
    if ($route === 'create' && $method === 'POST') {
        rummy_require($config['new_tables'] ?? true, 'New tables are closed for now. Please try again later.');
        $key = $config['create_room_key'];
        if ($key !== '' && (!is_string($input['accessKey'] ?? null) || !hash_equals($key, $input['accessKey']))) throw new RummyApiError('Enter the host access code to create a table.', 403);
        rummy_require(count(rummy_joined_codes($store, $id)) < rummy_table_limit($config), 'Leave your current table before you start or join another game.');
        rummy_require(count($store['rooms']) < $config['max_rooms'], 'Server is full. Please try later.');
        $room = rummy_create($id, $store['users'][$id]['name'], $input['password'] ?? '', $input['mode'] ?? null, $input['target'] ?? null);
        $room = rummy_table_terms($input['seats'] ?? null, $input['value'] ?? null) + $room;
        if (isset($input['game'])) { $room = game_make($room, $input['game']); game_require_shown($room); }
        $room['code'] = rummy_free_code($store);
        rummy_log($room, $room['players'][0]['name'] . ' opened the table.');
        // One tap to practice: the bot sits down and the game starts.
        if (isset($room['kind'], $input['bot'])) {
            $bots = filter_var($input['bots'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => rummy_capacity($room) - 1]]);
            rummy_require($bots !== false, 'Choose how many bots to play against.');
            for ($i = 0; $i < $bots; $i++) rummy_bot($room, $id, $input['bot']);
            game_purses($store, $room); rummy_start($room, $id, array_keys($store['users']));
        }
        $store['rooms'][$room['code']] = $room;
        rummy_invite_all($store, $id, $input['invite'] ?? null, $room['code']);
        return rummy_room_view($store, $room, $id, $config);
    }
    $code = $method === 'GET' ? ($_GET['code'] ?? '') : ($input['code'] ?? '');
    $code = is_string($code) ? strtoupper($code) : '';
    $found = preg_match(RUMMY_CODE_PATTERN, $code) === 1 && isset($store['rooms'][$code]);
    // Five digits can be guessed, so trying codes for tables you do not sit at is slow, found or not.
    if (!$found || rummy_find($store['rooms'][$code], $id) === null) {
        rummy_limit($store, "code:$id", 20, 600000);
        rummy_limit($store, 'code-ip:' . hash('sha256', $ip), 60, 600000);
    }
    if (!$found) throw new RummyApiError('Room not found or expired. Check the invite code.', 404);
    $room = &$store['rooms'][$code];
    game_require_shown($room);
    if ($route === 'join' && $method === 'POST') {
        rummy_limit($store, "join:$id", 10);
        rummy_require(rummy_find($room, $id) !== null || count(rummy_joined_codes($store, $id)) < rummy_table_limit($config), 'Leave your current table before you start or join another game.');
        // A friend's invite stands in for the table password; it is used up on success.
        $invited = array_key_exists('invite', $input);
        if ($invited && rummy_find($room, $id) === null) rummy_take_invite($store, $id, $input['invite'], $code);
        rummy_join($room, $id, $store['users'][$id]['name'], $input['password'] ?? '', $invited);
        // A friends table deals its first round by itself, once the last friend sits down.
        if (!empty($room['seats']) && $room['status'] === 'lobby' && $room['round'] === 0 && count($room['players']) >= $room['seats']) {
            rummy_start($room, $room['host'], array_keys($store['users']), (int)($config['point_value'] ?? 1));
        }
        return rummy_room_view($store, $room, $id, $config);
    }
    rummy_require(rummy_find($room, $id) !== null, 'Join this room first.');
    // Every connected player's poll advances an expired turn. Only one turn
    // advances per request; the exclusive storage lock prevents double moves.
    rummy_tick($room);
    rummy_settle($store, $room);
    rummy_quick_tick($store, $room, $config);
    if ($route === 'room' && $method === 'GET') return rummy_room_view($store, $room, $id, $config);
    if ($route !== 'action' || $method !== 'POST') throw new RummyApiError('Not found.', 404);
    $action = $input['action'] ?? '';
    if (isset($room['kind']) && !in_array($action, GAME_ACTIONS, true)) throw new RummyApiError('Unknown table action.');
    if ($action === 'arrange') {
        rummy_limit($store, "arrange:$id", 12);
        return rummy_arrange($room, $id);
    }
    if ($action === 'voice') return rummy_voice_action($store, $config, $code, $id, $input, $now);
    // Several players submit at once after a declaration, and claim or chat at once in a game without turns (game_anytime), so those never depend on the version.
    if ($action !== 'submit' && !game_anytime($room, $action, $input) && ($input['version'] ?? null) !== $room['version']) throw new RummyApiError('The table changed. Your hand has been refreshed; try again.', 409, rummy_room_view($store, $room, $id, $config));
    switch ($action) {
        case 'move': game_move($room, $id, $input); break;
        case 'start': game_purses($store, $room); rummy_start($room, $id, array_keys($store['users']), (int)($config['point_value'] ?? 1)); break;
        case 'addBot': rummy_bot($room, $id, $input['level'] ?? 'medium'); break;
        case 'removeBot':
            rummy_require($room['host'] === $id && $room['status'] !== 'playing', 'Only the host can remove bots between rounds.');
            // A bot still in a pool or deals game is a contender: removing it could hand the host the game.
            rummy_require(!rummy_game_active($room), 'Remove practice bots between games.');
            $i = is_string($input['playerId'] ?? null) ? rummy_find($room, $input['playerId']) : null;
            rummy_require($i !== null && $room['players'][$i]['bot'], 'Practice bot not found.');
            array_splice($room['players'], $i, 1); rummy_log($room, 'Practice bot removed.'); break;
        case 'newGame': rummy_new_game($room, $id); break;
        case 'setMode': rummy_set_mode($room, $id, $input['mode'] ?? null, $input['target'] ?? null); break;
        case 'draw': rummy_draw($room, $id, $input['source'] ?? null); break;
        case 'discard': rummy_discard($room, $id, $input['cardId'] ?? null); break;
        case 'declare': rummy_declare($room, $id, $input['cardId'] ?? null); break;
        case 'submit': rummy_submit($room, $id, $input['groups'] ?? null); break;
        case 'drop': rummy_drop($room, $id); break;
        case 'leave':
            rummy_leave($room, $id);
            // Settle first: leaving can end a game, even when the last human walks away.
            rummy_settle($store, $room);
            if (!array_filter($room['players'], fn($p) => !$p['bot'])) unset($store['rooms'][$code]);
            return ['left' => true];
        case 'chat':
            rummy_limit($store, "chat:$id", 15);
            if (function_exists(($room['kind'] ?? '') . '_hush') && ($why = ($room['kind'] . '_hush')($room, $id))) throw new RummyApiError($why);
            $text = $input['text'] ?? null;
            rummy_require(is_string($text) && trim($text) !== '' && strlen($text) <= 960 && preg_match('//u', $text) === 1, 'Messages must be 1–240 characters.');
            rummy_require(count(preg_split('//u', $text, -1, PREG_SPLIT_NO_EMPTY)) <= 240, 'Messages must be 1–240 characters.');
            $p = $room['players'][rummy_find($room, $id)];
            $room['messages'][] = ['id' => bin2hex(random_bytes(8)), 'name' => $p['name'], 'playerId' => $id, 'text' => trim($text), 'time' => $now];
            $room['messages'] = array_slice($room['messages'], -40); $room['version']++; $room['updatedAt'] = $now; break;
        default: throw new RummyApiError('Unknown table action.');
    }
    rummy_settle($store, $room);
    rummy_quick_tick($store, $room, $config); // A result and its countdown arrive together.
    return rummy_room_view($store, $room, $id, $config);
}

function rummy_api(): void {
    ini_set('display_errors', '0');
    header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff'); header('Referrer-Policy: no-referrer');
    $config = ['app_origin' => '', 'secure_cookies' => true, 'data_dir' => dirname(__DIR__) . '/data', 'create_room_key' => '', 'max_rooms' => 100, 'win_points_per_opponent' => 100, 'point_value' => 1,
        'voice' => ['enabled' => false, 'ice_servers' => [], 'turn_urls' => [], 'turn_secret' => '', 'credential_ttl' => 14400]];
    if (is_file(__DIR__ . '/config.php')) $config = array_replace($config, require __DIR__ . '/config.php');
    if (getenv('RUMMY_TEST_DATA_DIR')) $config['data_dir'] = getenv('RUMMY_TEST_DATA_DIR');
    // HTTP tests only: both variables are required, so production never takes this path.
    if (getenv('RUMMY_TEST_DATA_DIR') && getenv('RUMMY_TEST_VOICE') === '1') {
        $config['max_tables'] = 2; // One test moves a call from one table to another.
        $config['voice'] = ['enabled' => true, 'ice_servers' => [['urls' => ['turn:127.0.0.1:3478'], 'username' => 'test', 'credential' => 'test']]];
    }
    // Explicit dev flag is used only by the local CLI server, never hPanel.
    if (PHP_SAPI === 'cli-server' && getenv('RUMMY_DEV') === '1') $config['secure_cookies'] = false;
    $lock = null; $status = 200; $result = []; $store = null; $alerts = [];
    try {
        $method = $_SERVER['REQUEST_METHOD']; $route = $_GET['route'] ?? '';
        if (!in_array($method, ['GET', 'POST'], true)) throw new RummyApiError('Method not allowed.', 405);
        if (!is_string($route) || !in_array($route, ['session', 'room', 'tables', 'create', 'join', 'action', 'register', 'login', 'logout', 'profile', 'username', 'password', 'deleteaccount', 'feedback', 'leaderboard', 'rounds', 'bonus', 'friends', 'quickplay', 'push', 'admin'], true)) throw new RummyApiError('Not found.', 404);
        if (!is_int($config['point_value']) || $config['point_value'] < 1 || $config['point_value'] > 100) throw new LogicException('Invalid point value configuration.');
        if (!is_int($config['win_points_per_opponent']) || $config['win_points_per_opponent'] < 1 || $config['win_points_per_opponent'] > 10000) throw new LogicException('Invalid win points configuration.');
        $input = [];
        if ($method === 'POST') {
            if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) throw new RummyApiError('Send JSON requests.', 415);
            // Table actions carry WebRTC session descriptions, so they may be larger.
            $limit = $route === 'action' ? 16384 : 8192;
            $raw = file_get_contents('php://input', false, null, 0, $limit + 1);
            if ($raw === false || strlen($raw) > $limit) throw new RummyApiError('Request is too large.', 413);
            try { $input = json_decode($raw, true, 32, JSON_THROW_ON_ERROR); } catch (JsonException) { throw new RummyApiError('Invalid JSON request.'); }
            rummy_require(is_array($input) && !array_is_list($input), 'Send a JSON object.');
        }
        $dir = $config['data_dir'];
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) throw new LogicException('Cannot create storage.');
        // Guard against accidental placement beneath the public document root.
        $realDir = realpath($dir); $public = realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__ . '/../public');
        if ($public && ($realDir === $public || str_starts_with($realDir . '/', $public . '/'))) throw new LogicException('Storage must be outside the document root.');
        $lock = fopen($dir . '/state.lock', 'c');
        if (!$lock || !flock($lock, LOCK_EX)) throw new LogicException('Cannot lock storage.');
        chmod($dir . '/state.lock', 0600);
        $path = $dir . '/state.json';
        $store = is_file($path) ? json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR) : ['sessions' => [], 'rooms' => [], 'limits' => [], 'cleanedAt' => 0];
        if (!is_array($store) || !isset($store['sessions'], $store['rooms'], $store['limits'])) throw new LogicException('Invalid saved state. Restore a backup.');
        if (is_file($path) && ($store['schemaVersion'] ?? 1) < RUMMY_SCHEMA_VERSION) {
            $backup = $dir . '/state.v1.' . gmdate('Ymd-His') . '.' . bin2hex(random_bytes(3)) . '.backup.json';
            if (!copy($path, $backup) || !chmod($backup, 0600)) throw new LogicException('Cannot back up existing data for upgrade.');
        }
        $store = rummy_migrate($store);
        $config = rummy_admin_config($config, $store);
        if (rummy_now() - ($store['cleanedAt'] ?? 0) > 60000) {
            $time = rummy_now();
            foreach ($store['sessions'] as $key => $s) if ($s['expires'] < $time) unset($store['sessions'][$key]);
            foreach ($store['rooms'] as $key => $r) if ($time - $r['updatedAt'] > 86400000) unset($store['rooms'][$key]);
            foreach ($store['limits'] as $key => $limit) if ($limit['until'] < $time) unset($store['limits'][$key]);
            $store['cleanedAt'] = $time;
        }
        // Keep throttles even on failures, but roll back partially applied moves.
        $before = $store;
        try { $result = rummy_handle($store, $config, $route, $method, $input); }
        catch (RummyApiError $e) {
            if ($e->status !== 409) $store = array_replace($before, ['limits' => $store['limits']]);
            $status = $e->status; $result = ['error' => $e->getMessage()];
            if ($e->state !== null) $result['state'] = $e->state;
        } catch (RuntimeException $e) { $store = array_replace($before, ['limits' => $store['limits']]); $status = 400; $result = ['error' => $e->getMessage()]; }
        $encoded = json_encode($store, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        $temp = $dir . '/state.tmp';
        if (file_put_contents($temp, $encoded) !== strlen($encoded) || !chmod($temp, 0600) || !rename($temp, $path)) throw new LogicException('Cannot save game state.');
        $alerts = rummy_push_news($before, $store, rummy_now());
    } catch (RummyApiError $e) { $status = $e->status; $result = ['error' => $e->getMessage()]; }
    catch (RuntimeException $e) { $status = 400; $result = ['error' => $e->getMessage()]; }
    catch (Throwable $e) { error_log('M Rummy: ' . $e->getMessage()); $status = 503; $result = ['error' => 'The server could not load or save your table. Please try again shortly.']; }
    finally { if (is_resource($lock)) { flock($lock, LOCK_UN); fclose($lock); } }
    http_response_code($status); echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    if (!$alerts) return;
    if (function_exists('litespeed_finish_request')) litespeed_finish_request(); elseif (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
    rummy_push_send($config, $alerts);
}
