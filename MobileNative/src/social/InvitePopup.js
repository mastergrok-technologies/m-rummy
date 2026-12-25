import { useEffect, useRef, useState } from 'react';
import { freshInvite, inviteWords } from '../../../public/ui/friends.js';
import { Button, Sheet, Text } from '../ui.js';

/** A friend's new invite, over whatever is open. Invites from before the app opened are on the Play tab. */
export function InvitePopup({ game }) {
  const invites = game.account?.social?.invites, known = useRef(null), [asking, setAsking] = useState(null);
  useEffect(() => {
    if (!Array.isArray(invites)) return;
    const fresh = freshInvite(invites, known.current, Date.now() + game.clockOffset);
    known.current = new Set(invites.map(one => one.id));
    // One table at a time: a popup over a game would only get in the way.
    if (fresh && (game.room || game.tables.length >= game.tableLimit)) game.say(`${fresh.fromName} invited you to play. Leave your table first, then join from the Play tab.`);
    else if (fresh) setAsking(fresh);
    else setAsking(old => old && known.current.has(old.id) ? old : null);
  }, [invites]);
  if (!asking || game.room) return null;
  const { title, text } = inviteWords(asking, Date.now() + game.clockOffset), close = () => setAsking(null);
  return <Sheet title="Table invite" onClose={close} footer={<><Button style={{ flex: 1 }} kind="secondary" title="Not now" disabled={game.busy} onPress={() => { close(); game.changeFriends('dismiss', { invite: asking.id }); }} />
    <Button style={{ flex: 1 }} title="Join table" busy={game.busy} onPress={async () => { await game.join(asking.code, { invite: asking.id }); close(); }} /></>}><Text strong style={{ fontSize: 18 }}>{title}</Text><Text>{text}</Text></Sheet>;
}
