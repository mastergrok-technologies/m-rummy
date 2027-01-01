import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { pollDelay, recentChatState } from '../../public/board-state.js';
import { createClient, newerRoom } from './client.js';
import { phoneAddress } from './alerts.js';
import { feel } from './feel.js';
import { settings } from './settings.js';
import { openVoice, voiceNotices, voiceProblem } from './voice.js';

const SERVER = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
const IDLE_POLL = 5000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Everything the screens show, and the only place that talks to the server. The server decides every move. */
export function useGame() {
  const api = useMemo(() => createClient({ server: SERVER, fetch: (...args) => fetch(...args) }), []);
  const [state, setState] = useState({ phase: 'loading', account: null, tables: [], tableLimit: 1, room: null, notice: null, connected: true, busy: false, toast: null, clockOffset: 0, unread: 0, reading: false, call: null });
  // Reads the newest state inside timers and promises without restarting them.
  const now = useRef(state), epoch = useRef(0), toastId = useRef(0), chats = useRef(new Map()), refusal = useRef(null), voice = useRef(null);
  const patch = useCallback(change => { now.current = { ...now.current, ...change }; setState(now.current); }, []);
  const toast = useCallback((text, bad = false) => patch({ toast: text ? { id: ++toastId.current, text, bad } : null }), [patch]);
  const joinVoice = useCallback((quiet = false) => {
    voice.current ??= openVoice({ request: api.post, myId: () => now.current.room?.me ?? '', onChange: call => { patch({ call }); if (call.notice) toast(voiceNotices[call.notice], true); } });
    voice.current.join(now.current.room.code).then(() => { if (quiet && voice.current.snapshot().inCall) { voice.current.setMuted(true); toast('You’re in the voice call, muted. Tap the microphone to talk.'); } }).catch(error => { if (error?.message !== 'voice-busy') toast(voiceProblem(error), true); });
  }, [api, patch, toast]);
  // A call belongs to the table on screen: leaving that table, for any reason, hangs up.
  const at = state.room?.code;
  useEffect(() => () => { voice.current?.leave(); }, [at]);
  // A friends table: everyone is in the call once the cards are dealt, muted until they tap the microphone.
  const talkAt = state.room?.seats && state.room.status !== 'lobby' && state.room.voiceEnabled ? at : null;
  useEffect(() => { if (talkAt && voice.current?.snapshot().code !== talkAt) joinVoice(true); }, [talkAt, joinVoice]);
  const show = useCallback(next => {
    const room = newerRoom(now.current.room, next), known = chats.current.get(room.code);
    const chat = recentChatState(known, room.messages, room.me, now.current.reading);
    chats.current.set(room.code, chat);
    if (known && chat.known.some(key => !known.known.includes(key)) && room.messages.at(-1)?.playerId !== room.me) feel.chat();
    patch({ room, clockOffset: next.serverTime - Date.now(), connected: true, unread: chat.unread.length, account: { ...now.current.account, ...next.account } });
  }, [patch]);

  const failed = useCallback(async error => {
    refusal.current = error;
    if (error.state) show(error.state);
    if (error.status === 401 || error.status === 403) {
      const view = await api.session().catch(() => null);
      if (view && !view.account) return patch({ phase: 'signedOut', account: null, room: null, tables: [], toast: { id: ++toastId.current, text: 'Please sign in again.', bad: true } });
    }
    if (!error.status) patch({ connected: false });
    toast(error.message, true);
  }, [api, patch, show, toast]);

  const open = useCallback(async () => {
    patch({ phase: 'loading' });
    try { const view = await api.session(); patch({ account: view.account, phase: view.account ? 'ready' : 'signedOut', connected: true }); }
    catch { patch({ phase: 'offline' }); }
  }, [api, patch]);
  useEffect(() => { open(); }, [open]);

  useEffect(() => {
    if (state.phase !== 'ready') return;
    let timer, stopped = false;
    const poll = async () => {
      clearTimeout(timer);
      const { room, busy } = now.current, started = epoch.current;
      if (!busy && AppState.currentState === 'active') {
        const call = voice.current?.pollParams() || '';
        try {
          const view = await api.tables(room?.code, call);
          if (call) voice.current.accept(view.voice ?? null);
          // A move sent while this was in flight knows better.
          if (!stopped && started === epoch.current) {
            const waiting = view.tables.findIndex(table => table.yourTurn && table.code !== room?.code && now.current.tables.some(old => old.code === table.code && !old.yourTurn));
            if (waiting >= 0) { feel.turn(); toast(`It’s your turn at table ${waiting + 1}.`); }
            patch({ tables: view.tables, tableLimit: view.tableLimit, notice: view.notice || null, account: { ...now.current.account, ...view.account }, connected: true });
            if (view.active) show(view.active);
            else if (room) { patch({ room: null }); toast('That table has closed.'); }
          }
        } catch (error) {
          if (!stopped) { if (error.status === 401) await failed(error); else if (!error.status) patch({ connected: false }); }
        }
      }
      if (!stopped) { clearTimeout(timer); timer = setTimeout(poll, now.current.room ? pollDelay(now.current.room) : IDLE_POLL); }
    };
    poll();
    const active = AppState.addEventListener('change', next => { if (next === 'active') poll(); else if (next === 'background') api.away().catch(() => { /* You turn away by yourself within a minute. */ }); });
    return () => { stopped = true; clearTimeout(timer); active.remove(); };
  }, [state.phase, api, patch, show, toast, failed]);

  /** Runs one request at a time. `settle` keeps a card's flight on screen before the table changes under it. */
  const run = useCallback(async (request, settle = 0) => {
    if (now.current.busy) return null;
    refusal.current = null;
    epoch.current++; patch({ busy: true });
    try {
      const [result] = await Promise.all([request(), pause(settle)]);
      epoch.current++; patch({ busy: false }); return result;
    } catch (error) { epoch.current++; patch({ busy: false }); await failed(error); return null; }
  }, [patch, failed]);

  return {
    ...state, toast: state.toast, say: toast, open,
    signIn: async (create, form) => {
      const view = await run(() => create ? api.register(form.name, form.username, form.password) : api.login(form.username, form.password));
      if (view) patch({ account: view.account, phase: 'ready', toast: null });
    },
    setAlerts: (token, on) => api.alerts(token, on),
    signOut: async () => {
      if (phoneAddress()) await api.alerts(phoneAddress(), false).catch(() => { /* Signing out matters more. */ });
      if (await run(() => api.logout())) patch({ phase: 'signedOut', account: null, tables: [], room: null });
    },
    /** A new table with one practice bot, dealt straight away. */
    practice: async (level, mode, target) => {
      let made = null;
      const room = await run(async () => {
        made = await api.create({ mode, target });
        made = await api.action(made, 'addBot', { level });
        return api.action(made, 'start');
      });
      if (room || made) show(room || made);
    },
    /** A game besides rummy against a bot, started straight away. */
    playBot: async (kind, bot, bots) => { const room = await run(() => api.create({ game: kind, bot, ...(bots > 1 && { bots }) })); if (room) show(room); },
    quickPlay: async (mode, target) => { const room = await run(() => api.quickPlay(mode, target)); if (room) show(room); return !!room; },
    /** Resolves to 'made', 'key' when this server wants the host access code, or 'refused'. */
    create: async options => {
      const room = await run(() => api.create(options));
      if (room) { show(room); return 'made'; }
      return refusal.current?.status === 403 ? 'key' : 'refused';
    },
    /** `options`: a password, or a friend's `invite` in its place. */
    join: async (code, options) => { const room = await run(() => api.join(code, options)); if (room) show(room); return !!room; },
    claimBonus: async () => { const result = await run(() => api.claimBonus()); if (result) { patch({ account: { ...now.current.account, ...result.account } }); feel.win(); toast(`+${result.claimed.toLocaleString()} play points added.`); } },
    setAvatar: async avatar => { const profile = await run(() => api.setAvatar(avatar)); if (profile) patch({ account: { ...now.current.account, avatar: profile.avatar } }); },
    changeUsername: async (username, password) => {
      const profile = await run(() => api.changeUsername(username, password));
      if (profile) { patch({ account: { ...now.current.account, username: profile.username } }); toast('Username changed.'); }
      return !!profile;
    },
    changePassword: async (current, next) => {
      const view = await run(() => api.changePassword(current, next));
      if (!view) return false;
      toast('Password changed. Your other devices are signed out.');
      // The server forgot every phone of this account, this one too.
      if (phoneAddress() && settings().alerts) api.alerts(phoneAddress(), true).catch(() => { /* Tried again the next time the app opens. */ });
      return true;
    },
    deleteAccount: async password => {
      const view = await run(() => api.deleteAccount(password));
      if (view) { patch({ phase: 'signedOut', account: null, tables: [], room: null }); toast('Your account is deleted.'); }
      return !!view;
    },
    sendFeedback: async message => { const receipt = await run(() => api.sendFeedback(message)); if (receipt) toast('Thank you. Your message was sent.'); return !!receipt; },
    read: api.read, friends: () => api.friends(),
    /** Friends actions answer with the whole fresh page. Null when refused. */
    changeFriends: async (op, data) => {
      const view = await run(() => api.changeFriends(op, data));
      if (view) patch({ account: { ...now.current.account, social: { requests: view.requests.length, invites: view.invites } } });
      return view;
    },
    /** While the chat is open, arriving messages count as read. */
    readChat: reading => {
      const room = now.current.room, chat = room && chats.current.get(room.code);
      if (chat && reading) chats.current.set(room.code, { ...chat, unread: [] });
      patch(reading ? { reading, unread: 0 } : { reading });
    },
    enter: async code => { const view = await run(() => api.tables(code)); if (view?.active) { patch({ reading: false }); show(view.active); } },
    /** Back to the start screen. Your seat is kept. */
    minimise: () => { epoch.current++; patch({ room: null, reading: false }); },
    leave: async () => { if (await run(() => api.action(now.current.room, 'leave'))) patch({ room: null, tables: now.current.tables.filter(t => t.code !== now.current.room?.code) }); },
    act: async (action, extra, settle) => {
      const room = await run(() => api.action(now.current.room, action, extra), settle);
      if (room) show(room);
      return !!room;
    },
    /** Table talk. A move by someone else only means sending it again on the newer table. */
    chat: async text => {
      const send = () => api.action(now.current.room, 'chat', { text });
      const room = await run(() => send().catch(error => { if (error.status !== 409 || !error.state) throw error; show(error.state); return send(); }));
      if (room) show(room);
      return !!room;
    },
    joinVoice: () => joinVoice(), leaveVoice: () => voice.current?.leave(), muteVoice: () => voice.current?.setMuted(!now.current.call?.muted),
  };
}
