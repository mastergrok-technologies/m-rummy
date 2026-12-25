# Admin page

`https://your-site/admin`: messages to every player, settings, and a few counts. It has its own sign-in; player accounts never open it.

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
- **Settings**: new tables, Quick Play, new accounts, the usual points value, most tables at once. Saved in `state.json`; once saved they win over
  `server/config.php`. Secrets (relay, Firebase, storage) stay in files and never reach the page.

## How it is kept safe

`server/admin.php`, `POST /api/admin {action}`. Cookie `mr_admin` (HttpOnly, SameSite=Strict, `/api/admin` only), eight hours, stored hashed; CSRF
token and origin check. Six tries in 15 minutes for one address and 40 an hour in all. Changing the password signs out every other device.

Tests: `test/admin.php`, `test/admin-http.test.mjs`, `test/ui/admin.test.mjs`.
