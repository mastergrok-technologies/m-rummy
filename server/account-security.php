<?php
declare(strict_types=1);

// A player's own password change and account deletion. docs/ACCOUNT_SECURITY.md.

/** Both need the current password, and share one limit so neither can be used to guess it. */
function rummy_security_route(array &$store, string $route, string $method, array $input, array $session, string $token, array $config): array {
    if (empty($session['accountId'])) throw new RummyApiError('Sign in to use account settings.', 401);
    if ($method !== 'POST') throw new RummyApiError('Method not allowed.', 405);
    $id = $session['id'];
    rummy_limit($store, "security:$id", 5, 900000);
    if ($route === 'password') {
        rummy_require(count($input) === 2 && isset($input['currentPassword'], $input['newPassword']), 'Enter your current password and a new one.');
        rummy_change_password($store, $id, $input['currentPassword'], $input['newPassword']);
        // Every other device is signed out; this one goes on with a fresh session.
        rummy_admin_sign_out($store, $id);
        return rummy_rotate_session($store, $token, $id, true, $config);
    }
    rummy_require(count($input) === 2 && isset($input['currentPassword']) && ($input['confirm'] ?? null) === true, 'Confirm that you want to delete your account.');
    rummy_delete_account($store, $id, $input['currentPassword']);
    return rummy_rotate_session($store, $token, bin2hex(random_bytes(16)), false, $config);
}
function rummy_own_password(array &$store, string $id, mixed $password): void {
    rummy_require(isset($store['users'][$id]), 'Sign in to use account settings.');
    try { $verified = rummy_verify_login($store, $store['users'][$id]['username'], $password) === $id; }
    catch (RuntimeException) { $verified = false; }
    rummy_require($verified, 'Incorrect current password.');
}
function rummy_change_password(array &$store, string $id, mixed $current, mixed $new): void {
    $hashInput = rummy_account_password($new);
    rummy_own_password($store, $id, $current);
    rummy_require($current !== $new, 'Choose a password that is different from your current one.');
    $store['users'][$id]['passwordHash'] = password_hash($hashInput, PASSWORD_DEFAULT);
}
/** Leaves their tables as Leave does, then removes the account and what they wrote to the host. */
function rummy_delete_account(array &$store, string $id, mixed $password): void {
    rummy_own_password($store, $id, $password);
    rummy_admin_delete($store, $id);
    $store['feedback'] = array_filter($store['feedback'] ?? [], fn($entry) => ($entry['userId'] ?? null) !== $id);
    rummy_admin_note($store, 'A player deleted their own account.', rummy_now());
}
