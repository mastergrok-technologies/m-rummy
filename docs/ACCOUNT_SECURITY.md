# Change password and Delete account

Both are in **My Account** on the website and in the **You** tab of the phone app. Each asks for the current password.

## Change password

`POST /api/password {currentPassword, newPassword}`. The usual 10-128 byte rule applies, and the new password must differ.
Every other session and phone alert address of the account is removed. The device that asked gets a fresh session and request
token in the reply (the same shape as signing in), so it stays signed in. A website tab that finds itself signed out reloads
to the sign-in page.

## Delete account

`POST /api/deleteaccount {currentPassword, confirm: true}`. It cannot be undone. The reply is a new guest session.

| Deleted | Kept |
|---|---|
| Account, username, password, points and history, stats, badges, daily bonus | Finished rounds in the other players' **My rounds**, with the player name |
| Friendships, friend requests and table invites | The same name in the log and chat of a table that is still open |
| Sessions and phone alert addresses | Backups the host already made, until the host removes them |
| Suggestions sent to the host | One admin log line, without a name |

A player at a table leaves it first, as with Leave. If a round or game is still going, the others finish it; whatever the deleted
player would have paid at the end is not paid. The username is free again straight away.

## Protection

Both need a signed-in account, POST, and the origin and CSRF checks. They share five tries in 15 minutes for each account.
Passwords never enter URLs, storage or renderer arguments, and the fields empty after every try.
There is no self-service reset for a forgotten password: the host sets a new one on the admin page ([ADMIN.md](ADMIN.md)).

## Code and tests

`server/account-security.php` (rules and routes; deletion is shared with `rummy_admin_delete`), `public/ui/account-pages.js`
(sheets), `public/app/account-security.js` (forms). Tests: `test/account-security.php`, `test/http.test.mjs`,
`test/ui-modules/account-security.test.mjs`, `test/ui/account-security.test.mjs`.
