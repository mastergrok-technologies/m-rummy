import { useEffect, useRef } from 'react';
import { useNow } from '../ui.js';
import { feel } from '../feel.js';

/** Your last ten seconds: a warning, then a tick each second. */
export function TurnAlarm({ room, offset }) {
  const left = Math.ceil((room.deadline - offset - useNow(250)) / 1000), told = useRef('');
  useEffect(() => { const key = `${room.deadline}:${left}`; if (left < 1 || left > 10 || told.current === key) return; if (told.current.startsWith(`${room.deadline}:`)) feel.second(); else feel.hurry(); told.current = key; }, [left, room.deadline]);
  return null;
}
