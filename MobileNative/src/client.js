import { gameKinds } from '../../public/ui/games/catalog.js';

/** Talks to the same PHP API as the website. The phone's own cookie store keeps the sign-in between launches. */
export class ApiError extends Error {
  constructor(message, status, state) { super(message); this.status = status; this.state = state; }
}

/** 32 hex digits: which app launch is looking at the table, or one piece of feedback. Not a secret. */
export const newId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const query = values => Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
const OFFLINE = 'Can’t reach M Rummy. Check your internet connection.';

export function createClient({ server, fetch, timeout = 12000, clientId = newId() }) {
  let csrf = '', sequence = 0;

  async function send(path, data) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeout);
    let response, body;
    try {
      response = await fetch(server + path, {
        method: data === undefined ? 'GET' : 'POST', credentials: 'include', cache: 'no-store', signal: abort.signal,
        // The games this app can draw; the server leaves out tables of any other.
        headers: data === undefined ? { Accept: 'application/json', 'X-Games': gameKinds.join() } : { Accept: 'application/json', 'X-Games': gameKinds.join(), 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      body = await response.json();
    } catch { throw new ApiError(OFFLINE, 0); }
    finally { clearTimeout(timer); }
    if (!response.ok) throw new ApiError(body?.error || OFFLINE, response.status, body?.state);
    return body;
  }
  async function session() { const view = await send('/api/session'); csrf = view.csrf; return view; }
  /** Sign-in and register rotate the session, so the reply carries a new token. */
  async function signIn(route, data) {
    if (!csrf) await session();
    const view = await send(`/api/${route}`, data); csrf = view.csrf; return view;
  }
  return {
    session,
    login: (username, password) => signIn('login', { username, password }),
    register: (name, username, password) => signIn('register', { name, username, password }),
    logout: () => signIn('logout', {}),
    /** `call`: extra query text while in voice, whose set-up messages travel with this poll. */
    tables: (code = '', call = '') => send(`/api/tables?${query({ ...(code && { code }), client: clientId, visible: '1', sequence: String(++sequence) })}${call}`),
    /** The app went to the background: friends see you as away, and alerts may start. */
    away: () => send(`/api/tables?${query({ client: clientId, visible: '0', sequence: String(++sequence) })}`),
    alerts: (token, on) => send('/api/push', { token, on }),
    create: options => send('/api/create', options),
    join: (code, options) => send('/api/join', { code, ...options }),
    quickPlay: (mode, target) => send('/api/quickplay', { mode, target }),
    claimBonus: () => send('/api/bonus', { claim: true }),
    setAvatar: avatar => send('/api/profile', { avatar }),
    changeUsername: (username, currentPassword) => send('/api/username', { username, currentPassword }),
    /** Both answer with a fresh session: the same account, or a guest's. */
    changePassword: (currentPassword, newPassword) => signIn('password', { currentPassword, newPassword }),
    deleteAccount: currentPassword => signIn('deleteaccount', { currentPassword, confirm: true }),
    sendFeedback: message => send('/api/feedback', message),
    /** Pages that only show something. */
    read: {
      leaderboard: (period, friends) => send(`/api/leaderboard?${query({ period, ...(friends && { friends: '1' }) })}`),
      profile: (offset = 0, filter = 'all') => send(`/api/profile?${query({ offset, filter })}`),
      rounds: offset => send(`/api/rounds?${query({ offset })}`),
      round: id => send(`/api/rounds?${query({ id })}`),
    },
    post: send,
    friends: () => send('/api/friends'),
    changeFriends: (op, data) => send('/api/friends', { op, ...data }),
    action: (room, action, extra = {}) => send('/api/action', { code: room.code, version: room.version, action, ...extra }),
  };
}

/** Polls and actions can answer out of order: never go back to an older picture of the same table. */
export function newerRoom(current, next) {
  if (!next) return current;
  if (current && current.code === next.code && next.version < current.version) return current;
  return next;
}
