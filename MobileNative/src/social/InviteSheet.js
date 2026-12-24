import { useState } from 'react';
import { Share, View } from 'react-native';
import { useFriends } from '../useFriends.js';
import { Button, Sheet, Text } from '../ui.js';
import { Person } from './Friends.js';

const SITE = process.env.EXPO_PUBLIC_SERVER || 'https://m.trecx.us';
/** Friends in one tap, anyone else by link or code. */
export function InviteSheet({ game, onClose }) {
  const { status, data, error, change } = useFriends(game), [sent, setSent] = useState(() => new Set()), { room, busy } = game;
  const invite = async username => { if (await change('invite', { username, code: room.code })) setSent(old => new Set(old).add(username)); };
  const share = () => Share.share({ message: `Join my rummy table on M Rummy: ${SITE}/?room=${room.code}\nTable code: ${room.code}` }).catch(() => { /* Closed without sharing. */ });
  return <Sheet title="Invite" onClose={onClose} footer={<Button title="Share invite link" onPress={share} />}>
    <Text selectable>Table code: <Text strong style={{ fontSize: 17, letterSpacing: 1 }}>{room.code}</Text></Text>
    {room.hasPassword && <Text soft>This table has a password. Send it separately to anyone using the link; friends invited below don’t need it.</Text>}
    {(data?.friends || []).map(friend => <Person key={friend.username} person={friend}><Button small kind="secondary" title={sent.has(friend.username) ? 'Invited' : 'Invite'} label={`Invite ${friend.name}`} disabled={busy || sent.has(friend.username) || room.players.length >= (room.seats || 6)} onPress={() => invite(friend.username)} /></Person>)}
    {status === 'loading' && <Text soft>Loading your friends…</Text>}{status === 'error' && <Text soft>{error}</Text>}
    {status === 'ready' && !data.friends.length && <View><Text soft>Add friends from the Friends page to invite them here in one tap.</Text></View>}
  </Sheet>;
}
