<?php
declare(strict_types=1);
require_once __DIR__ . '/../server/bootstrap.php';
require __DIR__ . '/helpers.php';
const PUSH_NOW = 1798000300000;
function push_store(): array {
    $s = rummy_migrate(['sessions' => [], 'rooms' => [], 'limits' => []]);
    foreach (['a', 'b', 'c'] as $id) { rummy_register($s, $id, "user_$id", "Player $id", 'test-password-long'); rummy_push_route($s, $id, ['token' => "phone-of-$id-0123456789", 'on' => true], PUSH_NOW); }
    $made = rummy_create('a', 'Asha', '', 'points', 0); rummy_join($made, 'b', 'Bala', ''); rummy_join($made, 'c', 'Chitra', '');
    rummy_start($made, 'a', ['a', 'b', 'c'], 1); $made['turn'] = 0; $s['rooms']['12345'] = $made;
    return $s;
}
function push_to(array $messages): array { return array_map(fn($m) => [$m['token'], $m['title']], $messages); }
test('Your turn alerts only you, once, and only while you are not looking', function() {
    $before = push_store(); $s = $before;
    rummy_draw($s['rooms']['12345'], 'a', 'stock'); same(rummy_push_news($before, $s, PUSH_NOW), []);
    $drawn = $s; rummy_discard($s['rooms']['12345'], 'a', $s['rooms']['12345']['players'][0]['hand'][13]['id']);
    $news = rummy_push_news($drawn, $s, PUSH_NOW); same(push_to($news), [['phone-of-b-0123456789', 'It’s your turn']]);
    check($news[0]['code'] === '12345' && !str_contains(json_encode($news), 'hand'));
    $chat = $s; $s['rooms']['12345']['version']++; same(rummy_push_news($chat, $s, PUSH_NOW), []);
    $s['sessions']['t'] = ['id' => 'b', 'expires' => PUSH_NOW + 1, 'presenceSeen' => true, 'presenceClients' => [['seenAt' => PUSH_NOW, 'visible' => true, 'sequence' => 1]]];
    same(rummy_push_news($drawn, $s, PUSH_NOW), []);
    $s['sessions']['t']['presenceClients'][0]['visible'] = false; same(count(rummy_push_news($drawn, $s, PUSH_NOW)), 1);
});
test('A declaration alerts everyone who must submit their cards', function() {
    $before = push_store(); $s = $before;
    $s['rooms']['12345']['phase'] = 'arrange'; $s['rooms']['12345']['version']++; $s['rooms']['12345']['showdown'] = ['id' => 'a', 'groups' => [], 'penalties' => []];
    same(push_to(rummy_push_news($before, $s, PUSH_NOW)), [['phone-of-b-0123456789', 'Asha declared'], ['phone-of-c-0123456789', 'Asha declared']]);
});
test('Friend requests and table invites alert the friend', function() {
    $before = push_store(); $s = $before; rummy_friend_request($s, 'a', 'user_b');
    same(push_to(rummy_push_news($before, $s, PUSH_NOW)), [['phone-of-b-0123456789', 'Player a wants to be friends']]);
    rummy_friend_answer($s, 'b', 'user_a', true); $solo = rummy_create('a', 'Asha'); $s['rooms']['54321'] = $solo;
    $friends = $s; rummy_friend_invite($s, 'a', 'user_b', '54321');
    same(push_to(rummy_push_news($friends, $s, PUSH_NOW)), [['phone-of-b-0123456789', 'Player a invited you to play']]);
});
test('A phone follows whoever signed in last, five each, and can be turned off', function() {
    $s = push_store(); $phone = 'phone-of-a-0123456789';
    rummy_push_route($s, 'b', ['token' => $phone, 'on' => true], PUSH_NOW); same(rummy_push_phones($s, 'a'), []);
    rummy_push_route($s, 'a', ['token' => $phone, 'on' => false], PUSH_NOW); same(count(rummy_push_phones($s, 'b')), 2);
    rummy_push_route($s, 'b', ['token' => $phone, 'on' => false], PUSH_NOW); same(count(rummy_push_phones($s, 'b')), 1);
    for ($i = 0; $i < 7; $i++) rummy_push_route($s, 'b', ['token' => "another-phone-number-$i", 'on' => true], PUSH_NOW);
    same(count(rummy_push_phones($s, 'b')), 5); check(!isset($s['push']['another-phone-number-1']) && isset($s['push']['another-phone-number-6']));
    rejects(function() use (&$s) { rummy_push_route($s, 'b', ['token' => 'short', 'on' => true], PUSH_NOW); }, 'Invalid phone');
    check(!str_contains(json_encode(rummy_profile($s, 'b')), 'another-phone'));
});
echo "\n$passed alert tests passed.\n";
