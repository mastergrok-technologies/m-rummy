<?php
declare(strict_types=1);

// Voice is call setup metadata beside the game, never game state or a move revision:
// nothing here may touch the room's version or updatedAt. Loaded by game.php.
const RUMMY_VOICE_STALE_MS = 25000;
const RUMMY_VOICE_SIGNAL_MS = 60000;
const RUMMY_VOICE_SIGNAL_LIMIT = 60;
const RUMMY_VOICE_SDP_LIMIT = 12000;
const RUMMY_VOICE_CREDENTIAL_TTL = 14400; // four hours: covers a long evening's call

// Config is hand-edited and read on every room view, so any shape it has must mean "voice off"
// or "no such server", never a TypeError. Non-array values count as empty.
function rummy_voice_settings(array $config): array {
    $voice = $config['voice'] ?? [];
    return is_array($voice) ? $voice : [];
}
function rummy_voice_url_list(mixed $urls): array {
    return array_values(array_filter(is_array($urls) ? $urls : [$urls], 'is_string'));
}
function rummy_voice_is_relay(string $url): bool {
    return preg_match('/^turns?:/i', $url) === 1;
}
// Shared-secret relay URLs are only usable when there is a secret to sign with.
function rummy_voice_turn_urls(array $voice): array {
    $secret = $voice['turn_secret'] ?? '';
    return is_string($secret) && $secret !== '' ? rummy_voice_url_list($voice['turn_urls'] ?? []) : [];
}
// Static relay settings only. Shared-secret credentials are minted by rummy_voice_ice.
// Entries a browser would reject (not an array, no URL, a relay without a string username and
// credential) are dropped, and only a relay that carries credentials turns voice on.
function rummy_voice_config(array $config): array {
    $voice = rummy_voice_settings($config);
    $list = $voice['ice_servers'] ?? [];
    $servers = [];
    $relay = rummy_voice_turn_urls($voice) !== [];
    foreach (is_array($list) ? $list : [] as $server) {
        if (!is_array($server)) continue;
        $urls = rummy_voice_url_list($server['urls'] ?? []);
        $turn = array_filter($urls, 'rummy_voice_is_relay') !== [];
        $credentialed = is_string($server['username'] ?? null) && is_string($server['credential'] ?? null);
        if ($urls === [] || ($turn && !$credentialed)) continue;
        $servers[] = $server;
        if ($turn) $relay = true;
    }
    return ['enabled' => ($voice['enabled'] ?? false) === true && $relay, 'iceServers' => $servers];
}
function rummy_voice_ice(array $config, string $playerId, int $now): array {
    $servers = rummy_voice_config($config)['iceServers'];
    $voice = rummy_voice_settings($config);
    $urls = rummy_voice_turn_urls($voice);
    if (!$urls) return $servers;
    $secret = $voice['turn_secret'];
    $ttl = $voice['credential_ttl'] ?? RUMMY_VOICE_CREDENTIAL_TTL;
    if (!is_int($ttl) || $ttl <= 0) $ttl = RUMMY_VOICE_CREDENTIAL_TTL;
    $username = (intdiv($now, 1000) + $ttl) . ':' . $playerId;
    $servers[] = ['urls' => $urls, 'username' => $username, 'credential' => base64_encode(hash_hmac('sha1', $username, $secret, true))];
    return $servers;
}
function rummy_voice_require_member(array $room, string $id): void {
    rummy_require(isset($room['voice']['members'][$id]), 'That player is not in voice.');
}
// Drops members who stopped polling, their signals, and signals nobody collected in time.
function rummy_voice_prune(array &$room, int $now): void {
    if (!isset($room['voice'])) return;
    foreach ($room['voice']['members'] as $id => $member) {
        // PHP turns all-digit array keys into integers.
        if ($now - $member['seenAt'] > RUMMY_VOICE_STALE_MS) rummy_voice_remove($room, (string)$id);
    }
    $room['voice']['signals'] = array_values(array_filter($room['voice']['signals'], fn($s) => $now - $s['time'] <= RUMMY_VOICE_SIGNAL_MS));
}
// Joining again (even while still a member) starts a new session: joinedAt changes, so peers rebuild.
function rummy_voice_join(array &$room, string $id, int $now): void {
    $i = rummy_find($room, $id);
    rummy_require($i !== null && !$room['players'][$i]['bot'], 'Only seated players can join voice.');
    $room['voice'] ??= ['members' => [], 'signals' => [], 'seq' => 0];
    rummy_voice_prune($room, $now);
    // A new session never inherits the old one's queued offers or answers.
    rummy_voice_remove($room, $id);
    $room['voice']['members'][$id] = ['muted' => false, 'joinedAt' => $now, 'seenAt' => $now];
}
// The sequence counter survives removals, so an old acknowledgement never deletes a new signal.
function rummy_voice_remove(array &$room, string $id): void {
    if (!isset($room['voice'])) return;
    unset($room['voice']['members'][$id]);
    $room['voice']['signals'] = array_values(array_filter($room['voice']['signals'], fn($s) => $s['from'] !== $id && $s['to'] !== $id));
}
function rummy_voice_leave(array &$room, string $id): void {
    rummy_voice_remove($room, $id);
}
function rummy_voice_mute(array &$room, string $id, bool $muted): void {
    rummy_voice_require_member($room, $id);
    $room['voice']['members'][$id]['muted'] = $muted;
}
function rummy_voice_signal(array &$room, string $from, string $to, string $kind, string $sdp, int $now): void {
    rummy_voice_prune($room, $now);
    rummy_voice_require_member($room, $from);
    rummy_voice_require_member($room, $to);
    rummy_require(in_array($kind, ['offer', 'answer'], true) && strlen($sdp) <= RUMMY_VOICE_SDP_LIMIT
        && preg_match('//u', $sdp) === 1 && str_contains($sdp, 'v=0'), 'Invalid voice signal.');
    $room['voice']['signals'][] = ['seq' => ++$room['voice']['seq'], 'from' => $from, 'to' => $to, 'kind' => $kind, 'sdp' => $sdp, 'time' => $now];
    $room['voice']['signals'] = array_slice($room['voice']['signals'], -RUMMY_VOICE_SIGNAL_LIMIT);
}
function rummy_voice_roster(array $room, int $now): array {
    $roster = [];
    foreach ($room['voice']['members'] ?? [] as $id => $member) {
        if ($now - $member['seenAt'] <= RUMMY_VOICE_STALE_MS) $roster[] = ['id' => (string)$id, 'muted' => $member['muted'], 'joinedAt' => $member['joinedAt']];
    }
    return $roster;
}
// Signals stay queued until their addressee acknowledges them, so a lost response loses nothing.
function rummy_voice_poll(array &$room, string $id, int $ack, int $now): array {
    if (isset($room['voice']['members'][$id])) $room['voice']['members'][$id]['seenAt'] = $now;
    rummy_voice_prune($room, $now);
    $signals = [];
    if (isset($room['voice'])) {
        $room['voice']['signals'] = array_values(array_filter($room['voice']['signals'], fn($s) => $s['to'] !== $id || $s['seq'] > $ack));
        foreach ($room['voice']['signals'] as $s) {
            if ($s['to'] === $id) $signals[] = ['seq' => $s['seq'], 'from' => $s['from'], 'kind' => $s['kind'], 'sdp' => $s['sdp']];
        }
    }
    return ['members' => rummy_voice_roster($room, $now), 'signals' => $signals];
}
