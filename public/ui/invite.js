/** Five digits; twelve-character codes belong to tables opened before those. */
export const isRoomCode = value => /^(?:\d{5}|[a-f0-9]{12})$/i.test(value);
/** Extract an invite locally; never fetch a pasted URL or read a password from it. */
export function inviteCode(value, origin) {
  const text=String(value||'').trim();
  if (isRoomCode(text)) return text.toUpperCase();
  try {
    const url=new URL(text);
    if (!['http:','https:'].includes(url.protocol)||url.origin!==origin||url.pathname!=='/'||url.username||url.password) return '';
    const code=url.searchParams.get('room')||'';
    return isRoomCode(code)?code.toUpperCase():'';
  } catch { return ''; }
}
