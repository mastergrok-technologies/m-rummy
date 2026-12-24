import { useCallback, useEffect, useRef, useState } from 'react';
const REFRESH = 15000; // Online dots change on their own.

/** The friends list, loaded while a screen that shows it is open. */
export function useFriends(game) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '' }), open = useRef(true), latest = useRef(0);
  const load = useCallback(async () => {
    const turn = ++latest.current, fresh = () => open.current && turn === latest.current; // A slow refresh never undoes a newer change.
    try { const data = await game.friends(); if (fresh()) setView({ status: 'ready', data, error: '' }); }
    catch (error) { if (fresh()) setView(old => old.data ? old : { status: 'error', data: null, error: error.message }); }
  }, []);
  const social = game.account?.social, seen = `${social?.requests}:${(social?.invites || []).map(invite => invite.id)}`;
  useEffect(() => { open.current = true; load(); const timer = setInterval(load, REFRESH); return () => { open.current = false; clearInterval(timer); }; }, [load, seen]);
  const change = useCallback(async (op, data) => { const next = await game.changeFriends(op, data); if (next) latest.current++; if (next && open.current) setView({ status: 'ready', data: next, error: '' }); return !!next; }, [game.changeFriends]);
  return { ...view, load, change };
}
