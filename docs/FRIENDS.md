# Friends and table invites

Players add each other by username, see which friends are online, and invite a friend to a table in one tap.

## What players see

- **Side menu → Friends.** A red badge counts waiting friend requests plus live table invites.
  - *Add a friend by username* (with or without `@`). The page shows your own username to share.
  - *Table invites*: "Priya invited you to a Points table · Join / Not now", with minutes left.
  - *Friend requests*: Accept or Decline.
  - *Friends*: online first, with a dot for Online / Away / Offline. Invite (when you have a table open) and Remove (tap twice to confirm).
- **Home screen.** Live invites appear at the top of both tabs with Join and Not now.
- **Create table.** Tick up to five friends; they are asked as soon as the table is made. "Start when" grows to fit them.
- **Waiting room and Invite dialog.** Your friends, online first, each with Invite, "Invited" or "At the table". Refreshed every 15 seconds.
- **Popup.** A new invite pops up over any page (`public/app/invites.js`). At a table it is only a short message, because you can
  sit at one table at a time. Invites already waiting when the page opens stay in the home banner.
- **Joining from an invite** needs no table password. The invite is used up; it lasts 15 minutes.

## Privacy

- Sending a request always answers "Request sent", whether or not the username exists, and whether or not you are already friends.
- The **Players** list on the Friends page shows every account's display name and avatar, so anyone can be asked. It carries a stand-in key, never the username (people sign in with it).
- Only accepted friends see each other's username and presence. A pending request shows the requester's name and username to the person asked (they need it to decide).
- Invites name the sender by display name only; account IDs are never sent.
- Profiles never return the raw `friends`, `friendIn` or `tableInvites` fields.

## Server (`server/friends.php`)

| Field on `users[id]` | Meaning |
| --- | --- |
| `friends` | `[friendId => sinceMs]`, kept on both sides |
| `friendIn` | `[fromId => timeMs]`, requests waiting for this user (at most 50) |
| `tableInvites` | `[inviteId => {id, from, code, mode, target, time}]`, at most 20, 15 minutes each |

- Asking someone who already asked you makes you friends at once. Friend lists hold up to 100.
- An invite is not shown while its table is closed or full, or once you sit there.
- An invite needs a friend and a table you sit at; it is refused if they are already seated or the table is full. Inviting again to the same table refreshes it.
- Removing a friend works both ways and clears invites between you.
- Presence reuses the table presence heartbeats (`rummy_player_presence`): Online within 15 s, Away within 45 s, else Offline.
- Every account summary (`/api/tables`, room views, profile) carries `social: { requests, invites }`, so badges and the home banner update with the normal poll.

### Routes

- `GET /api/friends` → `{ friends, people, requests, invites }`; `people` is `{ key, name, avatar, asked }` (60 a minute).
- `POST /api/friends` with `op`: `request` (`username`, or `player` with a key from `people`; 20 per 10 minutes), `accept` / `decline` / `remove` (`username`), `invite` (`username`, `code`), `dismiss` (`invite`). Replies with the fresh page.
- `POST /api/create` accepts `invite: [usernames]` (first five). One who is no longer a friend is skipped.
- Each friend carries `invited` and `seated`: codes of your own tables where they hold your live invite, or sit.
- `POST /api/join` accepts `invite` instead of a password: the invite must be yours, live and for that table.

## Tests

`test/friends.php` (uniform requests, accept/decline, mutual requests, presence and privacy, remove, invite rules and expiry, password bypass once and only for its table, routes), `test/ui-modules/` (page, banner, badge, invite list) and `test/ui/` (requests, adding, two-tap remove, joining from an invite at 390×844 and 844×390; inviting from the table).
