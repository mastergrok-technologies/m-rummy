<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const VOICE_SDP = "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n";
function voice_table(int $now = 1000): array {
    $r = table(3);
    foreach (['p0', 'p1', 'p2'] as $id) rummy_voice_join($r, $id, $now);
    return $r;
}
function voice_lobby(): array {
    $r = rummy_create('p0', 'Sunil'); rummy_join($r, 'p1', 'Friend 1', ''); rummy_join($r, 'p2', 'Friend 2', '');
    return $r;
}
test('join adds a seated member and bots or strangers are rejected', function() {
    $r = voice_lobby(); rummy_bot($r, 'p0'); $bot = $r['players'][3]['id'];
    check(!isset($r['voice'])); same(rummy_voice_roster($r, 1000), []);
    rummy_voice_join($r, 'p0', 1000);
    same(rummy_voice_roster($r, 1000), [['id' => 'p0', 'muted' => false, 'joinedAt' => 1000]]);
    rejects(fn() => rummy_voice_join($r, 'nobody', 1000), 'seated');
    rejects(fn() => rummy_voice_join($r, $bot, 1000), 'seated');
    same(count($r['voice']['members']), 1);
});
test('voice functions never change version or updatedAt', function() {
    $r = table(3); $version = $r['version']; $updated = $r['updatedAt'] = 12345;
    rummy_voice_join($r, 'p0', 1000); rummy_voice_join($r, 'p1', 1000);
    rummy_voice_mute($r, 'p0', true);
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rummy_voice_poll($r, 'p1', 1, 2000);
    rummy_voice_leave($r, 'p0');
    same($r['version'], $version); same($r['updatedAt'], $updated);
});
test('signals reach only their addressee', function() {
    $r = voice_table();
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    same(rummy_voice_poll($r, 'p2', 0, 1100)['signals'], []);
    same(rummy_voice_poll($r, 'p0', 0, 1100)['signals'], []);
    same(rummy_voice_poll($r, 'p2', 99, 1100)['signals'], []);
    same(rummy_voice_poll($r, 'p1', 0, 1100)['signals'], [['seq' => 1, 'from' => 'p0', 'kind' => 'offer', 'sdp' => VOICE_SDP]]);
});
test('unacknowledged signals are redelivered; acknowledged ones are deleted', function() {
    $r = voice_table();
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    $first = rummy_voice_poll($r, 'p1', 0, 1100)['signals'];
    same(count($first), 1); same(rummy_voice_poll($r, 'p1', 0, 1200)['signals'], $first);
    same(rummy_voice_poll($r, 'p1', $first[0]['seq'], 1300)['signals'], []);
    same($r['voice']['signals'], []);
    rummy_voice_signal($r, 'p0', 'p1', 'answer', VOICE_SDP, 1400);
    same(rummy_voice_poll($r, 'p1', $first[0]['seq'], 1500)['signals'][0]['seq'], 2);
});
test('signals to non-members are rejected', function() {
    $r = table(3); rummy_voice_join($r, 'p0', 1000); rummy_voice_join($r, 'p1', 1000);
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p2', 'offer', VOICE_SDP, 1000), 'voice');
    rejects(fn() => rummy_voice_signal($r, 'p2', 'p0', 'offer', VOICE_SDP, 1000), 'voice');
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', 'v=0' . str_repeat('a', 11998), 1000), 'Invalid');
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', 'hello', 1000), 'Invalid');
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', "v=0\xff", 1000), 'Invalid');
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'candidate', VOICE_SDP, 1000), 'Invalid');
    rejects(fn() => rummy_voice_mute($r, 'p2', true), 'voice');
    same($r['voice']['signals'], []);
    rummy_voice_signal($r, 'p0', 'p1', 'offer', 'v=0' . str_repeat('a', 11997), 1000);
    same(count($r['voice']['signals']), 1);
});
test('queue refuses a 61st signal and signals expire after 60 seconds', function() {
    $r = voice_table();
    for ($i = 0; $i < 60; $i++) rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000), 'busy');
    same(count($r['voice']['signals']), 60); same($r['voice']['signals'][0]['seq'], 1);
    // Keep both members alive so only the signal age can remove them.
    foreach ([21000, 41000, 61000] as $now) { rummy_voice_poll($r, 'p0', 0, $now); $kept = rummy_voice_poll($r, 'p1', 0, $now)['signals']; }
    same(count($kept), 60);
    same(rummy_voice_poll($r, 'p1', 0, 61001)['signals'], []);
    same($r['voice']['signals'], []);
});
define('VOICE_BIG', 'v=0' . str_repeat('a', 11997)); // the largest SDP a signal may carry
test('queued bytes per recipient are capped and acknowledgements free them', function() {
    $r = voice_table();
    for ($i = 0; $i < 5; $i++) rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 1000);
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 1000), 'busy');
    rejects(fn() => rummy_voice_signal($r, 'p2', 'p1', 'offer', VOICE_BIG, 1000), 'busy');
    // A refused signal drops nothing that was already queued.
    same(count($r['voice']['signals']), 5); same($r['voice']['signals'][0]['seq'], 1);
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p0', 'p2', 'offer', VOICE_BIG, 1000);
    same(array_column($r['voice']['signals'], 'seq'), [1, 2, 3, 4, 5, 6, 7]);
    rummy_voice_poll($r, 'p1', 6, 1100);
    same(array_column($r['voice']['signals'], 'seq'), [7]);
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 1100);
    same(array_column($r['voice']['signals'], 'seq'), [7, 8]);
});
test('expired signals and departed members free queued bytes', function() {
    $r = voice_table();
    for ($i = 0; $i < 5; $i++) rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 1000);
    foreach ([21000, 41000, 61000] as $now) { rummy_voice_poll($r, 'p0', 0, $now); rummy_voice_poll($r, 'p1', 0, $now); }
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 61000), 'busy');
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 61001);
    same(array_column($r['voice']['signals'], 'seq'), [6]);
    $r = voice_table();
    for ($i = 0; $i < 5; $i++) rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_BIG, 1000);
    rejects(fn() => rummy_voice_signal($r, 'p2', 'p1', 'offer', VOICE_BIG, 1000), 'busy');
    rummy_voice_leave($r, 'p0');
    rummy_voice_signal($r, 'p2', 'p1', 'offer', VOICE_BIG, 1000);
    same(count($r['voice']['signals']), 1);
});
test('queued bytes per room are capped without touching other rooms', function() {
    $r = table(6);
    foreach (['p0', 'p1', 'p2', 'p3', 'p4', 'p5'] as $id) rummy_voice_join($r, $id, 1000);
    foreach (['p1', 'p2', 'p3', 'p4'] as $to) for ($i = 0; $i < 5; $i++) rummy_voice_signal($r, 'p0', $to, 'offer', VOICE_BIG, 1000);
    rummy_voice_signal($r, 'p0', 'p5', 'offer', VOICE_BIG, 1000);
    // p5 has room for more, but the table as a whole does not.
    rejects(fn() => rummy_voice_signal($r, 'p0', 'p5', 'offer', VOICE_BIG, 1000), 'busy');
    rummy_voice_signal($r, 'p1', 'p5', 'answer', VOICE_SDP, 1000);
    same(count($r['voice']['signals']), 22);
    $other = table(3); rummy_voice_join($other, 'p0', 1000); rummy_voice_join($other, 'p1', 1000);
    rummy_voice_signal($other, 'p0', 'p1', 'offer', VOICE_BIG, 1000);
    same(count($other['voice']['signals']), 1); same(count($r['voice']['signals']), 22);
    rummy_voice_poll($r, 'p1', 5, 1100);
    rummy_voice_signal($r, 'p0', 'p5', 'offer', VOICE_BIG, 1100);
    same(count($r['voice']['signals']), 18);
});
test('stale members are pruned after 25 seconds', function() {
    $r = voice_table();
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p1', 'p0', 'answer', VOICE_SDP, 1000);
    rummy_voice_poll($r, 'p0', 0, 20000);
    same(count(rummy_voice_roster($r, 26000)), 3);
    same(rummy_voice_roster($r, 26001), [['id' => 'p0', 'muted' => false, 'joinedAt' => 1000]]);
    $view = rummy_voice_poll($r, 'p0', 0, 26001);
    same($view['members'], [['id' => 'p0', 'muted' => false, 'joinedAt' => 1000]]); same($view['signals'], []);
    same($r['voice']['signals'], []); same(array_keys($r['voice']['members']), ['p0']);
});
test('leaving the table removes voice membership and their signals', function() {
    $r = voice_lobby();
    foreach (['p0', 'p1', 'p2'] as $id) rummy_voice_join($r, $id, 1000);
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p1', 'p2', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p0', 'p2', 'offer', VOICE_SDP, 1000);
    rummy_leave($r, 'p1');
    same(array_column(rummy_voice_roster($r, 1000), 'id'), ['p0', 'p2']);
    same(count($r['voice']['signals']), 1);
    foreach ($r['voice']['signals'] as $signal) check($signal['from'] !== 'p1' && $signal['to'] !== 'p1');
    $quiet = voice_lobby(); rummy_leave($quiet, 'p1'); check(!isset($quiet['voice']));
});
test('mute is reflected in the roster', function() {
    $r = table(3); rummy_voice_join($r, 'p0', 1000);
    rummy_voice_mute($r, 'p0', true);
    same(rummy_voice_roster($r, 1000), [['id' => 'p0', 'muted' => true, 'joinedAt' => 1000]]);
    rummy_voice_mute($r, 'p0', false);
    same(rummy_voice_roster($r, 1000), [['id' => 'p0', 'muted' => false, 'joinedAt' => 1000]]);
});
test('joining again starts a new voice session with a new joinedAt', function() {
    $r = table(3); rummy_voice_join($r, 'p0', 1000);
    rummy_voice_leave($r, 'p0'); rummy_voice_join($r, 'p0', 5000);
    same(rummy_voice_roster($r, 5000), [['id' => 'p0', 'muted' => false, 'joinedAt' => 5000]]);
    rummy_voice_join($r, 'p0', 7000);
    same(rummy_voice_poll($r, 'p0', 0, 7000)['members'], [['id' => 'p0', 'muted' => false, 'joinedAt' => 7000]]);
});
test('joining again drops the old session\'s queued signals', function() {
    $r = voice_table();
    rummy_voice_signal($r, 'p0', 'p1', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p1', 'p2', 'offer', VOICE_SDP, 1000);
    rummy_voice_signal($r, 'p2', 'p0', 'offer', VOICE_SDP, 1000);
    rummy_voice_join($r, 'p1', 2000);
    same(array_map(fn($s) => [$s['from'], $s['to']], $r['voice']['signals']), [['p2', 'p0']]);
    same(array_column(rummy_voice_roster($r, 2000), 'joinedAt', 'id'), ['p0' => 1000, 'p2' => 1000, 'p1' => 2000]);
    same(rummy_voice_poll($r, 'p1', 0, 2000)['signals'], []);
});
test('voice config is enabled only with a TURN url', function() {
    $stun = ['urls' => ['stun:stun.example.com:3478']];
    $turn = ['urls' => ['turns:turn.example.com:443?transport=tcp'], 'username' => 'u', 'credential' => 'c'];
    same(rummy_voice_config([]), ['enabled' => false, 'iceServers' => []]);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'ice_servers' => [$stun]]])['enabled'], false);
    same(rummy_voice_config(['voice' => ['enabled' => false, 'ice_servers' => [$turn]]])['enabled'], false);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'ice_servers' => [$stun, $turn]]]), ['enabled' => true, 'iceServers' => [$stun, $turn]]);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'ice_servers' => [['urls' => 'turn:turn.example.com', 'username' => 'u', 'credential' => 'c']]]])['enabled'], true);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'turn_urls' => ['turn:turn.example.com'], 'turn_secret' => 's']])['enabled'], true);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'turn_urls' => ['turn:turn.example.com'], 'turn_secret' => '']])['enabled'], false);
});
test('malformed voice config means voice off, never an error', function() {
    $off = ['enabled' => false, 'iceServers' => []];
    $turn = ['urls' => ['turn:turn.example.com'], 'username' => 'u', 'credential' => 'c'];
    foreach ([['voice' => true], ['voice' => 'on'], ['voice' => null],
        ['voice' => ['enabled' => true, 'ice_servers' => 'stun:x']],
        ['voice' => ['enabled' => true, 'ice_servers' => ['turn:x', 42, null]]],
        ['voice' => ['enabled' => true, 'ice_servers' => [['urls' => 'turn:x']]]],
        ['voice' => ['enabled' => true, 'ice_servers' => [['urls' => ['turns:x'], 'username' => 'u']]]],
        ['voice' => ['enabled' => true, 'ice_servers' => [['urls' => ['turn:x'], 'username' => 1, 'credential' => 'c']]]],
        ['voice' => ['enabled' => true, 'ice_servers' => [['urls' => 7, 'username' => 'u', 'credential' => 'c']]]],
        ['voice' => ['enabled' => true, 'turn_urls' => 'turn:x', 'turn_secret' => ['s']]],
        ['voice' => ['enabled' => true, 'turn_urls' => [['turn:x']], 'turn_secret' => 's']]] as $config) {
        same(rummy_voice_config($config), $off);
        same(rummy_voice_ice($config, 'p0', 1000000), []);
    }
    // Bad entries are dropped while good ones still enable voice.
    same(rummy_voice_config(['voice' => ['enabled' => true, 'ice_servers' => ['turn:x', ['urls' => 'turn:y'], $turn]]]), ['enabled' => true, 'iceServers' => [$turn]]);
    same(rummy_voice_config(['voice' => ['enabled' => true, 'turn_urls' => 'turn:x', 'turn_secret' => 's']])['enabled'], true);
});
test('shared-secret credentials follow the TURN REST format', function() {
    $stun = ['urls' => ['stun:stun.example.com:3478']];
    $config = ['voice' => ['enabled' => true, 'ice_servers' => [$stun], 'turn_urls' => ['turn:turn.example.com'], 'turn_secret' => 's', 'credential_ttl' => 60]];
    same(rummy_voice_config($config)['iceServers'], [$stun]);
    same(rummy_voice_ice($config, 'p0', 1000000), [$stun, ['urls' => ['turn:turn.example.com'], 'username' => '1060:p0',
        'credential' => base64_encode(hash_hmac('sha1', '1060:p0', 's', true))]]);
    unset($config['voice']['credential_ttl']);
    same(rummy_voice_ice($config, 'p0', 1000000)[1]['username'], '15400:p0');
    $config['voice']['credential_ttl'] = 'soon';
    same(rummy_voice_ice($config, 'p0', 1000000)[1]['username'], '15400:p0');
    $config['voice']['turn_secret'] = '';
    same(rummy_voice_ice($config, 'p0', 1000000), [$stun]);
});
test('the ice op gives a member fresh relay credentials and changes nothing else', function() {
    $config = ['voice' => ['enabled' => true, 'turn_urls' => ['turn:turn.example.com'], 'turn_secret' => 's', 'credential_ttl' => 600]];
    $r = table(3); $code = $r['code']; $r['updatedAt'] = 12345;
    $store = ['rooms' => [$code => $r], 'limits' => []];
    $joined = rummy_voice_action($store, $config, $code, 'p0', ['op' => 'join'], 1000000);
    same($joined['iceTtl'], 600); same($joined['iceServers'][0]['username'], '1600:p0');
    $room = $store['rooms'][$code];
    $fresh = rummy_voice_action($store, $config, $code, 'p0', ['op' => 'ice'], 2000000);
    same($fresh, ['iceServers' => [['urls' => ['turn:turn.example.com'], 'username' => '2600:p0',
        'credential' => base64_encode(hash_hmac('sha1', '2600:p0', 's', true))]], 'iceTtl' => 600]);
    // Membership, signals, seenAt, version and updatedAt are all untouched.
    same($store['rooms'][$code], $room);
    same($store['rooms'][$code]['version'], $r['version']); same($store['rooms'][$code]['updatedAt'], 12345);
    rejects(fn() => rummy_voice_action($store, $config, $code, 'p1', ['op' => 'ice'], 2000000), 'not in voice');
    same($store['rooms'][$code], $room);
    // Static relay settings have no expiry to report.
    $turn = ['urls' => ['turn:turn.example.com'], 'username' => 'u', 'credential' => 'c'];
    same(rummy_voice_action($store, ['voice' => ['enabled' => true, 'ice_servers' => [$turn]]], $code, 'p0', ['op' => 'ice'], 2000000), ['iceServers' => [$turn]]);
    rejects(fn() => rummy_voice_action($store, [], $code, 'p0', ['op' => 'ice'], 2000000), 'not set up');
});
echo "\n$passed voice tests passed.\n";
