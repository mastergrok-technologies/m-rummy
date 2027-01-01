import { Pressable, StyleSheet, View } from 'react-native';
import { useFriends } from '../useFriends.js';
import { Button, Text } from '../ui.js';
import { Icon } from '../icons.js';
import { color } from '../theme.js';
import { Person } from './Friends.js';

function Empty({ status, error }) {
  return <Text soft>{status === 'loading' ? 'Loading your friends…' : status === 'error' ? error : 'Friends you add on the Friends page can join your table without a code.'}</Text>;
}
/** Your friends, online first, each with Invite, Invited or At the table. */
export function InviteFriends({ game }) {
  const { status, data, error, change } = useFriends(game), { room, busy } = game, full = room.players.length >= (room.max || room.seats || 6);
  const invite = async username => { if (await change('invite', { username, code: room.code })) game.say('Invite sent. Your friend can join without the code for 15 minutes.'); };
  if (!data?.friends.length) return <Empty status={status} error={error} />;
  return data.friends.map(friend => {
    const sent = !!friend.invited?.includes(room.code);
    return <Person key={friend.username} person={friend}>{friend.seated?.includes(room.code) ? <Text soft>At the table</Text>
      : <Button small kind="secondary" title={sent ? 'Invited' : 'Invite'} label={`${sent ? 'Invited' : 'Invite'} ${friend.name}`} disabled={busy || sent || full} onPress={() => invite(friend.username)} />}</Person>;
  });
}
/** Create a table: tick up to five friends; they are asked as soon as the table is made. */
export function PickFriends({ game, picked, onChange }) {
  const { status, data, error } = useFriends(game);
  if (!data?.friends.length) return <Empty status={status} error={error} />;
  return data.friends.map(friend => {
    const on = picked.includes(friend.username), off = !on && picked.length >= 5;
    return <Pressable key={friend.username} accessibilityRole="checkbox" accessibilityLabel={`Invite ${friend.name}`} accessibilityState={{ checked: on, disabled: off }} disabled={off} onPress={() => onChange(on ? picked.filter(name => name !== friend.username) : [...picked, friend.username])}>
      <Person person={friend}><View style={[styles.box, on && styles.on, off && { opacity: 0.4 }]}>{on && <Icon name="check" size={18} tint={color.onMarigold} />}</View></Person></Pressable>;
  });
}
const styles = StyleSheet.create({ box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: color.muted, alignItems: 'center', justifyContent: 'center' }, on: { backgroundColor: color.marigold, borderColor: color.marigold } });
