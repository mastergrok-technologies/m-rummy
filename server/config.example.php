<?php
// Copy to config.php. Keep this file outside public_html and out of Git.
return [
    // Use exactly the public origin, without a trailing slash.
    'app_origin' => 'https://rummy.example.com',
    // Set true for Hostinger HTTPS. False is only for local HTTP development.
    'secure_cookies' => true,
    // Default: data/ beside server/, never in public_html.
    'data_dir' => dirname(__DIR__) . '/data',
    // Optional shared code required when creating a new table.
    'create_room_key' => '',
    'max_rooms' => 100,
    // Tables one player may sit at. 1 means they leave a game before joining another.
    'max_tables' => 1,
    // Play points per penalty point: each loser pays penalty x point_value to the winner (1-100).
    'point_value' => 1,
    // Optional table voice chat. It stays off unless 'enabled' is true and at
    // least one turn:/turns: relay is usable. Uncomment ONE of the two blocks.
    //
    // Mode 1: fixed relay username and credential from your TURN provider.
    // 'voice' => [
    //     'enabled' => true,
    //     'ice_servers' => [
    //         ['urls' => ['stun:stun.example.com:3478']],
    //         ['urls' => ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp'],
    //             'username' => 'relay-user', 'credential' => 'relay-password'],
    //     ],
    // ],
    //
    // Mode 2: shared secret (TURN REST API). The server mints a short-lived
    // credential for each player who joins; the secret never reaches browsers.
    // 'voice' => [
    //     'enabled' => true,
    //     'ice_servers' => [['urls' => ['stun:stun.example.com:3478']]],
    //     'turn_urls' => ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp'],
    //     'turn_secret' => 'long-random-shared-secret',
    //     'credential_ttl' => 14400,
    // ],
];
