# Admin page

`https://your-site/admin`: messages, players, tables, settings, suggestions and a log. It has its own sign-in; player accounts never open it.

## Turning it on

Save this as **`data/admin.json`** on the server (beside `state.json`, never in `public_html`, never in Git):

```json
{ "username": "you@example.com", "passwordHash": "$2y$..." }
```

Make the hash with `php -r 'echo password_hash("your password", PASSWORD_DEFAULT);'` or `htpasswd -nB you`. Then change the password on the
page. The new one is kept, hashed, in `state.json`. Forgotten it? Upload an `admin.json` with a **new** hash: a new file always wins.

## What it does

- **Message to all players** (title 60, message 240 characters, ten an hour): a banner on the website's home page for three days or until
  the player closes it, and a notification on every phone with alerts ([ALERTS.md](ALERTS.md)). The phone app shows nothing if it is open at that moment.
- **Players**: search; give or take play points with a reason (it appears in the player's points history); set a new password; change the
  name; sign out; block; delete. Blocking signs a player out and frees their seat, at the usual cost of leaving a round.
- **Tables**: who sits where, and penalty totals. Remove a player, or close a table: its round is void and no points move.
- **Suggestions**: read, mark as done, delete. **Log**: the last 200 things done on the page.
- The page never shows cards, passwords, table passwords or table chat (`test/admin-manage.php` checks it).
- **Settings**: new tables, Quick Play, new accounts, the usual points value, most tables at once, seconds for a turn and for arranging
  cards, welcome points, daily bonus. The last four are read with `rummy_rule()` (usual values: `RUMMY_RULES` in `game.php`). Drop points
  are fixed at 20 and 40, as the rules texts say. Saved in `state.json`; once saved they win over
  `server/config.php`. Secrets (relay, Firebase, storage) stay in files and never reach the page.

## How it is kept safe

`server/admin.php` and `admin-manage.php`: `GET /api/admin?view=…`, `POST /api/admin {action}`. The page is `public/admin.html`, `admin.js` and `app/admin/`. Cookie `mr_admin` (HttpOnly, SameSite=Strict, `/api/admin` only), eight hours, stored hashed; CSRF
token and origin check. Six tries in 15 minutes for one address and 40 an hour in all. Changing the password signs out every other device.

Tests: `test/admin.php`, `test/admin-manage.php`, `test/admin-http.test.mjs`, `test/ui/admin.test.mjs`.
