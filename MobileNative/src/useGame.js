import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createClient, newerRoom } from './client.js';

const SERVER = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
const TABLE_POLL = 1200, IDLE_POLL = 5000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Everything the screens show, and the only place that talks to the server. The server decides every move. */
export function useGame() {
  const api = useMemo(() => createClient({ server: SERVER, fetch: (...args) => fetch(...args) }), []);
  const [state, setState] = useState({ phase: 'loading', account: null, tables: [], room: null, connected: true, busy: false, toast: null, clockOffset: 0 });
  // Reads the newest state inside timers and promises without restarting them.
  const now = useRef(state), epoch = useRef(0), toastId = useRef(0);
  const patch = useCallback(change => { now.current = { ...now.current, ...change }; setState(now.current); }, []);
  const toast = useCallback((text, bad = false) => patch({ toast: text ? { id: ++toastId.current, text, bad } : null }), [patch]);
  const show = useCallback(room => patch({ room: newerRoom(now.current.room, room), clockOffset: room.serverTime - Date.now(), connected: true }), [patch]);

  const failed = useCallback(async error => {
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
        try {
          const view = await api.tables(room?.code);
          // A move sent while this was in flight knows better.
          if (!stopped && started === epoch.current) {
            patch({ tables: view.tables, account: { ...now.current.account, ...view.account }, connected: true });
            if (view.active) show(view.active);
            else if (room) { patch({ room: null }); toast('That table has closed.'); }
          }
        } catch (error) {
          if (!stopped) { if (error.status === 401) await failed(error); else if (!error.status) patch({ connected: false }); }
        }
      }
      if (!stopped) { clearTimeout(timer); timer = setTimeout(poll, now.current.room ? TABLE_POLL : IDLE_POLL); }
    };
    poll();
    const active = AppState.addEventListener('change', next => { if (next === 'active') poll(); });
    return () => { stopped = true; clearTimeout(timer); active.remove(); };
  }, [state.phase, api, patch, show, toast, failed]);

  /** Runs one request at a time. `settle` keeps a card's flight on screen before the table changes under it. */
  const run = useCallback(async (request, settle = 0) => {
    if (now.current.busy) return null;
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
    signOut: async () => { if (await run(() => api.logout())) patch({ phase: 'signedOut', account: null, tables: [], room: null }); },
    /** A new table with one practice bot, dealt straight away. */
    practice: async level => {
      let made = null;
      const room = await run(async () => {
        made = await api.create();
        made = await api.action(made, 'addBot', { level });
        return api.action(made, 'start');
      });
      if (room || made) show(room || made);
    },
    create: async () => { const room = await run(() => api.create()); if (room) show(room); },
    join: async (code, password) => { const room = await run(() => api.join(code.trim().toUpperCase(), password)); if (room) show(room); },
    enter: async code => { const view = await run(() => api.tables(code)); if (view?.active) show(view.active); },
    /** Back to the start screen. Your seat is kept. */
    minimise: () => { epoch.current++; patch({ room: null }); },
    leave: async () => { if (await run(() => api.action(now.current.room, 'leave'))) patch({ room: null, tables: now.current.tables.filter(t => t.code !== now.current.room?.code) }); },
    act: async (action, extra, settle) => {
      const room = await run(() => api.action(now.current.room, action, extra), settle);
      if (room) show(room);
      return !!room;
    },
    arrange: () => run(() => api.action(now.current.room, 'arrange')),
  };
}
